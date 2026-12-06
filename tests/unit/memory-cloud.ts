import { MAX_NOTE_CHARS, isNoteId } from "../../convex/lib/collabCore";
import type { CloudVersion, NoteCloud, NoteListing, RemoveResult, UploadOptions, UploadResult } from "../../src/lib/note-cloud";
import { listingOf } from "../../convex/lib/noteListing";

interface CloudRow {
  content: string;
  updatedAt: number;
  revision: number;
  deleted?: boolean;
  connected?: boolean;
}

/* In-memory authority for ordinary notes. The contract suite keeps it honest. */
export class MemoryCloud implements NoteCloud {
  rows = new Map<string, CloudRow>();
  uploads: string[] = [];
  failNext = 0;
  signedOut = false;
  /* Refuses any upload that would store more, like an account at its quota. */
  storageFull = false;
  /* Holds uploads open until released, like a request still in flight. */
  gate: Promise<void> | null = null;

  async upload(
    note: { id: string; content: string; updatedAt: number },
    { baseRevision, explicit }: UploadOptions,
  ): Promise<UploadResult> {
    await this.gate;
    if (this.failNext > 0) {
      this.failNext--;
      throw new Error("network");
    }
    if (this.signedOut) return { status: "signed_out" };
    if (!isNoteId(note.id)) return { status: "invalid" };
    if (note.content.length > MAX_NOTE_CHARS) return { status: "too_large" };
    const row = this.rows.get(note.id);
    if (!row) return this.storageFull ? { status: "storage_full" } : this.write(note, 1);
    if (row.connected) return { status: "connected" };
    if (row.deleted && !explicit) return { status: "deleted" };
    if (!row.deleted) {
      if (row.content === note.content) return { status: "ok", revision: row.revision };
      if (baseRevision !== row.revision) {
        return { status: "conflict", cloud: { content: row.content, updatedAt: row.updatedAt, revision: row.revision } };
      }
    }
    if (this.storageFull && note.content.length > row.content.length) return { status: "storage_full" };
    return this.write(note, row.revision + 1);
  }

  async fetch(noteId: string): Promise<CloudVersion | null> {
    const row = this.rows.get(noteId);
    if (!row || row.deleted || row.connected) return null;
    return { content: row.content, updatedAt: row.updatedAt, revision: row.revision };
  }

  async listNotes(): Promise<NoteListing[]> {
    if (this.signedOut) return [];
    return [...this.rows]
      .filter(([, row]) => !row.deleted)
      .sort(([, a], [, b]) => b.updatedAt - a.updatedAt)
      .map(([noteId, row]) => ({ noteId, ...listingOf(row.content), updatedAt: row.updatedAt }));
  }

  async remove(noteId: string): Promise<RemoveResult> {
    await this.gate;
    if (this.failNext > 0) {
      this.failNext--;
      throw new Error("network");
    }
    if (this.signedOut) return "signed_out";
    const row = this.rows.get(noteId);
    if (row?.connected && !row.deleted) return "connected";
    if (row) row.deleted = true;
    return "removed";
  }

  private write(note: { id: string; content: string; updatedAt: number }, revision: number): UploadResult {
    this.uploads.push(note.content);
    this.rows.set(note.id, { content: note.content, updatedAt: note.updatedAt, revision });
    return { status: "ok", revision };
  }
}
