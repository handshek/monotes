/*
 * The daily retention sweep for connected notes' history. The policy and
 * the per-note work live in lib/retention.ts.
 */
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation } from "./_generated/server";
import { DAILY_CHECKPOINTS_MS, DAY_MS, FULL_HISTORY_MS, compactNoteHistory } from "./lib/retention";

// A note has new work only when one of its checkpoints crosses an age
// limit. Each sweep looks back a week past each limit, so up to a week of
// missed runs is caught up; compacting a note again changes nothing.
const SWEEP_LOOKBACK_MS = 7 * DAY_MS;
// Each page schedules at most one compaction per note, plus the next page,
// within Convex's limit of 1,000 scheduled functions per mutation.
const SWEEP_PAGE_SIZE = 500;

const AGE_LIMITS = { full: FULL_HISTORY_MS, daily: DAILY_CHECKPOINTS_MS } as const;

export const sweep = internalMutation({
  args: {
    limit: v.union(v.literal("full"), v.literal("daily")),
    cursor: v.union(v.string(), v.null()),
    now: v.optional(v.number()),
  },
  handler: async (ctx, { limit, cursor, now: given }) => {
    const now = given ?? Date.now();
    const crossed = now - AGE_LIMITS[limit];
    const page = await ctx.db
      .query("noteCheckpoints")
      .withIndex("by_created", (q) => q.gte("createdAt", crossed - SWEEP_LOOKBACK_MS).lt("createdAt", crossed))
      .paginate({ cursor, numItems: SWEEP_PAGE_SIZE });
    for (const note of new Set(page.page.map((checkpoint) => checkpoint.note))) {
      await ctx.scheduler.runAfter(0, internal.retention.compactNote, { note, now });
    }
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.retention.sweep, { limit, cursor: page.continueCursor, now });
    }
  },
});

export const compactNote = internalMutation({
  args: { note: v.id("notes"), now: v.number() },
  handler: async (ctx, { note, now }) => {
    if (!(await compactNoteHistory(ctx, note, now))) {
      await ctx.scheduler.runAfter(0, internal.retention.compactNote, { note, now });
    }
  },
});
