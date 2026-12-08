// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { getDB, LOCAL_OWNER, type NoteContent } from "../../src/lib/local-db";
import {
  eraseLocalNote,
  listLocalTrash,
  LOCAL_TRASH_GRACE_MS,
  purgeLocalTrash,
  restoreLocalNote,
  trashLocalNote,
} from "../../src/lib/trash";

const note = (id: string, owner = LOCAL_OWNER): NoteContent => ({ id, owner, content: `text of ${id}`, updatedAt: 1, cloudStatus: "local" });

beforeEach(async () => {
  const db = getDB();
  await Promise.all(db.tables.map((table) => table.clear()));
});

describe("this device's Trash", () => {
  it("takes a note and its Kept text out of the list, and restores both", async () => {
    const db = getDB();
    await db.notes.add(note("a"));
    await db.recoveries.add({ noteId: "a", text: "kept", reason: "unmerged", createdAt: 1 });

    expect(await trashLocalNote("a", 100)).toBe(true);
    expect(await db.notes.get("a")).toBeUndefined();
    expect(await db.recoveries.count()).toBe(0);
    expect(await listLocalTrash(LOCAL_OWNER, 100)).toMatchObject([{ id: "a", deletedAt: 100, purgeAt: 100 + LOCAL_TRASH_GRACE_MS }]);

    expect(await restoreLocalNote("a", 200)).toEqual({ id: "a", keptText: true });
    expect(await db.notes.get("a")).toEqual(note("a"));
    expect(await db.recoveries.where("noteId").equals("a").toArray()).toMatchObject([{ text: "kept" }]);
    expect(await listLocalTrash(LOCAL_OWNER, 200)).toEqual([]);
  });

  it("lists only the owner's notes, newest deleted first", async () => {
    const db = getDB();
    await db.notes.bulkAdd([note("a"), note("b"), note("c", "user_a")]);
    await trashLocalNote("a", 1);
    await trashLocalNote("b", 2);
    await trashLocalNote("c", 3);
    expect((await listLocalTrash(LOCAL_OWNER, 10)).map((entry) => entry.id)).toEqual(["b", "a"]);
    expect((await listLocalTrash("user_a", 10)).map((entry) => entry.id)).toEqual(["c"]);
  });

  it("erases notes past their window, and won't restore them", async () => {
    const db = getDB();
    await db.notes.bulkAdd([note("old"), note("new")]);
    await trashLocalNote("old", 0);
    await trashLocalNote("new", LOCAL_TRASH_GRACE_MS);
    const later = LOCAL_TRASH_GRACE_MS + 1;
    expect(await listLocalTrash(LOCAL_OWNER, later)).toMatchObject([{ id: "new" }]);
    expect(await restoreLocalNote("old", later)).toBeNull();

    await purgeLocalTrash(later);
    expect(await db.trash.toCollection().primaryKeys()).toEqual(["new"]);
    await eraseLocalNote("new");
    expect(await db.trash.count()).toBe(0);
  });
});
