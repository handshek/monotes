"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchCloudNotes } from "@/lib/cloud-notes";
import { useNoteList, type NoteListEntry } from "@/hooks/useNoteList";
import { useCurrentOwner } from "@/lib/current-owner";

export type NoteSearchResult = NoteListEntry;

export function useNoteSearch(searchQuery: string) {
  const trimmedQuery = searchQuery.trim();
  const [query, setQuery] = useState(trimmedQuery);

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(trimmedQuery), 300);
    return () => window.clearTimeout(timer);
  }, [trimmedQuery]);

  const owner = useCurrentOwner();
  const { local: localNotes, notes: listedNotes, account } = useNoteList();
  // Only the account whose space this is gets asked.
  const asking = !!query && !!owner && account === owner;
  const cloudNotes = useSearchCloudNotes(asking ? query : undefined);

  const notes = useMemo<NoteSearchResult[]>(() => {
    if (!query) return listedNotes ?? [];
    const cloud = account && cloudNotes ? { account, notes: cloudNotes } : undefined;
    return matchingNotes(query, owner ?? "", localNotes ?? [], cloud);
  }, [localNotes, listedNotes, cloudNotes, account, owner, query]);

  return { notes, query, isLoading: (query ? localNotes : listedNotes) === undefined };
}

type CloudMatches = { account: string; notes: { noteId: string; content: string; updatedAt: number }[] };

/*
 * The notes that hold the query, newest first, as the note list orders them.
 * A note on this device is judged by its own text, which is never older than
 * its cloud copy. The account's matches join only in that account's own space
 * (docs/adr/0001).
 */
export function matchingNotes(
  query: string,
  owner: string,
  local: NoteListEntry[],
  cloud: CloudMatches | undefined,
): NoteSearchResult[] {
  const needle = query.toLowerCase();
  const matches = local.filter((note) => note.content.toLowerCase().includes(needle));
  if (!cloud || cloud.account !== owner) return matches;
  const here = new Set(local.map((note) => note.id));
  const elsewhere = cloud.notes
    .filter((note) => !here.has(note.noteId))
    .map((note) => ({ id: note.noteId, content: note.content, updatedAt: note.updatedAt }));
  return [...matches, ...elsewhere].sort((a, b) => b.updatedAt - a.updatedAt);
}
