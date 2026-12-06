import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { createAgent, enableNote, setup, signIn, type Backend } from "./backend-helpers";

const NOTE = "Note000001";
const OTHER = "Note000002";

async function noteRow(t: Backend, userId: Id<"users">, noteId = NOTE) {
  return t.run((ctx) =>
    ctx.db
      .query("notes")
      .withIndex("by_user_and_noteId", (q) => q.eq("userId", userId).eq("noteId", noteId))
      .unique(),
  );
}

// Scheduled continuations stay queued, so each test runs every purge itself.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("the account's Trash", () => {
  it("lists deleted notes still in their grace window, newest first, and only the owner's", async () => {
    const t = setup();
    const alice = await signIn(t, "Alice");
    const bob = await signIn(t, "Bob");
    for (const noteId of [NOTE, OTHER]) {
      await alice.as.mutation(api.notes.uploadNote, { noteId, content: `# ${noteId}\nbody`, updatedAt: 1, baseRevision: null });
    }
    await bob.as.mutation(api.notes.uploadNote, { noteId: NOTE, content: "bob's", updatedAt: 1, baseRevision: null });
    await alice.as.mutation(api.collab.deleteCloudNote, { noteId: NOTE });
    await alice.as.mutation(api.collab.deleteCloudNote, { noteId: OTHER });
    await bob.as.mutation(api.collab.deleteCloudNote, { noteId: NOTE });

    const trash = await alice.as.query(api.deletion.listDeletedNotes, {});
    expect(trash?.account).toBe(alice.userId);
    expect(trash?.notes.map((note) => note.noteId)).toEqual([OTHER, NOTE]);
    expect(trash?.notes[0]).toMatchObject({ head: `# ${OTHER}\nbody`, connected: false });
    expect(await t.query(api.deletion.listDeletedNotes, {})).toBeNull();
  });

  it("restores a deleted note with its text, back into the account's list", async () => {
    const t = setup();
    const { userId, as: owner } = await signIn(t);
    await owner.mutation(api.notes.uploadNote, { noteId: NOTE, content: "plan", updatedAt: 1, baseRevision: null });
    await owner.mutation(api.collab.deleteCloudNote, { noteId: NOTE });
    expect(await owner.mutation(api.deletion.restoreNote, { noteId: NOTE })).toEqual({ status: "restored", connected: false });

    const row = (await noteRow(t, userId))!;
    expect(row).toMatchObject({ content: "plan" });
    expect(row.deletedAt ?? row.purgeAt ?? row.purgedAt).toBeUndefined();
    expect((await owner.query(api.notes.listUserNotes, {}))?.notes.map((note) => note.noteId)).toEqual([NOTE]);
    expect((await owner.query(api.deletion.listDeletedNotes, {}))?.notes).toEqual([]);
    await t.mutation(internal.deletion.purgeDueNotes, {});
    expect((await noteRow(t, userId))!.content).toBe("plan");
  });

  it("restores a connected note connected, without the agent access it lost", async () => {
    const t = setup();
    const { as: owner } = await signIn(t);
    const enabled = await enableNote(owner, NOTE, "# Plan\n");
    const agent = await createAgent(owner);
    await owner.mutation(api.agents.setGrant, { noteId: NOTE, connectionId: agent.connectionId, access: "edit" });
    await owner.mutation(api.collab.deleteCloudNote, { noteId: NOTE });

    expect(await owner.mutation(api.deletion.restoreNote, { noteId: NOTE })).toEqual({ status: "restored", connected: true });
    expect(await owner.query(api.collab.openInfo, { noteId: NOTE })).toMatchObject({ status: "ok", epoch: enabled.epoch });
    const connections = await owner.query(api.agents.listConnections, {});
    expect(connections?.[0]?.notes).toEqual([]);
  });

  it("refuses to restore once the grace window has passed or the note was erased", async () => {
    const t = setup();
    const { userId, as: owner } = await signIn(t);
    await owner.mutation(api.notes.uploadNote, { noteId: NOTE, content: "gone", updatedAt: 1, baseRevision: null });
    await owner.mutation(api.collab.deleteCloudNote, { noteId: NOTE });
    const note = (await noteRow(t, userId))!;
    await t.run((ctx) => ctx.db.patch(note._id, { purgeAt: Date.now() - 1 }));
    expect(await owner.mutation(api.deletion.restoreNote, { noteId: NOTE })).toEqual({ status: "erased" });

    await t.mutation(internal.deletion.purgeDueNotes, {});
    expect(await owner.mutation(api.deletion.restoreNote, { noteId: NOTE })).toEqual({ status: "erased" });
    expect((await noteRow(t, userId))!.content).toBe("");
  });

  it("deletes a note forever at once, and never a live one or someone else's", async () => {
    const t = setup();
    const alice = await signIn(t, "Alice");
    const bob = await signIn(t, "Bob");
    await alice.as.mutation(api.notes.uploadNote, { noteId: NOTE, content: "erase me", updatedAt: 1, baseRevision: null });
    await alice.as.mutation(api.notes.uploadNote, { noteId: OTHER, content: "live", updatedAt: 1, baseRevision: null });
    expect(await alice.as.mutation(api.deletion.deleteForever, { noteId: OTHER })).toEqual({ status: "missing" });
    await alice.as.mutation(api.collab.deleteCloudNote, { noteId: NOTE });
    expect(await bob.as.mutation(api.deletion.deleteForever, { noteId: NOTE })).toEqual({ status: "missing" });
    expect(await t.mutation(api.deletion.deleteForever, { noteId: NOTE })).toEqual({ status: "signed_out" });

    expect(await alice.as.mutation(api.deletion.deleteForever, { noteId: NOTE })).toEqual({ status: "erasing" });
    await t.mutation(internal.deletion.purgeDueNotes, {});
    const row = (await noteRow(t, alice.userId))!;
    expect(row.content).toBe("");
    expect(row.purgedAt).toBeDefined();
    expect((await noteRow(t, alice.userId, OTHER))!.content).toBe("live");
    expect((await alice.as.query(api.deletion.listDeletedNotes, {}))?.notes).toEqual([]);
  });

  it("erases a note whose syncing stopped at once, without listing it in Trash", async () => {
    const t = setup();
    const { userId, as: owner } = await signIn(t);
    await owner.mutation(api.notes.uploadNote, { noteId: NOTE, content: "kept on the device", updatedAt: 1, baseRevision: null });
    expect(await owner.mutation(api.collab.deleteCloudNote, { noteId: NOTE, onlyOrdinary: true })).toEqual({ status: "deleted" });
    await t.mutation(internal.deletion.purgeDueNotes, {});
    const row = (await noteRow(t, userId))!;
    expect(row.content).toBe("");
    expect(row.purgedAt).toBeDefined();
    expect((await owner.query(api.deletion.listDeletedNotes, {}))?.notes).toEqual([]);
    expect(await owner.mutation(api.deletion.restoreNote, { noteId: NOTE })).toEqual({ status: "erased" });
  });
});
