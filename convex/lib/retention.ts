/*
 * How much history a connected note keeps.
 *
 * - An agent edit is preceded by a full "before agent edit" checkpoint, but a
 *   run of edits by the same agent shares one: a new checkpoint is saved only
 *   when the last one is older than AGENT_CHECKPOINT_WINDOW_MS, or the note
 *   has since moved on by more than AGENT_CHECKPOINT_MAX_VERSIONS updates or
 *   changed length by more than a tenth (at least 1,000 characters). Every
 *   version in the run stays reconstructible from the stored updates.
 * - Every update, checkpoint and activity entry is kept for FULL_HISTORY_MS.
 * - Past that, updates are removed up to the newest base checkpoint older
 *   than FULL_HISTORY_MS (the compaction point), which is always kept, so
 *   every version from it onwards can still be rebuilt. Older checkpoints
 *   are thinned to the newest of each kind per UTC day, and removed entirely
 *   after DAILY_CHECKPOINTS_MS. Activity entries are removed.
 * - A client or agent whose base version is older than the compaction point
 *   is told its base is too old, and starts again from the current text.
 */
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { batchBytes } from "./history";

const DAY_MS = 24 * 60 * 60 * 1000;

export const AGENT_CHECKPOINT_WINDOW_MS = 10 * 60 * 1000;
export const AGENT_CHECKPOINT_MAX_VERSIONS = 500;
const AGENT_CHECKPOINT_MIN_CHANGE_CHARS = 1_000;
// Checkpoints read when looking for one to share. Periodic checkpoints come
// every 200 versions, so more than this many since the last agent checkpoint
// already means the note moved on too far to share it.
const RECENT_CHECKPOINTS_SCANNED = 10;

export const FULL_HISTORY_MS = 30 * DAY_MS;
export const DAILY_CHECKPOINTS_MS = 365 * DAY_MS;

type CheckpointShape = Pick<
  Doc<"noteCheckpoints">,
  "kind" | "reason" | "connectionId" | "createdAt" | "version" | "textLength"
>;

/* Whether an agent edit at `version` may point at an earlier checkpoint instead of saving its own. */
export function canShareAgentCheckpoint(
  checkpoint: CheckpointShape,
  edit: { connectionId: Id<"agentConnections">; now: number; version: number; textLength: number },
): boolean {
  return (
    checkpoint.reason === "before_agent_edit" &&
    checkpoint.connectionId === edit.connectionId &&
    edit.now - checkpoint.createdAt < AGENT_CHECKPOINT_WINDOW_MS &&
    edit.version - checkpoint.version <= AGENT_CHECKPOINT_MAX_VERSIONS &&
    Math.abs(edit.textLength - checkpoint.textLength) <=
      Math.max(AGENT_CHECKPOINT_MIN_CHANGE_CHARS, checkpoint.textLength / 10)
  );
}

/*
 * The checkpoint an agent edit can share, if any. Only the newest
 * checkpoint that marks a change of hands counts: a restore, connecting, or
 * another agent's edit in between always starts a new one. Periodic
 * checkpoints and kept-aside copies are skipped.
 */
export async function shareableAgentCheckpoint(
  ctx: QueryCtx,
  note: Id<"notes">,
  edit: Parameters<typeof canShareAgentCheckpoint>[1],
): Promise<Id<"noteCheckpoints"> | null> {
  const recent = await ctx.db
    .query("noteCheckpoints")
    .withIndex("by_note", (q) => q.eq("note", note))
    .order("desc")
    .take(RECENT_CHECKPOINTS_SCANNED);
  const last = recent.find((checkpoint) => checkpoint.kind === "base" && checkpoint.reason !== "periodic");
  return last && canShareAgentCheckpoint(last, edit) ? last._id : null;
}

// Work one compaction transaction may do before handing over to the next.
// Bytes are counted from documents as they're read, as loadUpdates does.
const MAX_DELETES_PER_RUN = 500;
const MAX_DELETED_BYTES_PER_RUN = 4 * 1024 * 1024;
const ROW_BYTES = 256;

class Budget {
  private deletes = MAX_DELETES_PER_RUN;
  private bytes = MAX_DELETED_BYTES_PER_RUN;
  /* Whether a deletion of this size still fits; once one doesn't, nothing more is deleted. */
  take(bytes: number): boolean {
    if (this.deletes <= 0 || this.bytes < bytes) {
      this.deletes = 0;
      return false;
    }
    this.deletes--;
    this.bytes -= bytes;
    return true;
  }
}

export function utcDay(timestamp: number): number {
  return Math.floor(timestamp / DAY_MS);
}

/*
 * Apply the retention policy to one note's history as of `now`. Returns
 * false when the budget ran out first; calling again continues, and every
 * intermediate state is valid: updates are removed oldest first, so what
 * remains is still contiguous, and the compaction point's checkpoint is
 * never removed.
 */
export async function compactNoteHistory(ctx: MutationCtx, note: Id<"notes">, now: number): Promise<boolean> {
  const cutoff = now - FULL_HISTORY_MS;
  const budget = new Budget();

  // Base checkpoint versions never decrease over time, so the first one
  // older than the cutoff, newest version first, is the compaction point.
  let floor: Doc<"noteCheckpoints"> | null = null;
  for await (const checkpoint of ctx.db
    .query("noteCheckpoints")
    .withIndex("by_note_kind_version", (q) => q.eq("note", note).eq("kind", "base"))
    .order("desc")) {
    if (checkpoint.createdAt < cutoff) {
      floor = checkpoint;
      break;
    }
  }

  if (floor) {
    const floorVersion = floor.version;
    for await (const batch of ctx.db
      .query("noteSteps")
      .withIndex("by_note_to", (q) => q.eq("note", note).lte("toVersion", floorVersion))
      .order("asc")) {
      if (!budget.take(batchBytes(batch))) return false;
      await ctx.db.delete(batch._id);
    }
  }

  // Thin checkpoints older than the cutoff to the newest of each kind per
  // day, and drop those past the daily retention. The index lists a note's
  // checkpoints in the order they were saved.
  const kept = new Map<string, Doc<"noteCheckpoints">>();
  const remove = async (checkpoint: Doc<"noteCheckpoints">) => {
    if (!budget.take(ROW_BYTES + checkpoint.textLength * 3)) return false;
    await ctx.db.delete(checkpoint.body);
    await ctx.db.delete(checkpoint._id);
    return true;
  };
  for await (const checkpoint of ctx.db
    .query("noteCheckpoints")
    .withIndex("by_note", (q) => q.eq("note", note))
    .order("asc")) {
    if (checkpoint.createdAt >= cutoff) break;
    const isFloor = checkpoint._id === floor?._id;
    if (!isFloor && checkpoint.createdAt < now - DAILY_CHECKPOINTS_MS) {
      if (!(await remove(checkpoint))) return false;
      continue;
    }
    const day = `${checkpoint.kind}:${utcDay(checkpoint.createdAt)}`;
    const earlier = kept.get(day);
    // The compaction point is the newest old base checkpoint, so it is
    // always the last of its day and is what that day keeps.
    if (earlier && !(await remove(earlier))) return false;
    kept.set(day, checkpoint);
  }
  for (const checkpoint of kept.values()) {
    if (checkpoint.reason === "periodic") await ctx.db.patch(checkpoint._id, { reason: "daily" });
  }

  // Activity can't be compared without the history it points into.
  for await (const item of ctx.db
    .query("noteActivity")
    .withIndex("by_note", (q) => q.eq("note", note))
    .order("asc")) {
    if (item.createdAt >= cutoff) break;
    if (!budget.take(ROW_BYTES)) return false;
    await ctx.db.delete(item._id);
  }
  return true;
}
