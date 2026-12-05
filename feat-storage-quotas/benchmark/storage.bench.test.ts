// Storage written by N agent edits on a large connected note.
// Copied into tests/unit/ of each checkout, run, then removed. Not committed.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { writeFileSync } from "node:fs";
import { api } from "../../convex/_generated/api";
import { agentFetch, createAgent, enableNote, setup, signIn } from "./backend-helpers";

const NOTE = "Note000001";
const NOTE_CHARS = 50_000;
const TABLES = ["noteSteps", "noteCheckpoints", "noteCheckpointBodies", "noteActivity"] as const;
const OUT = process.env.BENCH_OUT ?? "/tmp/monotes-feat-storage-quotas/bench/result.json";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-01T12:00:00Z"));
});
afterEach(() => vi.useRealTimers());

function baseText() {
  const lines: string[] = [];
  for (let i = 0; lines.join("\n").length < NOTE_CHARS; i++) lines.push(`- [ ] task ${String(i).padStart(4, "0")}: write the plan step for item ${i}`);
  return lines.join("\n").slice(0, NOTE_CHARS);
}

async function run(edits: number, gapMs: number) {
  const t = setup();
  const { as: owner } = await signIn(t);
  const text = baseText();
  await enableNote(owner, NOTE, text);
  const agent = await createAgent(owner, "Claude Code");
  await owner.mutation(api.agents.setGrant, { noteId: NOTE, connectionId: agent.connectionId, access: "edit" });
  const call = agentFetch(t, agent.token);
  const bytesOf = () =>
    t.run(async (ctx) => {
      const out: Record<string, number> = {};
      for (const table of TABLES) {
        const rows = await ctx.db.query(table).collect();
        out[table] = rows.reduce((sum, row) => sum + new TextEncoder().encode(JSON.stringify(row)).length, 0);
        out[`${table}Rows`] = rows.length;
      }
      return out;
    });
  const before = await bytesOf();
  let ok = 0;
  for (let i = 0; i < edits; i++) {
    const got = await call(`notes/${NOTE}`);
    if (got.status !== 200) throw new Error(`read ${i}: ${got.status} ${JSON.stringify(got.json)}`);
    const read = got.json as { note: { version: string } };
    // Tick one task off, as an agent working through a plan does.
    const line = `- [ ] task ${String(i).padStart(4, "0")}:`;
    const res = await call(`notes/${NOTE}`, {
      method: "PATCH",
      body: { version: read.note.version, requestId: `req-${String(i).padStart(8, "0")}`, edits: [{ type: "replace", old: line, new: line.replace("[ ]", "[x]") }] },
    });
    if (res.status === 200) ok++;
    vi.advanceTimersByTime(gapMs);
  }
  const after = await bytesOf();
  const content = await t.run(async (ctx) => (await ctx.db.query("notes").first())!.content);
  const written: Record<string, number> = {};
  let total = 0;
  for (const table of TABLES) {
    written[table] = after[table] - before[table];
    written[`${table}Rows`] = after[`${table}Rows`] - before[`${table}Rows`];
    total += written[table];
  }
  const ticked = (content.match(/- \[x\]/g) ?? []).length;
  return { edits, gapMs, ok, ticked, totalBytes: total, written };
}

it("measures storage written by agent edits", async () => {
  const burst = await run(1000, 1200); // read + edit 50 times a minute: 100 requests, under the 120/min key limit
  const spread = await run(100, 11 * 60 * 1000); // one edit every 11 minutes
  writeFileSync(OUT, JSON.stringify({ burst, spread }, null, 2));
  expect(burst.ok).toBe(1000);
  expect(burst.ticked).toBe(1000);
  expect(spread.ok).toBe(100);
}, 600_000);
