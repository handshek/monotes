import { ChangeSet, Text } from "@codemirror/state";
import { readCurrentOwner } from "@/lib/current-owner";
import { getDB, type CollabClientRecord, type NoteContent, type RecoveryRecord } from "@/lib/local-db";
import type { CloudVersion } from "@/lib/note-cloud";

export async function listClients(noteId: string): Promise<CollabClientRecord[]> {
  return getDB().collabClients.where("noteId").equals(noteId).toArray();
}

let derivedClock = 0;
function nextDerivedClock() {
  derivedClock = Math.max(Date.now(), derivedClock + 1);
  return derivedClock;
}

/*
 * Atomically store a client's confirmed state and queue, and refresh the
 * note row used by the sidebar and search. If anything other than this
 * collaboration layer wrote the row since (for example an older open tab),
 * its text is kept as a recovery copy before the row is replaced.
 */
export async function saveClientState(record: CollabClientRecord, visibleText: string): Promise<void> {
  const db = getDB();
  await db.transaction("rw", db.collabClients, db.notes, db.recoveries, async () => {
    const note = await db.notes.get(record.noteId);
    if (note && !note.collab) {
      // Live editing stopped while this tab was closing. Nothing reads its
      // queue any more, so keep text the ordinary note doesn't hold.
      await keepAfterDisconnect(note, visibleText);
      return;
    }
    await db.collabClients.put(record);
    if (!note || !note.collab || note.collab.epoch !== record.epoch) return;
    const foreignWrite = note.localRevision?.actor !== "collab" || note.localRevision.clock !== note.collab.derivedClock;
    if (foreignWrite && note.content !== visibleText && note.content !== record.text) {
      await db.recoveries.add({ noteId: record.noteId, text: note.content, reason: "older_window", createdAt: Date.now() });
    }
    if (note.content === visibleText && !foreignWrite) return;
    const clock = nextDerivedClock();
    await db.notes.put({
      ...note,
      content: visibleText,
      updatedAt: clock,
      localRevision: { clock, actor: "collab" },
      collab: { ...note.collab, derivedClock: clock },
    });
  });
}

export async function deleteClient(noteId: string, clientId: string) {
  await getDB().collabClients.delete([noteId, clientId]);
}

export async function addRecovery(noteId: string, text: string, reason: RecoveryRecord["reason"]) {
  if (!text.trim()) return;
  await getDB().recoveries.add({ noteId, text, reason, createdAt: Date.now() });
}

export async function deleteRecovery(id: number) {
  await getDB().recoveries.delete(id);
}

/* Text a queued client would show: its confirmed text plus its own updates. */
export function queuedText(record: CollabClientRecord): string | null {
  try {
    let doc = textOf(record.text);
    for (const update of record.unconfirmed) doc = ChangeSet.fromJSON(JSON.parse(update.changes)).apply(doc);
    return doc.toString();
  } catch {
    return null;
  }
}

/*
 * Text this device's tabs hadn't sent to a connected note, as Kept text,
 * leaving out any text already in `known`. Call it inside the caller's
 * transaction, before the note's client rows are deleted.
 */
export async function unsentAsKept(noteId: string, known: Iterable<string>, now: number): Promise<Omit<RecoveryRecord, "id">[]> {
  const texts = new Set(known);
  const kept: Omit<RecoveryRecord, "id">[] = [];
  for (const client of await listClients(noteId)) {
    const text = client.unconfirmed.length > 0 ? queuedText(client) : null;
    if (text === null || texts.has(text) || !text.trim()) continue;
    texts.add(text);
    kept.push({ noteId, text, reason: "unsent", createdAt: now });
  }
  return kept;
}

function textOf(text: string) {
  return Text.of(text.split(/\r\n?|\n/));
}

/*
 * Mark a local note as connected, starting from the server's text. If the
 * device copy differs, it is kept as a recovery copy rather than discarded.
 */
export async function markConnected(noteId: string, epoch: string, serverText: string, updatedAt: number) {
  const db = getDB();
  await db.transaction("rw", db.notes, db.recoveries, async () => {
    const note = await db.notes.get(noteId);
    if (note && note.content !== serverText && note.content.trim() && !note.collab) {
      await db.recoveries.add({ noteId, text: note.content, reason: "before_connect", createdAt: Date.now() });
    }
    const clock = nextDerivedClock();
    const base: NoteContent = note ?? { id: noteId, owner: readCurrentOwner(), content: "", updatedAt, cloudStatus: "synced" };
    await db.notes.put({
      ...base,
      content: serverText,
      updatedAt: Math.max(updatedAt, clock),
      cloudStatus: "synced",
      localRevision: { clock, actor: "collab" },
      collab: { epoch, derivedClock: clock },
    });
  });
}

/* Keep text an ordinary note doesn't hold, once. Call inside a transaction on notes and recoveries. */
async function keepAfterDisconnect(note: NoteContent, text: string) {
  if (text === note.content || !text.trim()) return;
  const db = getDB();
  if (await db.recoveries.where("noteId").equals(note.id).filter((kept) => kept.text === text).count()) return;
  await db.recoveries.add({ noteId: note.id, text, reason: "after_disconnect", createdAt: Date.now() });
}

/* What an open editor shows, and the server text it has confirmed. */
export interface EditorText {
  visible: string;
  confirmed: string;
}

/*
 * Live editing stopped: turn the connected row back into an ordinary Synced
 * note at the server's final text. Typing the open editor made on top of
 * that exact text stays in the editor and uploads as an ordinary edit. Any
 * other unsent text, from this editor or another tab's queue, is kept.
 * Returns false if the row was already converted.
 */
export async function endConnection(
  noteId: string,
  epoch: string,
  server: CloudVersion,
  editor?: EditorText,
): Promise<boolean> {
  const db = getDB();
  return db.transaction("rw", [db.notes, db.collabClients, db.recoveries, db.pendingUploads], async () => {
    const note = await db.notes.get(noteId);
    if (!note?.collab || note.collab.epoch !== epoch) {
      // Another tab converted it first; keep what this editor shows that the note doesn't.
      if (note && !note.collab && editor) await keepAfterDisconnect(note, editor.visible);
      return false;
    }
    const keepTyping = !!editor && editor.confirmed === server.content && editor.visible !== server.content;
    const content = keepTyping ? editor.visible : server.content;
    const kept = new Set([server.content, content]);
    const keep = async (text: string | null) => {
      if (text === null || kept.has(text) || !text.trim()) return;
      kept.add(text);
      await db.recoveries.add({ noteId, text, reason: "after_disconnect", createdAt: Date.now() });
    };
    if (editor) await keep(editor.visible);
    for (const record of await db.collabClients.where("noteId").equals(noteId).toArray()) {
      if (record.unconfirmed.length > 0) await keep(queuedText(record));
    }
    await db.collabClients.where("noteId").equals(noteId).delete();
    const clock = nextDerivedClock();
    const ordinary: NoteContent = {
      ...note,
      content,
      updatedAt: Math.max(server.updatedAt, clock),
      cloudStatus: "synced",
      cloudRevision: server.revision,
      localRevision: { clock, actor: "" },
    };
    delete ordinary.collab;
    await db.notes.put(ordinary);
    if (keepTyping) await db.pendingUploads.put({ noteId, clock });
    else await db.pendingUploads.delete(noteId);
    return true;
  });
}

/* Copy a legacy cloud note onto this device so it can be opened. */
export async function hydrateCloudNote(noteId: string, content: string, updatedAt: number, cloudRevision: number) {
  const db = getDB();
  await db.transaction("rw", db.notes, async () => {
    if (await db.notes.get(noteId)) return;
    await db.notes.add({ id: noteId, owner: readCurrentOwner(), content, updatedAt, cloudRevision, cloudStatus: "synced" });
  });
}

export async function forgetLocalNote(noteId: string) {
  const db = getDB();
  await db.transaction("rw", [db.notes, db.collabClients, db.recoveries, db.pendingUploads], async () => {
    await db.notes.delete(noteId);
    await db.collabClients.where("noteId").equals(noteId).delete();
    await db.recoveries.where("noteId").equals(noteId).delete();
    await db.pendingUploads.delete(noteId);
  });
}
