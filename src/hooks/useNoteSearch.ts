"use client";

import { useEffect, useMemo, useState } from "react";
import type { FunctionReturnType } from "convex/server";
import type { api } from "../../convex/_generated/api";
import { useSearchCloudNotes } from "@/lib/cloud-notes";
import { useNoteList, type NoteListEntry } from "@/hooks/useNoteList";

export type NoteSearchResult = NoteListEntry;

type CloudMatch = FunctionReturnType<typeof api.notes.searchNotes>[number];

const NONE: NoteSearchResult[] = [];

/*
 * The notes a search shows. With no query, the note list as it stands. With
 * one, this device's notes whose text holds it, ignoring case, then the
 * account's matches this device doesn't hold, as the account sends them.
 * Undefined while the notes it starts from are still loading; the account's
 * matches join whenever they arrive.
 */
export function searchNoteList(
  query: string,
  { local, listed, cloud }: { local: NoteListEntry[] | undefined; listed: NoteListEntry[] | undefined; cloud: CloudMatch[] | undefined },
): NoteSearchResult[] | undefined {
  if (!query) return listed;
  if (!local) return undefined;
  const lowercaseQuery = query.toLowerCase();
  const matches = local.filter((note) => note.content.toLowerCase().includes(lowercaseQuery));
  const localIds = new Set(matches.map((note) => note.id));
  const cloudOnly = (cloud ?? [])
    .filter((note) => !localIds.has(note.noteId))
    .map((note) => ({ id: note.noteId, content: note.content, updatedAt: note.updatedAt }));
  return [...matches, ...cloudOnly];
}

export function useNoteSearch(searchQuery: string) {
  const trimmedQuery = searchQuery.trim();
  const [query, setQuery] = useState(trimmedQuery);

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(trimmedQuery), 300);
    return () => window.clearTimeout(timer);
  }, [trimmedQuery]);

  const { local, notes: listed } = useNoteList();
  const cloud = useSearchCloudNotes(query || undefined);
  const found = useMemo(() => searchNoteList(query, { local, listed, cloud }), [query, local, listed, cloud]);

  return { notes: found ?? NONE, query, isLoading: found === undefined };
}
