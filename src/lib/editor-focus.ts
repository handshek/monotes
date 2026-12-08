/** A dialog or sheet that closes over a note hands focus back to the note's text, not the button that opened it. */
export function editorFocusTarget(): HTMLElement | true {
  return document.querySelector<HTMLElement>(".cm-editor .cm-content") ?? true;
}

/**
 * The same for a dialog opened from the note's own chrome, which may open over the preview: the note's text when it
 * is showing, and otherwise wherever focus came from.
 */
export function noteFocusTarget(): HTMLElement | true {
  const text = document.querySelector<HTMLElement>(".cm-editor .cm-content");
  return text && text.offsetParent !== null ? text : true;
}
