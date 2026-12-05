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
import type { QueryCtx } from "../_generated/server";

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
