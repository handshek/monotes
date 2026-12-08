"use client";

import { useMemo } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { useConvexAuth, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { LOCAL_OWNER, type NoteContent } from "@/lib/local-db";
import { listOwnerNotes } from "@/lib/local-notes";
import { useCurrentOwner } from "@/lib/current-owner";
import type { AccountNotes } from "@/lib/note-cloud";

/*
 * A row in a note list. A note that is only in the account carries the start
 * of its text as `content`, and its word count; opening it copies the whole
 * note onto this device.
 */
export type NoteListEntry = Pick<NoteContent, "id" | "content" | "updatedAt"> & { words?: number };

/*
 * This device's notes, then the account's notes it doesn't hold yet, newest
 * first. Account notes join only when they belong to the owner this device is
 * showing, so one owner's space never lists another's.
 */
export function withAccountNotes(owner: string, local: NoteListEntry[], account: AccountNotes | undefined): NoteListEntry[] {
  if (!account || account.account !== owner) return local;
  const here = new Set(local.map((note) => note.id));
  const elsewhere = account.notes
    .filter((note) => !here.has(note.noteId))
    .map((note) => ({ id: note.noteId, content: note.head, updatedAt: note.updatedAt, words: note.words }));
  if (!elsewhere.length) return local;
  return [...local, ...elsewhere].sort((a, b) => b.updatedAt - a.updatedAt);
}

/*
 * Whether the list should wait for the account's notes before it shows
 * anything. A device with no notes of its own waits, while online, rather than
 * reading as empty; one with notes shows them at once.
 */
export function awaitsAccountList(
  local: NoteListEntry[] | undefined,
  account: AccountNotes | undefined,
  { asking, online }: { asking: boolean; online: boolean },
) {
  return asking && online && account === undefined && local?.length === 0;
}

export function useNoteList() {
  const owner = useCurrentOwner();
  const local = useLiveQuery(async () => (owner ? listOwnerNotes(owner) : undefined), [owner]);
  const { isAuthenticated } = useConvexAuth();
  const asking = isAuthenticated && !!owner && owner !== LOCAL_OWNER;
  const account = useQuery(api.notes.listUserNotes, asking ? {} : "skip");
  const waiting = awaitsAccountList(local, account, { asking, online: local !== undefined && navigator.onLine });
  const notes = useMemo(
    () => (owner && local && !waiting ? withAccountNotes(owner, local, account) : undefined),
    [owner, local, account, waiting],
  );
  // The account whose notes the list holds, once it has answered.
  return { local, notes, account: account?.account };
}
