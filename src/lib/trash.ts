import Dexie from "dexie";
import { getDB, type TrashedNote } from "@/lib/local-db";
import { forgetLocalNote } from "@/lib/collab/store";

const DAY_MS = 24 * 60 * 60 * 1000;

/* How long a deleted Local only note stays in this device's Trash, the same window as the cloud's (docs/adr/0003). */
export const LOCAL_TRASH_GRACE_MS = 30 * DAY_MS;

/*
 * Move a Local only note and its Kept text into this device's Trash. Its
 * other per-note state goes, as with any deletion. False if there was no note.
 */
export async function trashLocalNote(noteId: string, now = Date.now()) {
  const db = getDB();
  return db.transaction("rw", [db.notes, db.collabClients, db.recoveries, db.pendingUploads, db.trash], async () => {
    const note = await db.notes.get(noteId);
    if (!note) return false;
    const kept = (await db.recoveries.where("noteId").equals(noteId).toArray()).map((record) => {
      const copy = { ...record };
      delete copy.id;
      return copy;
    });
    await db.trash.put({ id: noteId, owner: note.owner, note, kept, deletedAt: now, purgeAt: now + LOCAL_TRASH_GRACE_MS });
    await forgetLocalNote(noteId);
    return true;
  });
}

/*
 * Put a trashed note back, with its Kept text, as the Local only note it was.
 * False if it isn't in the Trash any more or its window has passed.
 */
export async function restoreLocalNote(noteId: string, now = Date.now()) {
  const db = getDB();
  return db.transaction("rw", [db.notes, db.recoveries, db.trash], async () => {
    const entry = await db.trash.get(noteId);
    if (!entry || entry.purgeAt <= now) return false;
    if (!(await db.notes.get(noteId))) {
      await db.notes.add(entry.note);
      if (entry.kept.length) await db.recoveries.bulkAdd(entry.kept);
    }
    await db.trash.delete(noteId);
    return true;
  });
}

/* Erase a trashed note now. */
export async function eraseLocalNote(noteId: string) {
  await getDB().trash.delete(noteId);
}

/* Erase every trashed note whose window has passed, for every owner on this device. */
export async function purgeLocalTrash(now = Date.now()) {
  return getDB().trash.where("purgeAt").belowOrEqual(now).delete();
}

/* One owner's trashed notes still in their window, most recently deleted first. */
export async function listLocalTrash(owner: string, now = Date.now()): Promise<TrashedNote[]> {
  const entries = await getDB()
    .trash.where("[owner+deletedAt]")
    .between([owner, Dexie.minKey], [owner, Dexie.maxKey])
    .reverse()
    .toArray();
  return entries.filter((entry) => entry.purgeAt > now);
}
