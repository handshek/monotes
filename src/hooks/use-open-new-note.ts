"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { startNewNote } from "@/lib/local-notes";
import { generateSlug } from "@/lib/ids";

type OpenNewNote = {
  /* The address to start; a fresh one by default. */
  slug?: string;
  /* Take the place of the current page in history, as `/new` does, instead of adding one. */
  replace?: boolean;
  /* Asked once the note is started; false leaves the page where it is, as when the person has moved on. */
  stillWanted?: () => boolean;
};

/*
 * The one way to start a note, behind `/new` and every new-note button. It chooses an address, remembers it as a note
 * nothing has been typed into, and opens it. Nothing is saved, listed or searchable until the first keystroke, and
 * leaving before typing leaves no trace (see startNewNote). Resolves false when this device can't keep the note.
 */
export function useOpenNewNote() {
  const router = useRouter();
  return useCallback(
    async ({ slug = generateSlug(), replace = false, stillWanted = () => true }: OpenNewNote = {}) => {
      const started = await startNewNote(slug);
      if (started && stillWanted()) {
        if (replace) router.replace(`/${slug}`);
        else router.push(`/${slug}`);
      }
      return started;
    },
    [router],
  );
}
