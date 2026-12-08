/*
 * The actions of the note that is open: Preview, Changes, Agent access and the sync action. Each has three ways in
 * that don't depend on where the chrome puts a button: a Cmd/Ctrl+Alt shortcut, an Ex command and an entry in the
 * Cmd/Ctrl+K palette. One note is open at a time, so one module store holds its actions for the palette to read.
 */
import { useSyncExternalStore } from "react";

export type NoteActionId = "preview" | "changes" | "agents" | "sync";

type ShortcutKey = Pick<KeyboardEvent, "code" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey"> & {
  getModifierState?: (key: string) => boolean;
};

/*
 * Cmd+Option+letter on macOS, Ctrl+Alt+letter elsewhere. Matched by key position, since Option+P types "π"; AltGr,
 * which some layouts use to type characters, is left alone. Each letter was checked against the browsers', the
 * systems', CodeMirror's and codemirror-vim's defaults.
 */
export const NOTE_SHORTCUTS: Record<NoteActionId, { code: string; keys: string; ex: string }> = {
  preview: { code: "KeyP", keys: "mod+alt+p", ex: ":prev" },
  changes: { code: "KeyY", keys: "mod+alt+y", ex: ":changes" },
  agents: { code: "KeyA", keys: "mod+alt+a", ex: ":agents" },
  sync: { code: "KeyS", keys: "mod+alt+s", ex: ":sync" },
};

/* The action a key press asks for, or null. */
export function noteShortcut(event: ShortcutKey): NoteActionId | null {
  if (!(event.metaKey || event.ctrlKey) || !event.altKey || event.shiftKey || event.getModifierState?.("AltGraph")) return null;
  for (const id of Object.keys(NOTE_SHORTCUTS) as NoteActionId[]) {
    if (NOTE_SHORTCUTS[id].code === event.code) return id;
  }
  return null;
}

export interface NoteAction {
  id: NoteActionId;
  /* A verb with its object, as a button or a palette row names it. */
  label: string;
  run: () => void;
  /* A toggle that is on, such as the open preview. */
  pressed?: boolean;
}

let current: readonly NoteAction[] = [];
const NONE: readonly NoteAction[] = [];
const listeners = new Set<() => void>();

/* The open note publishes its actions; it clears them when it closes. */
export function publishNoteActions(actions: readonly NoteAction[]) {
  current = actions;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useNoteActions(): readonly NoteAction[] {
  return useSyncExternalStore(subscribe, () => current, () => NONE);
}
