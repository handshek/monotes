import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { DELETED_NOTE_GRACE_MS } from "../../convex/deletion";
import { TestClient, agentFetch, createAgent, enableNote, setup, signIn, type Backend } from "./backend-helpers";

const NOTE = "Note000001";
const OTHER = "Note000002";
const DAY = 24 * 60 * 60 * 1000;

async function noteRow(t: Backend, userId: Id<"users">, noteId = NOTE) {
  return t.run((ctx) =>
    ctx.db
      .query("notes")
      .withIndex("by_user_and_noteId", (q) => q.eq("userId", userId).eq("noteId", noteId))
      .unique(),
  );
}

/* How many rows each table holds for one note, besides the note itself. */
async function historyOf(t: Backend, note: Id<"notes">) {
  return t.run(async (ctx) => {
    const checkpoints = await ctx.db.query("noteCheckpoints").withIndex("by_note", (q) => q.eq("note", note)).collect();
    const bodies = await Promise.all(checkpoints.map((checkpoint) => ctx.db.get(checkpoint.body)));
    return {
      steps: (await ctx.db.query("noteSteps").withIndex("by_note_to", (q) => q.eq("note", note)).collect()).length,
      checkpoints: checkpoints.length,
      bodies: bodies.filter(Boolean).length,
      activity: (await ctx.db.query("noteActivity").withIndex("by_note", (q) => q.eq("note", note)).collect()).length,
      clients: (await ctx.db.query("collabClients").withIndex("by_note_client", (q) => q.eq("note", note)).collect()).length,
      grants: (await ctx.db.query("agentGrants").withIndex("by_note", (q) => q.eq("note", note)).collect()).length,
      listings: (await ctx.db.query("noteListings").withIndex("by_note", (q) => q.eq("note", note)).collect()).length,
    };
  });
}

// Scheduled continuations stay queued, so each test runs every purge itself.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
});
afterEach(() => {
  vi.useRealTimers();
});

const NOTHING = { steps: 0, checkpoints: 0, bodies: 0, activity: 0, clients: 0, grants: 0, listings: 0 };

/* Move a deleted note's erasure date into the past, as if the grace window had passed. */
async function passGraceWindow(t: Backend, note: Id<"notes">) {
  await t.run(async (ctx) => {
    const row = await ctx.db.get(note);
    await ctx.db.patch(note, { purgeAt: (row!.deletedAt ?? Date.now()) - 1 });
  });
}

async function purge(t: Backend) {
  await t.mutation(internal.deletion.purgeDueNotes, {});
}

async function connectedNoteWithHistory() {
  const t = setup();
  const { userId, as: owner } = await signIn(t);
  const enabled = await enableNote(owner, NOTE, "# Plan\n");
  const tab = new TestClient(owner, NOTE, enabled.epoch, "c_tab_one_0001", enabled.text);
  const typed = tab.change({ from: tab.text.length, insert: "secret step\n" });
  expect(await tab.push([typed])).toMatchObject({ status: "ok" });
  const agent = await createAgent(owner);
  await owner.mutation(api.agents.setGrant, { noteId: NOTE, connectionId: agent.connectionId, access: "edit" });
  const note = (await noteRow(t, userId))!;
  return { t, userId, owner, epoch: enabled.epoch, agent, call: agentFetch(t, agent.token), note: note._id };
}

describe("deleting a connected note", () => {
  it("ends agent access at once and keeps the content only until the grace window passes", async () => {
    const { t, userId, owner, call, note } = await connectedNoteWithHistory();
    const before = Date.now();
    expect(await owner.mutation(api.collab.deleteCloudNote, { noteId: NOTE })).toEqual({ status: "deleted" });

    expect((await call(`notes/${NOTE}`)).status).toBe(404);
    const deleted = (await noteRow(t, userId))!;
    expect(deleted.content).toBe("# Plan\nsecret step\n");
    expect(deleted.purgeAt! - deleted.deletedAt!).toBe(DELETED_NOTE_GRACE_MS);
    expect(deleted.deletedAt).toBeGreaterThanOrEqual(before);
    expect(await historyOf(t, note)).toMatchObject({ grants: 0, listings: 0, steps: 1, activity: 1 });

    await purge(t);
    expect((await noteRow(t, userId))!.content).toBe("# Plan\nsecret step\n");
  });

  it("erases the content and history, leaving a tombstone that late writes can't bring back", async () => {
    const { t, userId, owner, epoch, call, note } = await connectedNoteWithHistory();
    await owner.mutation(api.collab.deleteCloudNote, { noteId: NOTE });
    await passGraceWindow(t, note);
    await purge(t);

    expect(await historyOf(t, note)).toEqual(NOTHING);
    const tombstone = (await noteRow(t, userId))!;
    expect(tombstone).toMatchObject({ content: "", collab: { epoch } });
    expect(tombstone.deletedAt).toBeDefined();
    expect(tombstone.purgedAt).toBeDefined();
    expect(tombstone.purgeAt).toBeUndefined();

    const late = new TestClient(owner, NOTE, epoch, "c_tab_two_0002", "");
    expect(await late.push([late.change({ from: 0, insert: "back" })])).toMatchObject({ code: "deleted" });
    expect(
      await owner.mutation(api.notes.uploadNote, { noteId: NOTE, content: "old tab", updatedAt: 1, baseRevision: null, explicit: true }),
    ).toEqual({ status: "connected" });
    expect(await owner.mutation(api.collab.enable, { noteId: NOTE, localText: "again" })).toEqual({ status: "deleted" });
    expect((await call(`notes/${NOTE}`)).status).toBe(404);
    expect((await noteRow(t, userId))!.content).toBe("");
    expect(await owner.query(api.notes.listUserNotes, {})).toMatchObject({ notes: [] });
  });

  it("erases a long history over several transactions", async () => {
    const { t, userId, owner, note } = await connectedNoteWithHistory();
    await t.run(async (ctx) => {
      for (let index = 0; index < 1_500; index++) {
        await ctx.db.insert("noteActivity", { note, kind: "agent_edit", fromVersion: index, toVersion: index + 1, createdAt: 0 });
      }
    });
    await owner.mutation(api.collab.deleteCloudNote, { noteId: NOTE });
    await passGraceWindow(t, note);

    await purge(t);
    const partway = await historyOf(t, note);
    expect(partway.activity).toBeGreaterThan(0);
    expect((await noteRow(t, userId))!.content).not.toBe("");
    const scheduled = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
    expect(scheduled.map((job) => job.name)).toContain("deletion:purgeDueNotes");

    await purge(t);
    expect(await historyOf(t, note)).toEqual(NOTHING);
    expect((await noteRow(t, userId))!.content).toBe("");
  });
});

describe("deleting a Synced note", () => {
  it("erases its text after the grace window, and a device that still holds it learns it was deleted", async () => {
    const t = setup();
    const { userId, as: owner } = await signIn(t);
    await owner.mutation(api.notes.uploadNote, { noteId: NOTE, content: "private", updatedAt: 1, baseRevision: null });
    await owner.mutation(api.collab.deleteCloudNote, { noteId: NOTE });
    const note = (await noteRow(t, userId))!._id;
    await passGraceWindow(t, note);
    await purge(t);

    expect((await noteRow(t, userId))!.content).toBe("");
    expect(await historyOf(t, note)).toEqual(NOTHING);
    expect(await owner.query(api.collab.openInfo, { noteId: NOTE })).toEqual({ status: "deleted", collab: false });
    expect(await owner.query(api.collab.openContent, { noteId: NOTE })).toBeNull();
    expect(
      await owner.mutation(api.notes.uploadNote, { noteId: NOTE, content: "private", updatedAt: 2, baseRevision: 1 }),
    ).toEqual({ status: "deleted" });
  });

  it("is never erased once Sync to cloud brings it back", async () => {
    const t = setup();
    const { userId, as: owner } = await signIn(t);
    await owner.mutation(api.notes.uploadNote, { noteId: NOTE, content: "first", updatedAt: 1, baseRevision: null });
    await owner.mutation(api.collab.deleteCloudNote, { noteId: NOTE });
    expect(
      await owner.mutation(api.notes.uploadNote, { noteId: NOTE, content: "kept", updatedAt: 2, baseRevision: null, explicit: true }),
    ).toMatchObject({ status: "ok" });
    const revived = (await noteRow(t, userId))!;
    expect(revived).toMatchObject({ content: "kept" });
    expect(revived.deletedAt).toBeUndefined();
    expect(revived.purgeAt).toBeUndefined();

    await purge(t);
    expect((await noteRow(t, userId))!.content).toBe("kept");
  });

  it("answers missing once its content is erased, so a device holding a copy keeps it", async () => {
    const t = setup();
    const { userId, as: owner } = await signIn(t);
    await owner.mutation(api.notes.uploadNote, { noteId: NOTE, content: "text", updatedAt: 1, baseRevision: null });
    await owner.mutation(api.collab.deleteCloudNote, { noteId: NOTE });
    const note = (await noteRow(t, userId))!._id;
    // Still in the account's Trash: deleting again keeps it there.
    expect(await owner.mutation(api.collab.deleteCloudNote, { noteId: NOTE })).toEqual({ status: "deleted" });

    await passGraceWindow(t, note);
    // Past its erasure date, even before the hourly job reaches it, nothing in the account can be restored.
    expect(await owner.mutation(api.collab.deleteCloudNote, { noteId: NOTE })).toEqual({ status: "missing" });
    await purge(t);
    expect(await owner.mutation(api.collab.deleteCloudNote, { noteId: NOTE })).toEqual({ status: "missing" });
    expect(await owner.mutation(api.collab.deleteCloudNote, { noteId: OTHER })).toEqual({ status: "missing" });
  });

  it("deleting it twice keeps the first erasure date", async () => {
    const t = setup();
    const { userId, as: owner } = await signIn(t);
    await owner.mutation(api.notes.uploadNote, { noteId: NOTE, content: "text", updatedAt: 1, baseRevision: null });
    await owner.mutation(api.collab.deleteCloudNote, { noteId: NOTE });
    const deleted = (await noteRow(t, userId))!;
    await t.run((ctx) => ctx.db.patch(deleted._id, { purgeAt: 1234 }));
    await owner.mutation(api.collab.deleteCloudNote, { noteId: NOTE });
    expect((await noteRow(t, userId))!.purgeAt).toBe(1234);
  });
});

describe("erasing deleted notes", () => {
  it("leaves live notes and other people's notes alone", async () => {
    const t = setup();
    const alice = await signIn(t, "Alice");
    const bob = await signIn(t, "Bob");
    await alice.as.mutation(api.notes.uploadNote, { noteId: NOTE, content: "alice gone", updatedAt: 1, baseRevision: null });
    await alice.as.mutation(api.notes.uploadNote, { noteId: OTHER, content: "alice stays", updatedAt: 1, baseRevision: null });
    await bob.as.mutation(api.notes.uploadNote, { noteId: NOTE, content: "bob stays", updatedAt: 1, baseRevision: null });
    await alice.as.mutation(api.collab.deleteCloudNote, { noteId: NOTE });
    await passGraceWindow(t, (await noteRow(t, alice.userId))!._id);
    await purge(t);

    expect((await noteRow(t, alice.userId))!.content).toBe("");
    expect((await noteRow(t, alice.userId, OTHER))!.content).toBe("alice stays");
    expect((await noteRow(t, bob.userId))!.content).toBe("bob stays");
  });

  it("gives notes deleted before erasure existed a date counted from their deletion", async () => {
    const t = setup();
    const { userId } = await signIn(t);
    const old = Date.now() - 45 * DAY;
    const recent = Date.now() - 2 * DAY;
    await t.run(async (ctx) => {
      await ctx.db.insert("notes", { userId, noteId: NOTE, content: "old", updatedAt: old, deletedAt: old });
      await ctx.db.insert("notes", { userId, noteId: OTHER, content: "recent", updatedAt: recent, deletedAt: recent });
    });
    await t.mutation(internal.deletion.backfillPurgeDates, {});
    expect((await noteRow(t, userId, OTHER))!.purgeAt).toBe(recent + DELETED_NOTE_GRACE_MS);
    await purge(t);

    expect((await noteRow(t, userId))!.content).toBe("");
    expect((await noteRow(t, userId, OTHER))!.content).toBe("recent");
    await t.mutation(internal.deletion.backfillPurgeDates, {});
    expect((await noteRow(t, userId))!.purgeAt).toBeUndefined();
  });
});
