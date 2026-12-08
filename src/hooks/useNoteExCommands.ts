import { useEffect, useRef } from "react";
import { Vim } from "@replit/codemirror-vim";

export interface NoteExCommands {
  /* :changes */
  changes: () => void;
  /* :agents */
  agents: () => void;
  /* :sync */
  sync: () => void;
}

/*
 * The note's actions as Ex commands, beside :w and :prev[iew] (see useVimCommands and useNotePreview). codemirror-vim
 * defines none of these names, and no key is bound: they are reached only through Vim's own command line.
 */
export function useNoteExCommands(enabled: boolean, commands: NoteExCommands) {
  // Vim keeps one global table of commands, so they call whichever note is open now.
  const latest = useRef(commands);
  useEffect(() => {
    latest.current = commands;
  });
  useEffect(() => {
    if (!enabled) return;
    Vim.defineEx("changes", "changes", () => latest.current.changes());
    Vim.defineEx("agents", "agents", () => latest.current.agents());
    Vim.defineEx("sync", "sync", () => latest.current.sync());
  }, [enabled]);
}
