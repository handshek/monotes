/*
 * The agent-setup funnel, by week, from tables the app already keeps. There is
 * no client tracking: every stage is a fact the backend records anyway.
 *
 * Each pairing (one-time setup code) belongs to the week (Monday 00:00 UTC) it
 * was created in, and counts once in every stage it reached:
 *   created        the owner made a setup code
 *   accepted       an agent redeemed it and got its own connection
 *   firstRead      that connection read the note it was granted
 *   firstEdit      that connection changed the note
 *   usedAfter7Days that connection was used 7 days or more after it was accepted
 * returnPending counts accepted codes less than 7 days old, which can't have
 * reached the last stage yet.
 *
 * Internal, so only the Convex CLI or dashboard can run it:
 *   npx convex run funnel:agentSetupFunnel '{"weeks": 8}'
 */
import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { internalQuery, type QueryCtx } from "./_generated/server";

const DAY_MS = 24 * 60 * 60 * 1000;
export const WEEK_MS = 7 * DAY_MS;
export const RETURN_AFTER_MS = 7 * DAY_MS;
const DEFAULT_WEEKS = 8;
const MAX_WEEKS = 52;

/** The start of the UTC week (Monday 00:00) that holds `time`. */
export function weekStart(time: number): number {
  const day = Math.floor(time / DAY_MS);
  // 1 January 1970 was a Thursday, so day 0 is 3 days after a Monday.
  return (day - ((day + 3) % 7)) * DAY_MS;
}

const stages = ["created", "accepted", "firstRead", "firstEdit", "usedAfter7Days", "returnPending"] as const;
type Week = { week: string } & Record<(typeof stages)[number], number>;

function emptyWeek(start: number): Week {
  return {
    week: new Date(start).toISOString().slice(0, 10),
    ...(Object.fromEntries(stages.map((stage) => [stage, 0])) as Record<(typeof stages)[number], number>),
  };
}

async function editedByConnection(ctx: QueryCtx, pairing: Doc<"agentPairings">) {
  const connectionId = pairing.connectionId;
  if (!connectionId) return false;
  const edit = await ctx.db
    .query("noteActivity")
    .withIndex("by_note", (q) => q.eq("note", pairing.note))
    .filter((q) => q.and(q.eq(q.field("kind"), "agent_edit"), q.eq(q.field("connectionId"), connectionId)))
    .first();
  return edit !== null;
}

export const agentSetupFunnel = internalQuery({
  args: { weeks: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const now = Date.now();
    const weekCount = Math.min(MAX_WEEKS, Math.max(1, Math.floor(args.weeks ?? DEFAULT_WEEKS)));
    const firstWeek = weekStart(now) - (weekCount - 1) * WEEK_MS;
    const weeks = Array.from({ length: weekCount }, (_, i) => emptyWeek(firstWeek + i * WEEK_MS));

    const pairings = await ctx.db
      .query("agentPairings")
      .withIndex("by_creation_time", (q) => q.gte("_creationTime", firstWeek))
      .collect();

    for (const pairing of pairings) {
      const row = weeks[Math.floor((weekStart(pairing.createdAt) - firstWeek) / WEEK_MS)];
      if (!row) continue;
      row.created++;
      if (pairing.redeemedAt === undefined || !pairing.connectionId) continue;
      row.accepted++;
      if (pairing.verifiedAt !== undefined) row.firstRead++;
      if (await editedByConnection(ctx, pairing)) row.firstEdit++;
      const returnAt = pairing.redeemedAt + RETURN_AFTER_MS;
      const connection = await ctx.db.get(pairing.connectionId);
      if (connection?.lastUsedAt !== undefined && connection.lastUsedAt >= returnAt) row.usedAfter7Days++;
      else if (now < returnAt) row.returnPending++;
    }

    const totals = emptyWeek(firstWeek);
    totals.week = "total";
    for (const row of weeks) for (const stage of stages) totals[stage] += row[stage];
    return { generatedAt: new Date(now).toISOString(), weeks, totals };
  },
});
