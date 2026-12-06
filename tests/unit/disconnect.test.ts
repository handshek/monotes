import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { api } from "../../convex/_generated/api";
import { PURGE_BATCH } from "../../convex/lib/history";
import { TestClient, agentFetch, createAgent, enableNote, setup, signIn, viaProxy, type Backend } from "./backend-helpers";

const NOTE = "Stop000001";
const CLIENT = "c_tab_one_0001";

const noteBody = z.object({ note: z.object({ version: z.string(), content: z.string() }) });

async function connectedWithAgent(text: string) {
  const t = setup();
  const { userId, as: owner } = await signIn(t);
  const enabled = await enableNote(owner, NOTE, text);
  const agent = await createAgent(owner);
  await owner.mutation(api.agents.setGrant, { noteId: NOTE, connectionId: agent.connectionId, access: "edit" });
  return { t, userId, owner, enabled, agent, call: agentFetch(t, agent.token) };
}

async function historyRows(t: Backend) {
  return t.run(async (ctx) => ({
    steps: (await ctx.db.query("noteSteps").collect()).length,
    checkpoints: (await ctx.db.query("noteCheckpoints").collect()).length,
    bodies: (await ctx.db.query("noteCheckpointBodies").collect()).length,
    activity: (await ctx.db.query("noteActivity").collect()).length,
    clients: (await ctx.db.query("collabClients").collect()).length,
    grants: (await ctx.db.query("agentGrants").collect()).length,
  }));
}

const EMPTY_HISTORY = { steps: 0, checkpoints: 0, bodies: 0, activity: 0, clients: 0, grants: 0 };

afterEach(() => {
  vi.useRealTimers();
});

describe("stopping live editing", () => {
  it("keeps the latest text as an ordinary Synced note and refuses every later collaboration write", async () => {
    const { t, owner, enabled, call } = await connectedWithAgent("# Plan\n");
    const human = new TestClient(owner, NOTE, enabled.epoch, CLIENT, "# Plan\n");
    expect(await human.push([human.change({ from: 6, insert: " v2" })])).toMatchObject({ status: "ok" });
    const { note: read } = noteBody.parse((await call(`notes/${NOTE}`)).json);

    const result = await owner.mutation(api.collab.disconnect, { noteId: NOTE, epoch: enabled.epoch });
    expect(result).toMatchObject({ status: "disconnected", content: "# Plan v2\n", revision: 1 });
    expect(await owner.query(api.collab.openInfo, { noteId: NOTE })).toMatchObject({ status: "ok", epoch: null, revision: 1 });
    expect(await historyRows(t)).toEqual(EMPTY_HISTORY);

    // A late agent edit with a token read before the disconnect, and a late tab.
    const late = await call(`notes/${NOTE}`, {
      method: "PATCH",
      body: { version: read.version, requestId: "req-late-0001", edits: [{ type: "append", text: "agent" }] },
    });
    expect(late.status).toBe(404);
    expect((await call(`notes/${NOTE}`)).status).toBe(404);
    expect((await call("notes")).json).toMatchObject({ notes: [] });
    expect(await human.push([human.change({ from: 0, insert: "late " })], 1)).toEqual({ status: "error", code: "not_collab" });
    expect(await owner.query(api.collab.head, { noteId: NOTE })).toEqual({ status: "not_collab" });

    // No new grant can be made on it, and ordinary uploads take over.
    const agent2 = await createAgent(owner, "Codex");
    expect(
      await owner.mutation(api.agents.setGrant, { noteId: NOTE, connectionId: agent2.connectionId, access: "read" }),
    ).toEqual({ status: "not_connected" });
    expect(
      await owner.mutation(api.notes.uploadNote, { noteId: NOTE, content: "# Plan v3\n", updatedAt: Date.now(), baseRevision: 0 }),
    ).toMatchObject({ status: "conflict" });
    expect(
      await owner.mutation(api.notes.uploadNote, { noteId: NOTE, content: "# Plan v3\n", updatedAt: Date.now(), baseRevision: 1 }),
    ).toEqual({ status: "ok", revision: 2 });
  });

  it("is refused for another epoch, reports an ordinary note again, and needs the owner", async () => {
    const { t, owner, enabled } = await connectedWithAgent("text");
    expect(await owner.mutation(api.collab.disconnect, { noteId: NOTE, epoch: "other" })).toEqual({ status: "epoch_changed" });
    const { as: stranger } = await signIn(t, "Stranger");
    expect(await stranger.mutation(api.collab.disconnect, { noteId: NOTE, epoch: enabled.epoch })).toEqual({ status: "missing" });
    expect(await t.mutation(api.collab.disconnect, { noteId: NOTE, epoch: enabled.epoch })).toEqual({ status: "signed_out" });
    expect((await historyRows(t)).grants).toBe(1);

    await owner.mutation(api.collab.disconnect, { noteId: NOTE, epoch: enabled.epoch });
    // A second device stopping too gets the same ordinary note, not a new revision.
    expect(await owner.mutation(api.collab.disconnect, { noteId: NOTE, epoch: enabled.epoch })).toMatchObject({
      status: "disconnected",
      content: "text",
      revision: 1,
    });
  });

  it("cancels a pending agent setup for the note", async () => {
    const { t, owner, enabled } = await connectedWithAgent("text");
    const pairing = await owner.action(api.pairing.start, {
      noteId: NOTE,
      name: "Codex",
      access: "edit",
      siteOrigin: "http://localhost:3000",
    });
    if (pairing.status !== "created") throw new Error(pairing.status);
    await owner.mutation(api.collab.disconnect, { noteId: NOTE, epoch: enabled.epoch });
    const response = await t.fetch("/agent/v1/pair", {
      method: "POST",
      headers: viaProxy({ "Content-Type": "application/json" }),
      body: JSON.stringify({ code: pairing.code }),
    });
    expect(response.status).toBe(404);
  });

  it("can connect the note again with a fresh history", async () => {
    const { owner, enabled } = await connectedWithAgent("one");
    const old = new TestClient(owner, NOTE, enabled.epoch, CLIENT, "one");
    await old.push([old.change({ from: 3, insert: " two" })]);
    await owner.mutation(api.collab.disconnect, { noteId: NOTE, epoch: enabled.epoch });

    const again = await enableNote(owner, NOTE, "one two");
    expect(again).toMatchObject({ version: 0, text: "one two" });
    expect(again.epoch).not.toBe(enabled.epoch);
    expect(await owner.query(api.collab.checkpoints, { noteId: NOTE })).toHaveLength(1);
    // The old tab's queue belongs to the ended connection.
    expect(await old.push([old.change({ from: 0, insert: "x" })])).toEqual({ status: "error", code: "epoch_changed" });
  });

  it("clears a long history over several runs, and waits for it before connecting again", async () => {
    vi.useFakeTimers();
    const { t, owner, enabled } = await connectedWithAgent("long");
    await t.run(async (ctx) => {
      const note = (await ctx.db.query("notes").first())!;
      for (let index = 0; index < PURGE_BATCH * 2 + 5; index++) {
        await ctx.db.insert("noteSteps", {
          note: note._id,
          fromVersion: index,
          toVersion: index + 1,
          clientId: CLIENT,
          author: { kind: "user" },
          updates: [],
          createdAt: 0,
        });
      }
    });
    await owner.mutation(api.collab.disconnect, { noteId: NOTE, epoch: enabled.epoch });
    expect((await historyRows(t)).steps).toBeGreaterThan(0);
    expect(await owner.mutation(api.collab.enable, { noteId: NOTE, localText: "long" })).toEqual({ status: "busy" });

    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await historyRows(t)).toEqual(EMPTY_HISTORY);
    expect(await owner.mutation(api.collab.enable, { noteId: NOTE, localText: "long" })).toMatchObject({ status: "enabled" });
  });
});
