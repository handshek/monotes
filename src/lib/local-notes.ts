import Dexie from "dexie";
import { adoptOwnerlessNotes, getDB, LOCAL_OWNER, type NoteContent, type RecoveryRecord } from "./local-db";
import { readCurrentOwner, setCurrentOwner } from "./current-owner";
import type { CloudVersion, NoteCloud } from "./note-cloud";
import { compareNoteRevisions, createDraft, readPendingDraft, type NoteDraft } from "./local-drafts";

/* A note in the current owner's space. Anyone else's reads as missing. */
export async function getNote(slug: string): Promise<NoteContent | null> {
  const note = await getDB().notes.get(slug);
  return note?.owner === readCurrentOwner() ? note : null;
}

export async function listOwnerNotes(owner: string): Promise<NoteContent[]> {
  return getDB().notes
    .where("[owner+updatedAt]")
    .between([owner, Dexie.minKey], [owner, Dexie.maxKey])
    .reverse()
    .toArray();
}

export async function saveNote(draft: NoteDraft): Promise<NoteContent | null> {
  const db = getDB();
  return db.transaction("rw", db.notes, db.recoveries, db.pendingUploads, async () => {
    const existing = await db.notes.get(draft.id);
    if (!existing) return restoreDiscarded(draft);
    if (compareNoteRevisions(existing, draft) >= 0) return existing;
    if (existing.collab) {
      // A connected note only changes through collaboration updates. Keep
      // text typed in the old editor separately instead of dropping it.
      if (existing.content !== draft.content) {
        await db.recoveries.add({ noteId: draft.id, text: draft.content, reason: "older_window", createdAt: Date.now() });
      }
      return existing;
    }
    const { basePulls, ...text } = draft;
    const updated = { ...existing, ...text };
    // Cloud text arrived after this typing began, so the editor never showed it.
    if (basePulls !== undefined && basePulls !== (existing.pulls ?? 0) && existing.content !== draft.content) {
      await keepText(existing.id, existing.content, "cloud_version");
    }
    await db.notes.put(updated);
    if (updated.cloudStatus !== "local" && updated.content !== existing.content) {
      await db.pendingUploads.put({ noteId: updated.id, clock: draft.localRevision.clock });
    }
    return updated;
  });
}

export async function createNewNote(slug: string): Promise<NoteContent> {
  const empty: NoteContent = {
    id: slug,
    owner: readCurrentOwner(),
    content: "",
    updatedAt: 0,
    cloudStatus: "local",
  };
  const note = { ...empty, ...createDraft(empty, "") };
  await getDB().notes.add(note);
  return note;
}

/*
 * A new note that isn't saved until the person types. Its address opens an
 * empty note for the current owner straight away, and the first text creates
 * it, Local only. Starting the same note again changes nothing, so a page
 * that runs this twice still makes one note. False if this device can't keep
 * notes, or refuses local storage, where the note couldn't be found again to
 * save it.
 */
const UNWRITTEN_PREFIX = "monotes-unwritten:";

export async function startNewNote(slug: string): Promise<boolean> {
  try {
    await getDB().open();
    localStorage.setItem(UNWRITTEN_PREFIX + slug, readCurrentOwner());
    return true;
  } catch {
    return false;
  }
}

function unwrittenOwner(slug: string): string | null {
  try {
    return localStorage.getItem(UNWRITTEN_PREFIX + slug);
  } catch {
    return null;
  }
}

function forgetUnwritten(slug: string) {
  try {
    localStorage.removeItem(UNWRITTEN_PREFIX + slug);
  } catch {
    // An unused marker only lets the empty note open again.
  }
}

/* The note to open at this address: the stored one, or the empty one a new note starts as. */
export async function openNote(slug: string): Promise<NoteContent | null> {
  const note = await getNote(slug);
  if (note || unwrittenOwner(slug) !== readCurrentOwner()) return note;
  return { id: slug, owner: readCurrentOwner(), content: "", updatedAt: 0, cloudStatus: "local" };
}

/*
 * Notes deleted for holding nothing, with the owner each belonged to. Shared
 * by every tab, so typing a tab still had in its session storage when the note
 * was deleted brings the note back instead of being dropped as if the person
 * had deleted it.
 */
const DISCARDED_PREFIX = "monotes-discarded-empty:";

function discardedOwner(slug: string): string | null {
  try {
    return localStorage.getItem(DISCARDED_PREFIX + slug);
  } catch {
    return null;
  }
}

/*
 * Typing for a note with no row yet: one deleted while empty comes back, and a
 * new note is written for the first time. Either way it is Local only, for the
 * owner it had.
 */
async function restoreDiscarded(draft: NoteDraft): Promise<NoteContent | null> {
  const owner = discardedOwner(draft.id) ?? unwrittenOwner(draft.id);
  if (owner === null || draft.content === "") return null;
  const { id, content, updatedAt, localRevision } = draft;
  const note: NoteContent = { id, owner, content, updatedAt, localRevision, cloudStatus: "local" };
  await getDB().notes.add(note);
  forgetUnwritten(draft.id);
  try {
    localStorage.removeItem(DISCARDED_PREFIX + draft.id);
  } catch {
    // The marker only matters while a draft might still arrive.
  }
  return note;
}

/*
 * Delete a note that holds nothing: no text, Local only, not connected, and
 * nothing waiting to upload, kept aside or still being saved by this tab.
 * Checks and deletes in one transaction, so a save that lands first keeps it.
 */
export async function discardEmptyNote(slug: string): Promise<boolean> {
  if (readPendingDraft(slug)) return false;
  const db = getDB();
  return db.transaction("rw", db.notes, db.recoveries, db.pendingUploads, async () => {
    const note = await db.notes.get(slug);
    // A new note left before anything was typed: nothing to delete, and its address stops opening.
    if (!note && unwrittenOwner(slug) !== null) {
      forgetUnwritten(slug);
      return true;
    }
    if (!note || note.owner !== readCurrentOwner() || note.content !== "" || note.collab || note.cloudStatus !== "local") {
      return false;
    }
    if ((await db.pendingUploads.get(slug)) || (await db.recoveries.where("noteId").equals(slug).count())) return false;
    // Without the marker a late draft couldn't bring the note back, so the note stays.
    try {
      localStorage.setItem(DISCARDED_PREFIX + slug, note.owner);
    } catch {
      return false;
    }
    await db.notes.delete(slug);
    return true;
  });
}

const clockOf = (note: NoteContent) => note.localRevision?.clock ?? note.updatedAt;

/* Set text aside once, however many times the same conflict is seen. */
async function keepText(noteId: string, text: string, reason: RecoveryRecord["reason"]) {
  if (!text.trim()) return;
  const db = getDB();
  const kept = await db.recoveries.where("noteId").equals(noteId).filter((record) => record.text === text).count();
  if (!kept) await db.recoveries.add({ noteId, text, reason, createdAt: Date.now() });
}

/* Replace the row with cloud text. The clock moves as little as possible, so a draft already being typed still wins and keeps the cloud text aside. */
function withCloudText(note: NoteContent, cloud: CloudVersion): NoteContent {
  return {
    ...note,
    content: cloud.content,
    updatedAt: cloud.updatedAt,
    cloudRevision: cloud.revision,
    pulls: (note.pulls ?? 0) + 1,
    localRevision: { clock: clockOf(note) + 1, actor: "" },
  };
}

/* Record that the cloud accepted a note. Text typed meanwhile still needs sending. */
export async function recordUpload(uploaded: NoteContent, revision: number): Promise<void> {
  const db = getDB();
  await db.transaction("rw", db.notes, db.pendingUploads, async () => {
    const note = await db.notes.get(uploaded.id);
    if (!note) {
      await db.pendingUploads.delete(uploaded.id);
      return;
    }
    await db.notes.update(note.id, {
      cloudStatus: "synced",
      cloudRevision: Math.max(revision, note.cloudRevision ?? 0),
    });
    if (note.content === uploaded.content) await db.pendingUploads.delete(note.id);
    else await db.pendingUploads.put({ noteId: note.id, clock: clockOf(note) });
  });
}

/* Bring cloud text into a note with no unuploaded edits. */
export async function pullCloudText(noteId: string, cloud: CloudVersion): Promise<void> {
  const db = getDB();
  await db.transaction("rw", db.notes, db.pendingUploads, async () => {
    const note = await db.notes.get(noteId);
    if (!note || note.collab || note.cloudStatus === "local") return;
    if ((note.cloudRevision ?? -1) >= cloud.revision || (await db.pendingUploads.get(noteId))) return;
    await db.notes.put(note.content === cloud.content ? { ...note, cloudRevision: cloud.revision } : withCloudText(note, cloud));
  });
}

/*
 * The cloud holds text this device hasn't seen. The person's edits stay and
 * the cloud text is kept aside, then the edits upload from that revision. The
 * exception is first contact, when the two have no shared history: the newer
 * text wins and the other is kept aside.
 */
export async function resolveConflict(noteId: string, cloud: CloudVersion): Promise<void> {
  const db = getDB();
  await db.transaction("rw", db.notes, db.recoveries, db.pendingUploads, async () => {
    const note = await db.notes.get(noteId);
    if (!note || note.collab) return;
    if (note.content === cloud.content) {
      await db.notes.update(noteId, { cloudRevision: cloud.revision });
      await db.pendingUploads.delete(noteId);
      return;
    }
    if (note.cloudRevision === undefined && cloud.updatedAt > note.updatedAt) {
      await keepText(noteId, note.content, "before_cloud_version");
      await db.notes.put({ ...withCloudText(note, cloud), cloudStatus: "synced" });
      await db.pendingUploads.delete(noteId);
      return;
    }
    await keepText(noteId, cloud.content, "cloud_version");
    await db.notes.update(noteId, { cloudRevision: cloud.revision, cloudStatus: "synced" });
    await db.pendingUploads.put({ noteId, clock: clockOf(note) });
  });
}

/* The note was deleted from the cloud elsewhere. It lives on here, as Local only. */
export async function becomeLocalOnly(noteId: string): Promise<boolean> {
  const db = getDB();
  return db.transaction("rw", db.notes, db.pendingUploads, async () => {
    await db.pendingUploads.delete(noteId);
    const note = await db.notes.get(noteId);
    if (!note || note.collab || note.cloudStatus === "local") return false;
    const local: NoteContent = { ...note, cloudStatus: "local" };
    delete local.cloudRevision;
    await db.notes.put(local);
    return true;
  });
}

/*
 * Undo becomeLocalOnly after the cloud copy couldn't be removed, so the note
 * is Synced again. Text typed meanwhile, and any upload that was waiting,
 * still needs sending.
 */
export async function becomeSyncedAgain(before: NoteContent, hadPendingUpload: boolean): Promise<void> {
  const db = getDB();
  await db.transaction("rw", db.notes, db.pendingUploads, async () => {
    const note = await db.notes.get(before.id);
    if (!note || note.collab || note.cloudStatus !== "local") return;
    await db.notes.put({ ...note, cloudStatus: before.cloudStatus, cloudRevision: before.cloudRevision });
    if (hadPendingUpload || note.content !== before.content) {
      await db.pendingUploads.put({ noteId: note.id, clock: clockOf(note) });
    }
  });
}

/*
 * An account claims the notes from before owners existed that it holds a
 * cloud copy of. The rest stay the Local user's, still claimable by whichever
 * account really wrote them.
 */
export async function claimNotes(account: string, cloudIds: string[]): Promise<void> {
  const db = getDB();
  const ids = new Set(cloudIds);
  await db.notes
    .where("[owner+updatedAt]")
    .between([LOCAL_OWNER, Dexie.minKey], [LOCAL_OWNER, Dexie.maxKey])
    .filter((note) => note.unclaimed === true && ids.has(note.id))
    .modify((note) => {
      note.owner = account;
      delete note.unclaimed;
    });
}

/* A confirmed sign-in: show that account, and claim its notes from before owners existed. */
export async function confirmSignIn(account: string, cloud: Pick<NoteCloud, "listNotes">) {
  if (readCurrentOwner() !== account) setCurrentOwner(account);
  try {
    await adoptOwnerlessNotes(getDB());
    await claimNotes(account, (await cloud.listNotes()).map((note) => note.noteId));
  } catch {
    // Claimed on the next confirmed sign-in; the notes are safe meanwhile.
  }
}

const canBringIn = (note: NoteContent) => !note.collab;

export async function countLocalUserNotes(): Promise<number> {
  return (await listOwnerNotes(LOCAL_OWNER)).filter(canBringIn).length;
}

/*
 * Bring the Local user's notes into an account. They stay Local only, so
 * nothing is uploaded, including an old Synced note no signed-in account
 * claimed: its cloud copy, if any, is in someone else's account.
 */
export async function bringLocalNotes(account: string): Promise<number> {
  const db = getDB();
  return db.transaction("rw", db.notes, db.pendingUploads, async () => {
    const notes = (await listOwnerNotes(LOCAL_OWNER)).filter(canBringIn);
    for (const note of notes) {
      const brought: NoteContent = { ...note, owner: account, cloudStatus: "local" };
      delete brought.unclaimed;
      await db.notes.put(brought);
      await db.pendingUploads.delete(note.id);
    }
    return notes.length;
  });
}
