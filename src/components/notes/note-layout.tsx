"use client";

import type { ReactNode, Ref } from "react";
import { useNoteChrome, type NoteChromeProps } from "./note-chrome";
import NoteHud from "./note-hud";
import NoteActionIcons from "./note-action-icons";
import NoteThumbBar from "./note-thumb-bar";

/*
 * A note with its chrome around it: the note's alerts and editor are the children. What the chrome says and does
 * comes from useNoteChrome; this file decides where it goes: the actions above the note, its status below it. On a
 * phone both give way to one bar at the bottom, with the status and the actions together (see note-thumb-bar).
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
  return (
    <>
      <div data-slot="note-body" className="min-w-0 flex-1 py-12">
        <NoteActionIcons chrome={chrome} />
        {children}
      </div>
      {/*
        The bottom of the window, as wide as the note: the column is as tall as the window and this sticks to its
        end. Vim's command line opens here, over the status line whose place it takes while it is open, as in Vim.
      */}
      <div data-slot="note-foot" className="sticky bottom-0 z-(--z-raised) mt-auto">
        {/* CodeMirror gives the element it is handed the editor's classes, position included, so the place is this
            wrapper's and the element inside it is CodeMirror's. */}
        <div className="absolute inset-x-0 bottom-0 z-(--z-raised)">
          <div ref={commandLine} data-slot="note-command-line" />
        </div>
        <NoteHud chrome={chrome} />
        <NoteThumbBar chrome={chrome} />
      </div>
      {chrome.dialogs}
    </>
  );
}
