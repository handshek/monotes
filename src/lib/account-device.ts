import Dexie from "dexie";
import { getDB, LOCAL_OWNER, type NoteContent } from "@/lib/local-db";

/*
 * What this device does with a deleted account's notes, its Kept text and
 * its Trash. Removing erases them. Keeping hands them to the Local user as
 * Local only notes, since nobody can sign in to that account again to see
 * them.
 */
export async function releaseAccountNotes(owner: string, { remove }: { remove: boolean }) {
  if (owner === LOCAL_OWNER) return;
  const db = getDB();
  await db.transaction("rw", [db.notes, db.collabClients, db.recoveries, db.pendingUploads, db.trash], async () => {
    const notes = await db.notes
      .where("[owner+updatedAt]")
      .between([owner, Dexie.minKey], [owner, Dexie.maxKey])
      .toArray();
    for (const note of notes) {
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
