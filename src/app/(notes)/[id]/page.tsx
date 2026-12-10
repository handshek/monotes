"use client";

import Navbar from "@/app/(notes)/navbar";
import NoteView from "@/components/notes/note-view";
import { notFound, usePathname } from "next/navigation";
import { isValidSlug } from "@/lib/ids";
import { useEditorSettings } from "@/contexts/editor-settings-context";
import { noteColumnStyle } from "@/lib/note-measure";

export default function Note() {
  // The id comes from the address, not the route params: offline, the service worker serves one
  // cached note page for every note address, and that page's params name the note it was cached as.
  const id = usePathname()?.slice(1);
  const { settings } = useEditorSettings();

  if (id && !isValidSlug(id)) notFound();

  return (
    // A column as tall as the window, so a short note's column still reaches the bottom, where Vim's command line
    // and the note's status sit; they close the page themselves, so it has no padding under them. On a phone the
    // note's own bar takes the top bar's place (see note-thumb-bar).
    <div data-slot="note-page" className="flex min-h-dvh flex-col bg-page px-2 pt-2 text-text-1">
      <Navbar />
      <main className="flex flex-1">
        {/* The note's width: the setting's measure, in characters of the editor's font. */}
        <section
          className="mx-auto flex min-w-0 flex-1 flex-col"
          style={noteColumnStyle(settings.measure, settings.fontSize, settings.lineNumbers)}
        >
          {id && <NoteView key={id} noteId={id} />}
        </section>
      </main>
    </div>
  );
}
