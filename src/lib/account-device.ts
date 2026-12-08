import Dexie from "dexie";
import { getDB, LOCAL_OWNER, type NoteContent } from "@/lib/local-db";
import { unsentAsKept } from "@/lib/collab/store";

/*
 * What this device does with a deleted account's notes, its Kept text and
 * its Trash. Removing erases them. Keeping hands them to the Local user as
 * Local only notes, since nobody can sign in to that account again to see
 * them, with text a tab hadn't sent to a connected note as Kept text.
 */
export async function releaseAccountNotes(owner: string, { remove }: { remove: boolean }) {
  if (owner === LOCAL_OWNER) return;
  const db = getDB();
  await db.transaction("rw", [db.notes, db.collabClients, db.recoveries, db.pendingUploads, db.trash], async () => {
    const notes = await db.notes
      .where("[owner+updatedAt]")
      .between([owner, Dexie.minKey], [owner, Dexie.maxKey])
      .toArray();
    const now = Date.now();
    for (const note of notes) {
      if (!remove) {
        // Text a tab hadn't sent to a connected note exists only here now, so it stays as Kept text.
        const known = (await db.recoveries.where("noteId").equals(note.id).toArray()).map((record) => record.text);
        const unsent = await unsentAsKept(note.id, [note.content, ...known], now);
        if (unsent.length) await db.recoveries.bulkAdd(unsent);
      }
      await db.collabClients.where("noteId").equals(note.id).delete();
      await db.pendingUploads.delete(note.id);
      if (remove) {
        await db.recoveries.where("noteId").equals(note.id).delete();
        await db.notes.delete(note.id);
      } else {
        const local: NoteContent = { ...note, owner: LOCAL_OWNER, cloudStatus: "local" };
        delete local.cloudRevision;
        delete local.collab;
        delete local.pulls;
        delete local.unclaimed;
        await db.notes.put(local);
      }
    }
    const trashed = db.trash.filter((entry) => entry.owner === owner);
    if (remove) await trashed.delete();
    else await trashed.modify((entry) => {
      entry.owner = LOCAL_OWNER;
      entry.note = { ...entry.note, owner: LOCAL_OWNER };
    });
  });
}
