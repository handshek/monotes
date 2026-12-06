import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { internal } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { RETURN_AFTER_MS, WEEK_MS, weekStart } from "../../convex/funnel";
import { setup, type Backend } from "./backend-helpers";

const DAY = 24 * 60 * 60 * 1000;
// Wednesday 2 December 2026, 12:00 UTC. Its week starts Monday 30 November.
const NOW = Date.UTC(2026, 11, 2, 12);
const THIS_WEEK = Date.UTC(2026, 10, 30);

type Stage = "created" | "accepted" | "read" | "edited";
interface Setup {
  at: number;
  reached: Stage;
  /** When the agent's connection was last used. */
  lastUsedAt?: number;
  /** Another agent's edit on the same note, which must not count for this one. */
  otherAgentEdit?: boolean;
}

async function seed(t: Backend, setups: Setup[]) {
  for (const s of setups) {
    vi.setSystemTime(s.at);
    await t.run(async (ctx) => {
      const userId = await ctx.db.insert("users", { name: "Owner" });
      const note = await ctx.db.insert("notes", { userId, noteId: `n${s.at}`, content: "", updatedAt: s.at });
      const pairing = await ctx.db.insert("agentPairings", {
        userId, note, noteId: `n${s.at}`, epoch: "e", access: "edit", name: "Codex",
        siteOrigin: "https://monotes.test", codeHash: `h${s.at}`, createdAt: s.at,
        expiresAt: s.at + 10 * 60_000, status: s.reached === "created" ? "pending" : "redeemed",
      });
      const connection = async (name: string) =>
        ctx.db.insert("agentConnections", {
          userId, name, tokenHash: `t${name}${s.at}`, tokenPrefix: "mk_", createdAt: s.at + 1, pairingId: pairing,
        });
      const edit = (connectionId: Id<"agentConnections">) =>
        ctx.db.insert("noteActivity", { note, kind: "agent_edit", connectionId, fromVersion: 1, toVersion: 2, createdAt: s.at + 3 });
      if (s.otherAgentEdit) await edit(await connection("other"));
      if (s.reached === "created") return;
      const connectionId = await connection("agent");
      await ctx.db.patch(connectionId, { lastUsedAt: s.lastUsedAt ?? s.at + 1 });
      await ctx.db.patch(pairing, { redeemedAt: s.at + 1, connectionId });
      if (s.reached === "accepted") return;
      await ctx.db.patch(pairing, { verifiedAt: s.at + 2 });
      if (s.reached === "edited") await edit(connectionId);
    });
  }
  vi.setSystemTime(NOW);
}

describe("agentSetupFunnel", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("starts weeks on Monday 00:00 UTC", () => {
    expect(weekStart(NOW)).toBe(THIS_WEEK);
    expect(weekStart(THIS_WEEK)).toBe(THIS_WEEK);
    expect(weekStart(THIS_WEEK - 1)).toBe(THIS_WEEK - WEEK_MS);
  });

  it("counts each setup code once in every stage it reached, by the week it was created", async () => {
    const t = setup();
    const lastWeek = THIS_WEEK - WEEK_MS + DAY; // Tuesday 24 November
    const twoWeeksAgo = THIS_WEEK - 2 * WEEK_MS + 2 * DAY;
    await seed(t, [
      { at: twoWeeksAgo, reached: "edited", lastUsedAt: twoWeeksAgo + RETURN_AFTER_MS + DAY },
      { at: twoWeeksAgo + 1000, reached: "read", lastUsedAt: twoWeeksAgo + 3 * DAY },
      { at: twoWeeksAgo + 2000, reached: "created" },
      { at: lastWeek, reached: "accepted", otherAgentEdit: true },
      { at: lastWeek + 1000, reached: "edited" },
      { at: THIS_WEEK + 1000, reached: "created" },
    ]);

    const result = await t.query(internal.funnel.agentSetupFunnel, { weeks: 3 });

    expect(result.weeks).toEqual([
      { week: "2026-11-16", created: 3, accepted: 2, firstRead: 2, firstEdit: 1, usedAfter7Days: 1, returnPending: 0 },
      // Accepted 8 days before NOW and never used since: lost, not pending.
      { week: "2026-11-23", created: 2, accepted: 2, firstRead: 1, firstEdit: 1, usedAfter7Days: 0, returnPending: 0 },
      { week: "2026-11-30", created: 1, accepted: 0, firstRead: 0, firstEdit: 0, usedAfter7Days: 0, returnPending: 0 },
    ]);
    expect(result.totals).toEqual({
      week: "total", created: 6, accepted: 4, firstRead: 3, firstEdit: 2, usedAfter7Days: 1, returnPending: 0,
    });
  });

  it("marks accepted codes under 7 days old as pending rather than lost", async () => {
    const t = setup();
    await seed(t, [
      { at: NOW - 2 * DAY, reached: "edited" },
      { at: NOW - DAY, reached: "accepted", lastUsedAt: NOW - 1000 },
    ]);
    const { weeks } = await t.query(internal.funnel.agentSetupFunnel, { weeks: 1 });
    expect(weeks).toEqual([
      { week: "2026-11-30", created: 2, accepted: 2, firstRead: 1, firstEdit: 1, usedAfter7Days: 0, returnPending: 2 },
    ]);
  });

  it("leaves out codes older than the requested weeks and lists empty weeks", async () => {
    const t = setup();
    await seed(t, [{ at: THIS_WEEK - 5 * WEEK_MS, reached: "edited" }]);
    const { weeks, totals } = await t.query(internal.funnel.agentSetupFunnel, { weeks: 2 });
    expect(weeks.map((w) => w.week)).toEqual(["2026-11-23", "2026-11-30"]);
    expect(totals.created).toBe(0);
  });

  it("defaults to 8 weeks and caps the range at 52", async () => {
    const t = setup();
    expect((await t.query(internal.funnel.agentSetupFunnel, {})).weeks).toHaveLength(8);
    expect((await t.query(internal.funnel.agentSetupFunnel, { weeks: 500 })).weeks).toHaveLength(52);
    expect((await t.query(internal.funnel.agentSetupFunnel, { weeks: 0 })).weeks).toHaveLength(1);
  });
});
