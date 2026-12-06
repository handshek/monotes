import type { ConvexReactClient } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../convex/_generated/api";
import type { NoteContent } from "@/lib/local-db";

export type UploadResult = FunctionReturnType<typeof api.notes.uploadNote>;
export type CloudVersion = Extract<UploadResult, { status: "conflict" }>["cloud"];
export type AccountNotes = FunctionReturnType<typeof api.notes.listUserNotes>;
export type NoteListing = NonNullable<AccountNotes>["notes"][number];

export interface UploadOptions {
  /* The cloud revision this text was edited from; null before first contact. */
  baseRevision: number | null;
  /* The person chose Sync to cloud, which may reuse a deleted note. */
  explicit?: boolean;
}

/* The server operations ordinary notes need. */
export interface NoteCloud {
  upload(note: Pick<NoteContent, "id" | "content" | "updatedAt">, options: UploadOptions): Promise<UploadResult>;
  /* The note's cloud text, or null if there is none or it is connected. */
  fetch(noteId: string): Promise<CloudVersion | null>;
  /*
   * The signed-in account's notes, newest first, each with only the start of
   * its text. Deleted notes are left out; connected notes are listed.
   */
  listNotes(): Promise<NoteListing[]>;
  /*
   * Delete an ordinary note's cloud copy, through the same path as deleting
   * the note. A note connected for agents is left alone.
   */
  remove(noteId: string): Promise<RemoveResult>;
}

export type RemoveResult = "removed" | "connected" | "signed_out";

export function convexNoteCloud(client: Pick<ConvexReactClient, "mutation" | "query">): NoteCloud {
  return {
    upload: (note, { baseRevision, explicit }) =>
      client.mutation(api.notes.uploadNote, {
        noteId: note.id,
        content: note.content,
        updatedAt: note.updatedAt,
        baseRevision,
        explicit,
      }),
    async fetch(noteId) {
      const cloud = await client.query(api.collab.openContent, { noteId });
      if (!cloud || cloud.epoch) return null;
      return { content: cloud.content, updatedAt: cloud.updatedAt, revision: cloud.revision };
    },
    listNotes: async () => (await client.query(api.notes.listUserNotes, {}))?.notes ?? [],
    async remove(noteId) {
      const { status } = await client.mutation(api.collab.deleteCloudNote, { noteId, onlyOrdinary: true });
      return status === "connected" || status === "signed_out" ? status : "removed";
    },
  };
}
