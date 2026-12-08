// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { getDB, LOCAL_OWNER, type NoteContent } from "../../src/lib/local-db";
import { releaseAccountNotes } from "../../src/lib/account-device";
import { trashLocalNote } from "../../src/lib/trash";

const A = "user_a";
const B = "user_b";
const note = (id: string, owner: string, extra: Partial<NoteContent> = {}): NoteContent => ({
  id, owner, content: `text of ${id}`, updatedAt: 1, cloudStatus: "synced", cloudRevision: 3, ...extra,
});

async function seed() {
  const db = getDB();
  await db.notes.bulkAdd([
    note("synced", A),
    note("connected", A, { collab: { epoch: "e1" } }),
    note("trashed", A, { cloudStatus: "local" }),
    note("bob", B),
    note("mine", LOCAL_OWNER, { cloudStatus: "local" }),
  ]);
  await db.recoveries.add({ noteId: "synced", text: "kept", reason: "unmerged", createdAt: 1 });
  await db.pendingUploads.add({ noteId: "synced", clock: 1 });
  await db.collabClients.add({ noteId: "connected", clientId: "c1", epoch: "e1", version: 1, text: "", confirmedSeq: 0, unconfirmed: [], updatedAt: 1 });
  await trashLocalNote("trashed");
}

beforeEach(async () => {
  const db = getDB();
  await Promise.all(db.tables.map((table) => table.clear()));
});

describe("a deleted account's notes on this device", () => {
  it("can be removed, with their Kept text, Trash and sync state, leaving other owners' notes", async () => {
    await seed();
    await releaseAccountNotes(A, { remove: true });
    const db = getDB();
    expect((await db.notes.toCollection().primaryKeys()).sort()).toEqual(["bob", "mine"]);
    expect(await db.recoveries.count()).toBe(0);
    expect(await db.pendingUploads.count()).toBe(0);
    expect(await db.collabClients.count()).toBe(0);
    expect(await db.trash.count()).toBe(0);
  });

  it("can stay as the Local user's Local only notes, Kept text and Trash included", async () => {
    await seed();
    await releaseAccountNotes(A, { remove: false });
    const db = getDB();
    for (const id of ["synced", "connected"]) {
      const row = (await db.notes.get(id))!;
      expect(row).toMatchObject({ owner: LOCAL_OWNER, cloudStatus: "local", content: `text of ${id}` });
      expect(row.collab ?? row.cloudRevision).toBeUndefined();
    }
    expect(await db.notes.get("bob")).toMatchObject({ owner: B, cloudStatus: "synced" });
    expect(await db.recoveries.where("noteId").equals("synced").count()).toBe(1);
    expect(await db.pendingUploads.count()).toBe(0);
    expect(await db.collabClients.count()).toBe(0);
    expect(await db.trash.get("trashed")).toMatchObject({ owner: LOCAL_OWNER, note: { owner: LOCAL_OWNER } });
  });

  it("keeps text a tab hadn't sent to a connected note as Kept text when its notes stay", async () => {
    const db = getDB();
    await db.notes.add(note("connected", A, { content: "sent", collab: { epoch: "e1" } }));
    await db.collabClients.add({
      noteId: "connected",
      clientId: "c1",
      epoch: "e1",
      version: 1,
      text: "sent",
      confirmedSeq: 0,
      unconfirmed: [{ seq: 1, changes: JSON.stringify([4, [0, " and unsent"]]) }],
      updatedAt: 1,
    });
    await releaseAccountNotes(A, { remove: false });
    expect(await db.collabClients.count()).toBe(0);
    expect(await db.notes.get("connected")).toMatchObject({ owner: LOCAL_OWNER, content: "sent" });
    expect((await db.recoveries.toArray()).map(({ noteId, text, reason }) => ({ noteId, text, reason }))).toEqual([
      { noteId: "connected", text: "sent and unsent", reason: "unsent" },
    ]);
  });
});
