"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchCloudNotes } from "@/lib/cloud-notes";
import { useNoteList, type NoteListEntry } from "@/hooks/useNoteList";

export type NoteSearchResult = NoteListEntry;

export function useNoteSearch(searchQuery: string) {
  const trimmedQuery = searchQuery.trim();
  const [query, setQuery] = useState(trimmedQuery);

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(trimmedQuery), 300);
    return () => window.clearTimeout(timer);
  }, [trimmedQuery]);

  const { local: localNotes, notes: listedNotes } = useNoteList();
  const cloudNotes = useSearchCloudNotes(query || undefined);

  const notes = useMemo<NoteSearchResult[]>(() => {
    if (!query) return listedNotes ?? [];

    const lowercaseQuery = query.toLowerCase();
    const matches = (localNotes ?? []).filter((note) =>
      note.content.toLowerCase().includes(lowercaseQuery),
    );
    const localIds = new Set(matches.map((note) => note.id));
    const cloudOnly = (cloudNotes ?? [])
      .filter((note) => !localIds.has(note.noteId))
      .map((note) => ({
        id: note.noteId,
        content: note.content,
        updatedAt: note.updatedAt,
      }));

    return [...matches, ...cloudOnly];
  }, [localNotes, listedNotes, cloudNotes, query]);

  return { notes, query, isLoading: (query ? localNotes : listedNotes) === undefined };
}
