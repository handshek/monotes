import { EditorView } from "@codemirror/view";

/** The id of the hidden line that tells a screen reader how to leave the note. */
export const TAB_FOCUS_HINT_ID = "note-tab-focus-hint";
export const TAB_FOCUS_HINT = "Tab indents. Press Escape, then Tab, to move focus out of the note.";

/**
 * Tab indents inside a note, so the editor follows CodeMirror's accessible pattern: Escape, then Tab within two seconds,
 * moves focus out instead. CodeMirror arms this on Escape itself, but Vim takes the Escape that leaves Insert mode
 * before CodeMirror sees it. An observer runs whatever other handlers do, so one Escape is always enough.
 */
export const escapeThenTabLeaves = [
  EditorView.domEventObservers({
    keydown(event, view) {
      if (event.key === "Escape") view.setTabFocusMode(2000);
    },
  }),
  EditorView.contentAttributes.of({ "aria-describedby": TAB_FOCUS_HINT_ID }),
];
