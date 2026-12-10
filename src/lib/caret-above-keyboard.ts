import { EditorView, ViewPlugin } from "@codemirror/view";

/*
 * When the on-screen keyboard opens over a note being written, the caret comes back into sight above it and above
 * the phone's bar, kept the editor's scroll margins away from them. The browser brings a focused field into view
 * itself, but only as far as the keyboard's edge, which leaves the caret's line under the bar.
 */
export const caretAboveKeyboard = ViewPlugin.define((view) => {
  const target: EventTarget = window.visualViewport ?? window;
  const height = () => window.visualViewport?.height ?? window.innerHeight;
  let last = height();
  const onResize = () => {
    const now = height();
    const shrank = now < last;
    last = now;
    if (!shrank || !view.hasFocus) return;
    view.dispatch({ effects: EditorView.scrollIntoView(view.state.selection.main.head, { y: "nearest" }) });
  };
  target.addEventListener("resize", onResize);
  return { destroy: () => target.removeEventListener("resize", onResize) };
});
