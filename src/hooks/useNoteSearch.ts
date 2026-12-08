"use client";

import { useEffect, useMemo, useState } from "react";
import type { FunctionReturnType } from "convex/server";
import type { api } from "../../convex/_generated/api";
import { useSearchCloudNotes } from "@/lib/cloud-notes";
import { useNoteList, type NoteListEntry } from "@/hooks/useNoteList";
import { useCurrentOwner } from "@/lib/current-owner";

export type NoteSearchResult = NoteListEntry;

type CloudMatch = Pick<FunctionReturnType<typeof api.notes.searchNotes>[number], "noteId" | "content" | "updatedAt">;

// The account's matches, and the account that sent them.
type CloudMatches = { account: string; notes: CloudMatch[] };

const NONE: NoteSearchResult[] = [];

/*
 * The notes a search shows. With no query, the note list as it stands. With
 * one, the notes whose text holds it, ignoring case, newest first, as the note
 * list orders them. A note on this device is judged by its own text, which is
 * never older than its cloud copy. The account's matches this device doesn't
 * hold join only in that account's own space (docs/adr/0001), whenever they
 * arrive. Undefined while the notes it starts from are still loading.
 */
export function searchNoteList(
  query: string,
  {
    owner,
    local,
    listed,
    cloud,
  }: {
    owner: string | null | undefined;
    local: NoteListEntry[] | undefined;
    listed: NoteListEntry[] | undefined;
    cloud: CloudMatches | undefined;
  },
): NoteSearchResult[] | undefined {
  if (!query) return listed;
  if (!local) return undefined;
  const lowercaseQuery = query.toLowerCase();
  const matches = local.filter((note) => note.content.toLowerCase().includes(lowercaseQuery));
  if (!cloud || !owner || cloud.account !== owner) return matches;
  const here = new Set(local.map((note) => note.id));
  const elsewhere = cloud.notes
    .filter((note) => !here.has(note.noteId))
    .map((note) => ({ id: note.noteId, content: note.content, updatedAt: note.updatedAt }));
  return [...matches, ...elsewhere].sort((a, b) => b.updatedAt - a.updatedAt);
}

export function useNoteSearch(searchQuery: string) {
  const trimmedQuery = searchQuery.trim();
  const [query, setQuery] = useState(trimmedQuery);

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(trimmedQuery), 300);
    return () => window.clearTimeout(timer);
  }, [trimmedQuery]);

  const owner = useCurrentOwner();
  const { local, notes: listed, account } = useNoteList();
  // Only the account whose space this is gets asked.
  const asking = !!query && !!owner && account === owner;
  const cloudNotes = useSearchCloudNotes(asking ? query : undefined);
  const found = useMemo(() => {
    const cloud = account && cloudNotes ? { account, notes: cloudNotes } : undefined;
    return searchNoteList(query, { owner, local, listed, cloud });
  }, [query, owner, local, listed, account, cloudNotes]);

  return { notes: found ?? NONE, query, isLoading: found === undefined };
}
