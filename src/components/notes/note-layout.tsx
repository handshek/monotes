"use client";

import type { ReactNode, Ref } from "react";
import NotesMetadataBar from "./notes-metadata-bar";
import { useNoteChrome, type NoteChromeProps } from "./note-chrome";
import NoteHud from "./prototype/note-hud";
import NoteActionIcons from "./prototype/note-action-icons";
import { usePrototypeChrome } from "./prototype/variants";

/*
 * A note with its chrome around it: the note's alerts and editor are the children. What the chrome says and does
 * comes from useNoteChrome; this file decides where it goes.
 */
export default function NoteLayout({
  children,
  commandLine,
  ...props
}: NoteChromeProps & {
  children: ReactNode;
  /* Where the editor puts Vim's command line and search: see commandLineAt in notes-theme. */
  commandLine?: Ref<HTMLDivElement>;
}) {
  const chrome = useNoteChrome(props);
  // PROTOTYPE: ?hud= and ?actions= swap today's bar for a status HUD and separate actions.
  const prototype = usePrototypeChrome();
  return (
    <>
      <div className="min-w-0 flex-1 py-12">
        {!prototype && <NotesMetadataBar chrome={chrome} />}
        {prototype && prototype.actions !== "keys" && <NoteActionIcons variant={prototype.actions} chrome={chrome} />}
        {children}
      </div>
      {/* Before the command line's place, which then opens over them. */}
      {prototype && prototype.hud !== "column" && <NoteHud variant={prototype.hud} chrome={chrome} />}
      {/*
        The bottom of the window, as wide as the note: the column is as tall as the window and this sticks to its
        end. Vim's command line opens here, over the status line whose place it takes while it is open, as in Vim.
      */}
      <div className="sticky bottom-0 z-(--z-raised) mt-auto">
        {/* CodeMirror gives the element it is handed the editor's classes, position included, so the place is this
            wrapper's and the element inside it is CodeMirror's. */}
        <div className="absolute inset-x-0 bottom-0 z-(--z-raised)">
          <div ref={commandLine} data-slot="note-command-line" />
        </div>
        {prototype?.hud === "column" && <NoteHud variant="column" chrome={chrome} />}
      </div>
      {chrome.dialogs}
    </>
  );
}
