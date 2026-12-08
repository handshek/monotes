import Dexie from "dexie";
import type { ConvexReactClient } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../convex/_generated/api";
import { getDB, type NoteContent, type TrashedNote } from "@/lib/local-db";
import { forgetLocalNote, unsentAsKept } from "@/lib/collab/store";
import { generateSlug } from "@/lib/ids";
import { noteTitle } from "@/lib/note-summary";
import type { UploadQueue } from "@/lib/upload-queue";

/*
 * The Trash, wherever a note lives. A Local only note waits in this device's
 * Trash; a Synced or connected note waits in the account's (docs/adr/0003).
 * Callers name the note and where it lives; this module decides which Trash
 * that means and what the person is told when it can't be done.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/* How long a deleted Local only note stays in this device's Trash, the same window as the cloud's (docs/adr/0003). */
export const LOCAL_TRASH_GRACE_MS = 30 * DAY_MS;

/*
 * Move this device's copy of a note and its Kept text into this device's
 * Trash, as a Local only note: usually it is one, and a Synced or connected
 * note lands here only when its account copy is already gone. Text a tab
 * hadn't sent to a connected note goes with it as Kept text. Its other
 * per-note state goes, as with any deletion. False if there was no note.
 */
export async function trashLocalNote(noteId: string, now = Date.now()) {
  return trashCopy(noteId, now, false);
}

/*
 * Let go of this device's copy of a note the account's Trash holds. The copy
 * goes to this device's Trash too, as a Local only note, only when it holds
 * text the account lacks: Kept text, text a tab hadn't sent to a connected
 * note, or text not yet uploaded. Otherwise it is forgotten, so the note isn't
 * listed in both Trashes. True if it went to this device's Trash.
 */
export async function trashCopyAlsoInAccount(noteId: string, now = Date.now()) {
  return trashCopy(noteId, now, true);
}

async function trashCopy(noteId: string, now: number, alsoInAccount: boolean) {
  const db = getDB();
  return db.transaction("rw", [db.notes, db.collabClients, db.recoveries, db.pendingUploads, db.trash], async () => {
    const note = await db.notes.get(noteId);
    if (!note) {
      if (alsoInAccount) await forgetLocalNote(noteId);
      return false;
    }
    const kept: TrashedNote["kept"] = (await db.recoveries.where("noteId").equals(noteId).toArray()).map((record) => {
      const copy = { ...record };
      delete copy.id;
      return copy;
    });
    const known = kept.map((record) => record.text);
    if (alsoInAccount) {
      // The account holds only what reached it, which may not be this copy's own text.
      kept.push(...(await unsentAsKept(noteId, known, now)));
      const unsent = !!(await db.pendingUploads.get(noteId)) && !!note.content.trim() && !known.includes(note.content);
      if (unsent) kept.push({ noteId, text: note.content, reason: "unsent", createdAt: now });
      if (!kept.length) {
        await forgetLocalNote(noteId);
        return false;
      }
    } else {
      kept.push(...(await unsentAsKept(noteId, [note.content, ...known], now)));
    }
    const localOnly: NoteContent = { ...note, cloudStatus: "local" };
    delete localOnly.cloudRevision;
    delete localOnly.collab;
    delete localOnly.pulls;
    const entry: TrashedNote = { id: noteId, owner: note.owner, note: localOnly, kept, deletedAt: now, purgeAt: now + LOCAL_TRASH_GRACE_MS };
    await db.trash.put(alsoInAccount ? { ...entry, alsoInAccount: true } : entry);
    await forgetLocalNote(noteId);
    return true;
  });
}

/*
 * Put a trashed note back, with its Kept text, as the Local only note it was.
 * This device's copy of a note the account also held comes back under an id
 * of its own, so it never hides the account's note on this device. Null if
 * it isn't in the Trash any more or its window has passed.
 */
export async function restoreLocalNote(noteId: string, now = Date.now()): Promise<{ id: string; keptText: boolean } | null> {
  const db = getDB();
  return db.transaction("rw", [db.notes, db.recoveries, db.trash], async () => {
    const entry = await db.trash.get(noteId);
    if (!entry || entry.purgeAt <= now) return null;
    let id = noteId;
    while (entry.alsoInAccount && (id === noteId || (await db.notes.get(id)))) id = generateSlug();
    if (!(await db.notes.get(id))) {
      await db.notes.add({ ...entry.note, id });
      if (entry.kept.length) await db.recoveries.bulkAdd(entry.kept.map((record) => ({ ...record, noteId: id })));
    }
    await db.trash.delete(noteId);
    return { id, keptText: entry.kept.length > 0 };
  });
}

/*
 * The account restored a note: the Kept text of this device's copy, waiting
 * in this device's Trash, goes back with it, and shows once the note opens
 * here. True if there was any.
 */
export async function returnKeptText(noteId: string) {
  const db = getDB();
  return db.transaction("rw", [db.recoveries, db.trash], async () => {
    const entry = await db.trash.get(noteId);
    if (!entry?.alsoInAccount) return false;
    const present = new Set((await db.recoveries.where("noteId").equals(noteId).toArray()).map((record) => record.text));
    const back = entry.kept.filter((record) => !present.has(record.text));
    if (back.length) await db.recoveries.bulkAdd(back);
    await db.trash.delete(noteId);
    return entry.kept.length > 0;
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

/* Where a note lives, which decides which Trash it goes to and what deleting it does. */
export type NotePlace = "device" | "account" | "connected";

/* A note this device doesn't hold is only in the account. */
export function notePlace(note: Pick<NoteContent, "collab" | "cloudStatus"> | null | undefined): NotePlace {
  return note?.collab ? "connected" : note?.cloudStatus === "local" ? "device" : "account";
}

export type AccountTrashList = FunctionReturnType<typeof api.deletion.listDeletedNotes>;

/* A deleted note as the Trash lists it. */
export interface TrashEntry {
  id: string;
  title: string;
  place: NotePlace;
  deletedAt: number;
  purgeAt: number;
  /* This device's copy, with text the account lacks, of a note the account's Trash also held. */
  alsoInAccount?: true;
}

/*
 * One owner's Trash: this device's entries, then the account's when they
 * belong to that owner, most recently deleted first. An account note whose
 * erasure time has passed is left out even before the server erases it.
 */
export function trashEntries(owner: string, device: TrashedNote[], account: AccountTrashList | undefined, now: number): TrashEntry[] {
  const fromDevice: TrashEntry[] = device.map((entry) => ({
    id: entry.id,
    title: noteTitle(entry.note.content),
    place: "device",
    deletedAt: entry.deletedAt,
    purgeAt: entry.purgeAt,
    ...(entry.alsoInAccount ? { alsoInAccount: true } : {}),
  }));
  const fromAccount: TrashEntry[] =
    account && account.account === owner
      ? account.notes
          .filter((note) => note.purgeAt > now)
          .map((note) => ({
            id: note.noteId,
            title: noteTitle(note.head),
            place: note.connected ? "connected" : "account",
            deletedAt: note.deletedAt,
            purgeAt: note.purgeAt,
          }))
      : [];
  return [...fromDevice, ...fromAccount].sort((a, b) => b.deletedAt - a.deletedAt);
}

/* The account's Trash, as the server offers it. */
export interface AccountTrash {
  /* Move a Synced or connected note to the account's Trash. Every agent grant on it ends. */
  remove(noteId: string): Promise<FunctionReturnType<typeof api.collab.deleteCloudNote>>;
  restore(noteId: string): Promise<FunctionReturnType<typeof api.deletion.restoreNote>>;
  /* Erase a note in the account's Trash now instead of at the end of its window. */
  erase(noteId: string): Promise<FunctionReturnType<typeof api.deletion.deleteForever>>;
}

export function convexAccountTrash(client: Pick<ConvexReactClient, "mutation">): AccountTrash {
  return {
    remove: (noteId) => client.mutation(api.collab.deleteCloudNote, { noteId }),
    restore: (noteId) => client.mutation(api.deletion.restoreNote, { noteId }),
    erase: (noteId) => client.mutation(api.deletion.deleteForever, { noteId }),
  };
}

export interface TrashTarget {
  id: string;
  /* The note's title, for what the person is told. */
  title: string;
  place: NotePlace;
  /* Whether this device holds a copy, or only the account does. */
  here?: boolean;
}

/*
 * Which Trash a note went to. A Synced or connected note goes to this
 * device's when its account copy was already gone, and nowhere when this
 * device held no copy either. It goes to both when the account's Trash holds
 * it and this device's copy holds Kept or unsent text the account lacks.
 */
export type TrashedTo = "device" | "account" | "both" | "nowhere";

/*
 * Where a restored note is now, and whether Kept text came back with it:
 * its own, or that of this device's copy when the account restored the note.
 */
export type RestoreResult =
  | { status: "restored"; id: string; connected: boolean; keptText: boolean }
  | { status: "signed_out" }
  | { status: "failed" };

/*
 * Moves notes to the Trash they belong in, restores them and erases them.
 * Moving and erasing throw an Error whose message says why nothing happened,
 * so a dialog can stay open and show it.
 */
export class NoteTrash {
  constructor(
    private account: AccountTrash,
    private uploads: Pick<UploadQueue, "deleteFromCloud">,
    private isOnline: () => boolean = () => navigator.onLine,
  ) {}

  async moveToTrash({ id, title, place, here }: TrashTarget): Promise<TrashedTo> {
    if (place === "device") {
      await trashLocalNote(id);
      return "device";
    }
    return this.leaveAccount(id, here, {
      offline: `You’re offline, so “${title}” wasn’t deleted. Connect to the internet to delete it from your account.`,
      unreachable: `Monotes couldn’t reach your account, so “${title}” wasn’t deleted. Try again.`,
      signedOut: `Your session has ended, so “${title}” wasn’t deleted. Sign in again to delete it from your account. Until then it stays on this device.`,
    });
  }

  /*
   * Remove this device's copy of a connected note another device deleted.
   * The account says whether it still holds the note in its Trash: if so this
   * device forgets its copy, unless the copy holds Kept or unsent text the
   * account lacks. That copy, like one whose account copy is already erased,
   * goes to this device's Trash with its Kept text and unsent text.
   */
  async removeDeletedCopy({ id, title }: Pick<TrashTarget, "id" | "title">): Promise<TrashedTo> {
    return this.leaveAccount(id, true, {
      offline: `You’re offline, so “${title}” stays on this device. Connect to the internet to remove it.`,
      unreachable: `Monotes couldn’t reach your account, so “${title}” stays on this device. Try again.`,
      signedOut: `Your session has ended, so “${title}” stays on this device. Sign in again to remove it.`,
    });
  }

  /*
   * Delete a Synced or connected note in the account, then let go of this
   * device's copy. Throws with the matching reason, keeping the copy, when
   * the account can't confirm.
   */
  private async leaveAccount(
    id: string,
    here: boolean | undefined,
    reasons: { offline: string; unreachable: string; signedOut: string },
  ): Promise<TrashedTo> {
    // The server confirms first: agent access ends, and the account forgets
    // the note, only once it does, so nothing leaves this device before then.
    if (!this.isOnline()) throw new Error(reasons.offline);
    // Only an account that confirms it holds the note in its Trash lets this
    // device forget its copy, and only when the copy holds no text the account
    // lacks. One that holds no restorable copy (deleted and erased elsewhere,
    // or never uploaded) leaves this device's copy as the only one, so it goes
    // to this device's Trash instead.
    const result = await this.uploads
      .deleteFromCloud(id, async (): Promise<{ status: "signed_out" } | { status: TrashedTo }> => {
        const result = await this.account.remove(id);
        if (result.status === "signed_out") return result;
        if (result.status === "deleted") {
          return { status: here && (await trashCopyAlsoInAccount(id)) ? "both" : "account" };
        }
        return { status: here && (await trashLocalNote(id)) ? "device" : "nowhere" };
      })
      .catch(() => {
        throw new Error(reasons.unreachable);
      });
    if (result.status === "signed_out") throw new Error(reasons.signedOut);
    return result.status;
  }

  async restore({ id, place }: Pick<TrashTarget, "id" | "place">): Promise<RestoreResult> {
    if (place === "device") {
      const restored = await restoreLocalNote(id);
      return restored ? { status: "restored", connected: false, ...restored } : { status: "failed" };
    }
    const result = await this.account.restore(id).catch(() => null);
    if (result?.status === "restored") {
      return { status: "restored", id, connected: result.connected, keptText: await returnKeptText(id) };
    }
    if (result?.status === "signed_out") return { status: "signed_out" };
    return { status: "failed" };
  }

  async erase({ id, title, place }: TrashTarget): Promise<void> {
    if (place === "device") {
      await eraseLocalNote(id);
      return;
    }
    const result = await this.account.erase(id).catch(() => {
      throw new Error(`Monotes couldn’t reach your account, so “${title}” wasn’t erased. Try again.`);
    });
    if (result.status === "signed_out") {
      throw new Error(`Your session has ended, so “${title}” wasn’t erased. Sign in again to erase it.`);
    }
  }
}
