import { useCallback, useEffect, useRef, useState } from "react";
import { Vim } from "@replit/codemirror-vim";

type ShortcutKey = Pick<KeyboardEvent, "code" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey"> & {
  getModifierState?: (key: string) => boolean;
};

/*
 * Cmd+Option+P on macOS, Ctrl+Alt+P elsewhere. Cmd/Ctrl+Shift+P opens a private window in Firefox and Edge.
 * Matched by key position, since Option+P types "π"; AltGr, which some layouts use to type characters, is left alone.
 */
export function isPreviewShortcut(event: ShortcutKey) {
  return (
    event.code === "KeyP" &&
    (event.metaKey || event.ctrlKey) &&
    event.altKey &&
    !event.shiftKey &&
    !event.getModifierState?.("AltGraph")
  );
}

const OPEN_DIALOG = ':is([role="dialog"], [role="alertdialog"]):is([data-state="open"], [data-open]):not([data-sidebar="sidebar"])';

interface NotePreviewOptions {
  noteId: string;
  /* Focuses the editor once it is shown again. */
  focusEditor: () => void;
  /* Cmd/Ctrl+S while the preview hides the editor, whose own keymap can't hear it. */
  save: () => void;
}

/*
 * Whether the note shows its read-only preview. The shortcut, Vim's :preview and Esc (to leave) work from anywhere on
 * the page. The preview belongs to one note, so opening another note shows its editor.
 */
export function useNotePreview({ noteId, focusEditor, save }: NotePreviewOptions) {
  const [openFor, setOpenFor] = useState<string | null>(null);
  const open = openFor === noteId;
  const latest = useRef({ open, noteId, focusEditor, save });
  useEffect(() => {
    latest.current = { open, noteId, focusEditor, save };
  });

  const toggle = useCallback(() => {
    setOpenFor((current) => (current === latest.current.noteId ? null : latest.current.noteId));
  }, []);

  // Leaving the preview hands focus back to the editor; the first render after opening has nothing to hand back.
  const wasOpen = useRef(open);
  useEffect(() => {
    if (wasOpen.current && !open) focusEditor();
    wasOpen.current = open;
  }, [open, focusEditor]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.isComposing || event.defaultPrevented || document.querySelector(OPEN_DIALOG)) return;
      if (isPreviewShortcut(event)) {
        event.preventDefault();
        toggle();
      } else if (!latest.current.open) {
        return;
      } else if (event.key === "Escape") {
        toggle();
      } else if (event.key.toLowerCase() === "s" && (event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey) {
        event.preventDefault();
        latest.current.save();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle]);

  useEffect(() => {
    Vim.defineEx("preview", "prev", () => toggle());
  }, [toggle]);

  return { open, toggle };
}
