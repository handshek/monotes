/** A dialog or sheet that closes over a note hands focus back to the note's text, not the button that opened it. */
export function editorFocusTarget(): HTMLElement | true {
  return document.querySelector<HTMLElement>(".cm-editor .cm-content") ?? true;
}
