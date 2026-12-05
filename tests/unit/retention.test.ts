import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { api, internal } from "../../convex/_generated/api";
import { CHECKPOINT_INTERVAL } from "../../convex/lib/collabCore";
import { AGENT_CHECKPOINT_WINDOW_MS } from "../../convex/lib/retention";
import {
  TestClient,
  agentFetch,
  createAgent,
  enableNote,
  setup,
  signIn,
  type Backend,
  type Owner,
} from "./backend-helpers";

const NOTE = "Note000001";
const MINUTE = 60 * 1000;

const noteBody = z.object({ note: z.object({ version: z.string(), content: z.string() }) });

type Call = ReturnType<typeof agentFetch>;

let requests = 0;
/* Read the note, then send one edit against what was read, as an agent does. */
async function agentEdit(call: Call, edits: unknown[]) {
  const { note } = noteBody.parse((await call(`notes/${NOTE}`)).json);
  requests++;
  const response = await call(`notes/${NOTE}`, {
    method: "PATCH",
    body: { version: note.version, requestId: `req-${String(requests).padStart(8, "0")}`, edits },
  });
  expect(response.status).toBe(200);
}

async function addAgent(t: Backend, owner: Owner, name: string) {
  const agent = await createAgent(owner, name);
  await owner.mutation(api.agents.setGrant, { noteId: NOTE, connectionId: agent.connectionId, access: "edit" });
  return agentFetch(t, agent.token);
}

async function contentOf(t: Backend) {
  return t.run(async (ctx) => (await ctx.db.query("notes").first())?.content ?? null);
}

async function agentCheckpoints(owner: Owner) {
  const items = await owner.query(api.collab.checkpoints, { noteId: NOTE });
  return items.filter((item) => item.reason === "before_agent_edit").reverse();
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-01T12:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

describe("checkpoints before agent edits", () => {
  it("shares one checkpoint across a run of small edits by the same agent", async () => {
    const t = setup();
    const { as: owner } = await signIn(t);
    await enableNote(owner, NOTE, "# Plan\n");
    const claude = await addAgent(t, owner, "Claude Code");
    for (const line of ["one", "two", "three"]) {
      await agentEdit(claude, [{ type: "append", text: `- ${line}\n` }]);
      vi.advanceTimersByTime(MINUTE);
    }

    const checkpoints = await agentCheckpoints(owner);
    expect(checkpoints).toHaveLength(1);
    expect(await owner.query(api.collab.checkpointText, { noteId: NOTE, checkpointId: checkpoints[0].id })).toMatchObject({
      text: "# Plan\n",
    });
    // Each edit still has its own exact before and after text.
    const edits = (await owner.query(api.collab.activity, { noteId: NOTE })).filter((item) => item.kind === "agent_edit");
    expect(edits.map((item) => item.checkpointId)).toEqual([checkpoints[0].id, checkpoints[0].id, checkpoints[0].id]);
    const last = edits[0];
    expect((await owner.query(api.collab.versionText, { noteId: NOTE, version: last.fromVersion }))?.text).toBe(
      "# Plan\n- one\n- two\n",
    );
    expect((await owner.query(api.collab.versionText, { noteId: NOTE, version: last.toVersion }))?.text).toBe(
      "# Plan\n- one\n- two\n- three\n",
    );
  });

  it("shares one checkpoint between agents taking turns on the same note", async () => {
    const t = setup();
    const { as: owner } = await signIn(t);
    await enableNote(owner, NOTE, "# Plan\n");
    const claude = await addAgent(t, owner, "Claude Code");
    const codex = await addAgent(t, owner, "Codex");
    for (const line of ["a", "b", "c", "d"]) {
      await agentEdit(line < "c" ? claude : codex, [{ type: "append", text: `${line}\n` }]);
      await agentEdit(line < "c" ? codex : claude, [{ type: "append", text: `${line}${line}\n` }]);
    }
    expect((await agentCheckpoints(owner)).map((item) => item.agentName)).toEqual(["Claude Code"]);
  });

  it("saves a new checkpoint after the window, and after a large change even when the length stays the same", async () => {
    const t = setup();
    const { as: owner } = await signIn(t);
    const block = "x".repeat(1_500);
    await enableNote(owner, NOTE, `# Plan\n${block}\n`);
    const claude = await addAgent(t, owner, "Claude Code");

    await agentEdit(claude, [{ type: "append", text: "a\n" }]);
    vi.advanceTimersByTime(AGENT_CHECKPOINT_WINDOW_MS);
    await agentEdit(claude, [{ type: "append", text: "b\n" }]);
    expect(await agentCheckpoints(owner)).toHaveLength(2);

    // This rewrite shares the last checkpoint; the next edit finds 3,000
    // characters changed since it, though the length didn't change, and saves its own.
    await agentEdit(claude, [{ type: "replace", old: block, new: "y".repeat(1_500) }]);
    expect(await agentCheckpoints(owner)).toHaveLength(2);
    await agentEdit(claude, [{ type: "append", text: "c\n" }]);
    const checkpoints = await agentCheckpoints(owner);
    expect(checkpoints).toHaveLength(3);
    const text = await owner.query(api.collab.checkpointText, { noteId: NOTE, checkpointId: checkpoints[2].id });
    expect(text?.text).toBe(`# Plan\n${"y".repeat(1_500)}\na\nb\n`);
  });

  it("starts a new checkpoint after a restore", async () => {
    const t = setup();
    const { as: owner } = await signIn(t);
    const { epoch } = await enableNote(owner, NOTE, "first\n");
    const claude = await addAgent(t, owner, "Claude Code");
    await agentEdit(claude, [{ type: "replace", old: "first", new: "second" }]);
    const [checkpoint] = await agentCheckpoints(owner);
    const restored = await owner.mutation(api.collab.restoreCheckpoint, {
      noteId: NOTE,
      epoch,
      checkpointId: checkpoint.id,
      expectedVersion: 1,
    });
    expect(restored.status).toBe("ok");
    await agentEdit(claude, [{ type: "replace", old: "first", new: "third" }]);
    expect(await agentCheckpoints(owner)).toHaveLength(2);
  });
});

const DAY = 24 * MINUTE * 60;

/* A connected note typed into one character per update, giving periodic checkpoints. */
async function typedNote(updates: number, initial = "") {
  const t = setup();
  const { as: owner } = await signIn(t);
  const { epoch } = await enableNote(owner, NOTE, initial);
  const writer = new TestClient(owner, NOTE, epoch, "c_writer_0001", initial);
  await typeUpdates(writer, updates);
  return { t, owner, epoch, writer };
}

async function typeUpdates(client: TestClient, count: number) {
  for (let i = 0; i < count; i++) {
    const update = client.change({ from: client.text.length, insert: String(i % 10) });
    const result = await client.push([update]);
    expect(result).toMatchObject({ status: "ok" });
    client.text = update.apply();
    client.version++;
  }
}

async function compact(t: Backend) {
  await t.mutation(internal.retention.compactNote, {
    note: (await t.run((ctx) => ctx.db.query("notes").first()))!._id,
    now: Date.now(),
  });
}

async function storedVersions(t: Backend) {
  const batches = await t.run((ctx) => ctx.db.query("noteSteps").collect());
  return { from: Math.min(...batches.map((batch) => batch.fromVersion)), to: Math.max(...batches.map((batch) => batch.toVersion)) };
}

describe("history retention", () => {
  it("removes updates older than 30 days up to the newest old checkpoint, and keeps later versions rebuildable", async () => {
    const { t, owner, writer } = await typedNote(CHECKPOINT_INTERVAL * 2 + 50);
    vi.advanceTimersByTime(31 * DAY);
    await typeUpdates(writer, 10);
    await compact(t);

    // The periodic checkpoint at 400 is the compaction point.
    expect(await storedVersions(t)).toEqual({ from: CHECKPOINT_INTERVAL * 2, to: CHECKPOINT_INTERVAL * 2 + 60 });
    const rebuilt = await owner.query(api.collab.versionText, { noteId: NOTE, version: CHECKPOINT_INTERVAL * 2 + 25 });
    expect(rebuilt?.text).toBe(writer.text.slice(0, CHECKPOINT_INTERVAL * 2 + 25));
    expect(await owner.query(api.collab.versionText, { noteId: NOTE, version: CHECKPOINT_INTERVAL * 2 - 1 })).toBeNull();

    // All three checkpoints were saved the same day; the newest stays, listed as that day's version.
    const checkpoints = await owner.query(api.collab.checkpoints, { noteId: NOTE });
    expect(checkpoints.map(({ reason, version }) => ({ reason, version }))).toEqual([
      { reason: "daily", version: CHECKPOINT_INTERVAL * 2 },
    ]);
    expect(await t.run((ctx) => ctx.db.query("noteCheckpointBodies").collect())).toHaveLength(1);
    expect(await owner.query(api.collab.activity, { noteId: NOTE })).toEqual([]);

    // Compacting again changes nothing.
    await compact(t);
    expect(await storedVersions(t)).toEqual({ from: CHECKPOINT_INTERVAL * 2, to: CHECKPOINT_INTERVAL * 2 + 60 });
  });

  it("lets a client rebase from the compaction point onwards, and sends an older client back to the current text", async () => {
    const { t, owner, epoch, writer } = await typedNote(CHECKPOINT_INTERVAL + 20);
    const floor = CHECKPOINT_INTERVAL;
    // Two tabs that went offline before the compaction point, at it, and just after it.
    const behind = new TestClient(owner, NOTE, epoch, "c_behind_0001", writer.text.slice(0, floor - 5), floor - 5);
    const atFloor = new TestClient(owner, NOTE, epoch, "c_atflor_0001", writer.text.slice(0, floor), floor);
    const after = new TestClient(owner, NOTE, epoch, "c_after__0001", writer.text.slice(0, floor + 3), floor + 3);
    vi.advanceTimersByTime(31 * DAY);
    await typeUpdates(writer, 5);
    await compact(t);
    expect((await storedVersions(t)).from).toBe(floor);

    for (const client of [atFloor, after]) {
      const steps = await owner.query(api.collab.stepsSince, { noteId: NOTE, epoch, since: client.version });
      expect(steps.status === "ok" && steps.batches[0].fromVersion).toBe(client.version);
      const result = await client.push([client.change({ from: 0, insert: "> " })]);
      expect(result).toMatchObject({ status: "ok" });
    }
    expect(await contentOf(t)).toBe(`> > ${writer.text}`);

    // The tab from before the compaction point is told its base is gone, so
    // the browser keeps its unsent text aside and reloads the current note.
    expect(await owner.query(api.collab.stepsSince, { noteId: NOTE, epoch, since: behind.version })).toEqual({
      status: "invalid_base",
    });
    expect(await behind.push([behind.change({ from: 0, insert: "lost? " })])).toEqual({
      status: "error",
      code: "too_far_behind",
    });
    expect(await contentOf(t)).toBe(`> > ${writer.text}`);
  });

  it("tells an idle tab its base is gone even when no updates remain", async () => {
    const { t, owner, epoch, writer } = await typedNote(CHECKPOINT_INTERVAL);
    vi.advanceTimersByTime(31 * DAY);
    await compact(t);
    expect(await t.run((ctx) => ctx.db.query("noteSteps").collect())).toEqual([]);
    expect(await owner.query(api.collab.stepsSince, { noteId: NOTE, epoch, since: 10 })).toEqual({ status: "invalid_base" });
    expect(await owner.query(api.collab.stepsSince, { noteId: NOTE, epoch, since: CHECKPOINT_INTERVAL })).toMatchObject({
      status: "ok",
      batches: [],
    });
    const result = await writer.push([writer.change({ from: 0, insert: "new " })]);
    expect(result).toEqual({ status: "ok", version: CHECKPOINT_INTERVAL + 1 });
  });

  it("refuses an agent edit based on a version before the compaction point", async () => {
    const { t, owner, epoch, writer } = await typedNote(CHECKPOINT_INTERVAL + 10, "# Title\n");
    const claude = await addAgent(t, owner, "Claude Code");
    vi.advanceTimersByTime(31 * DAY);
    await compact(t);
    const stale = await claude(`notes/${NOTE}`, {
      method: "PATCH",
      body: { version: `${epoch}.${CHECKPOINT_INTERVAL - 1}`, requestId: "req-stale-00001", edits: [{ type: "append", text: "x" }] },
    });
    expect(stale.status).toBe(409);
    expect(stale.json).toMatchObject({ error: { code: "base_too_old" } });
    const fresh = await claude(`notes/${NOTE}`, {
      method: "PATCH",
      body: {
        version: `${epoch}.${CHECKPOINT_INTERVAL + 5}`,
        requestId: "req-fresh-00001",
        edits: [{ type: "replace", old: "# Title", new: "# Plan" }],
      },
    });
    expect(fresh.status).toBe(200);
    expect(await contentOf(t)).toBe(writer.text.replace("# Title", "# Plan"));
  });

  it("keeps one saved version per day after 30 days, and none after a year except the compaction point", async () => {
    const t = setup();
    const { as: owner } = await signIn(t);
    await enableNote(owner, NOTE, "v0\n");
    const claude = await addAgent(t, owner, "Claude Code");
    // Two agent runs a day apart from each other, each with two checkpoints.
    for (const day of [0, 1]) {
      if (day) vi.advanceTimersByTime(DAY);
      await agentEdit(claude, [{ type: "append", text: `day ${day} morning\n` }]);
      vi.advanceTimersByTime(AGENT_CHECKPOINT_WINDOW_MS);
      await agentEdit(claude, [{ type: "append", text: `day ${day} noon\n` }]);
    }
    vi.advanceTimersByTime(40 * DAY);
    await compact(t);
    const daily = await agentCheckpoints(owner);
    expect(daily).toHaveLength(2);
    const texts = await Promise.all(
      daily.map((item) => owner.query(api.collab.checkpointText, { noteId: NOTE, checkpointId: item.id })),
    );
    expect(texts.map((item) => item?.text.split("\n").filter(Boolean).at(-1))).toEqual(["day 0 morning", "day 1 morning"]);

    vi.advanceTimersByTime(365 * DAY);
    await compact(t);
    const left = await owner.query(api.collab.checkpoints, { noteId: NOTE });
    expect(left.map((item) => item.id)).toEqual([daily[1].id]);
    expect(await owner.query(api.collab.snapshot, { noteId: NOTE })).toMatchObject({ status: "ok" });
  });

  it("finds notes whose checkpoints just aged out from the daily sweep", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-01T12:00:00Z"));
    const { t, owner, writer } = await typedNote(CHECKPOINT_INTERVAL + 5);
    const other = await signIn(t, "Other");
    await enableNote(other.as, "Note000002", "recent");
    vi.advanceTimersByTime(31 * DAY);
    await typeUpdates(writer, 1);
    await t.mutation(internal.retention.sweep, { limit: "full", cursor: null });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect((await storedVersions(t)).from).toBe(CHECKPOINT_INTERVAL);
    expect(await owner.query(api.collab.versionText, { noteId: NOTE, version: CHECKPOINT_INTERVAL + 6 })).toMatchObject({
      version: CHECKPOINT_INTERVAL + 6,
    });
  });
});
