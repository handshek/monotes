/*
 * What the note's status line reads from the open editor: where the cursor is, how long the note is, how much is selected, and the Vim
 * keys typed so far. One editor is open at a time, so one module store holds it and only the status line re-renders
 * as the cursor moves.
 */
import { useSyncExternalStore } from "react";
import { ViewPlugin, type EditorView, type ViewUpdate } from "@codemirror/view";
import type { EditorState, Text } from "@codemirror/state";
import { getCM } from "@replit/codemirror-vim";

export interface EditorInfo {
  /* Where the cursor is, counted from 1. */
  line: number;
  col: number;
  words: number;
  /* Characters selected, 0 with a bare cursor. */
  selected: number;
  /* Vim keys waiting for the rest of a command, such as "2d". */
  pending: string;
}

let current: EditorInfo | null = null;
/* The reporter whose numbers these are, so one closing after the next has opened doesn't clear them. */
let owner: object | null = null;
const listeners = new Set<() => void>();

function publish(next: EditorInfo | null) {
  current = next;
  listeners.forEach((listener) => listener());
}

/* Runs of characters between whitespace, counted line by line so a long note isn't copied to count it. */
export function countWords(doc: Text | string) {
  const lines = typeof doc === "string" ? doc.split("\n") : doc.iterLines();
  let words = 0;
  for (const line of lines) {
    let inWord = false;
    for (let i = 0; i < line.length; i++) {
      const code = line.charCodeAt(i);
      // Space, tab and the other ASCII whitespace, and the no-break space.
      const space = code === 32 || (code >= 9 && code <= 13) || code === 160;
      if (!space && !inWord) words++;
      inWord = !space;
    }
  }
  return words;
}

function cursor(state: EditorState) {
  const head = state.selection.main.head;
  const line = state.doc.lineAt(head);
  return {
    line: line.number,
    col: head - line.from + 1,
    selected: state.selection.ranges.reduce((total, range) => total + range.to - range.from, 0),
  };
}

/*
 * Reports the editor's length, selection and pending Vim keys to the store. Goes after Vim, whose keys it reads, and
 * is made again whenever Vim is turned on or off.
 */
export function editorInfo() {
  return ViewPlugin.define((view: EditorView) => {
    const cm = getCM(view);
    const pending = () => {
      const keys = cm?.state.vim?.status ?? "";
      if (current && current.pending !== keys) publish({ ...current, pending: keys });
    };
    const done = () => {
      if (current?.pending) publish({ ...current, pending: "" });
    };
    cm?.on("vim-keypress", pending);
    cm?.on("vim-command-done", done);
    const self = {};
    owner = self;
    publish({ ...cursor(view.state), words: countWords(view.state.doc), pending: "" });
    return {
      update(update: ViewUpdate) {
        if (!update.docChanged && !update.selectionSet) return;
        const words = update.docChanged || !current ? countWords(update.state.doc) : current.words;
        publish({ ...cursor(update.state), words, pending: current?.pending ?? "" });
      },
      destroy() {
        cm?.off("vim-keypress", pending);
        cm?.off("vim-command-done", done);
        if (owner !== self) return;
        owner = null;
        publish(null);
      },
    };
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useEditorInfo(): EditorInfo | null {
  return useSyncExternalStore(subscribe, () => current, () => null);
}
