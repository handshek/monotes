import { createTheme } from "@uiw/codemirror-themes";
import type { Extension } from "@codemirror/state";
import { EditorView, ViewPlugin, panels } from "@codemirror/view";
import { syntaxHighlighting, HighlightStyle } from "@codemirror/language";
import { tags as t } from "@lezer/highlight";

export const cmAppearanceTheme = EditorView.theme(
  {
    "&": { backgroundColor: "transparent" },
    // Notes are edited as Markdown source, so the editor sets them in Sodium's mono.
    "&.cm-editor": {
      color: "inherit",
      fontFamily: "var(--font-mono)",
      outline: "none",
      border: "none",
      backgroundColor: "transparent",
    },
    ".cm-content": { color: "inherit", fontFamily: "inherit" },
    ".cm-scroller": { fontFamily: "inherit", lineHeight: "1.6" },
    // The caret shows where typing goes, so the text area takes no focus ring; Sodium's would show
    // as a bright bar beside the line numbers, the only edge the scroller doesn't clip.
    ".cm-content:focus-visible": { outline: "none" },
    // Vim's block cursor covers a character cell and is placed on the placeholder's first child,
    // so while it shows, a one-character spacer takes the cell and the words stay readable.
    ".cm-placeholder-gap": { display: "none" },
    ".cm-placeholder": { color: "var(--text-3)" },
    ".cm-placeholder-hint": { display: "block", marginTop: "var(--space-2)" },
    "&:has(.cm-fat-cursor) .cm-placeholder-gap": { display: "inline" },
    // Line numbers sit behind a rule; the current line's number reads in ink, not a wash.
    ".cm-gutters": {
      backgroundColor: "transparent",
      borderRight: "1px solid var(--line)",
      color: "var(--text-3)",
    },
    ".cm-activeLineGutter": { backgroundColor: "transparent", color: "var(--text-1)" },
    // Vim's command line and messages: a ruled panel under Sodium's overlays. It opens in the editor, or in the
    // place the note's layout gives it (see commandLineAt), which takes the editor's theme classes but not its name.
    "&.cm-editor .cm-panels.cm-panels-bottom, &.cm-editor .cm-panels.cm-panels-top, & > .cm-panels.cm-panels-bottom": {
      backgroundColor: "var(--panel)",
      color: "var(--text-1)",
      borderColor: "var(--line)",
      zIndex: "var(--z-raised)",
    },
    ".cm-vim-panel": { fontFamily: "var(--font-mono)", minHeight: "var(--row-sm)", alignItems: "center" },
    // codemirror-vim sets the prompt to the browser's `monospace` inline, and a field doesn't inherit its font,
    // so what is typed after `:` or `/` would be set in another face than the note.
    ".cm-vim-panel span, .cm-vim-panel input": {
      fontFamily: "var(--font-mono) !important",
      fontSize: "inherit",
      lineHeight: "inherit",
      color: "inherit",
    },
    // codemirror-vim sets its messages to red inline.
    ".cm-vim-message": { color: "var(--fail-text) !important" },
    ".cm-content::after": {
      content: '""',
      display: "block",
      height: "25vh",
    },
  },
  { dark: false }
);

export const cmColorTheme = createTheme({
  theme: "light",
  settings: {
    background: "transparent",
    foreground: "var(--text-1)",
    caret: "var(--caret)",
    selection: "var(--selected)",
    selectionMatch: "color-mix(in oklab, var(--selected) 60%, transparent)",
    gutterBackground: "transparent",
    gutterForeground: "var(--text-3)",
    lineHighlight: "var(--hover)",
  },
  styles: [
    { tag: t.heading, textWrap: "balance" },
    { tag: t.strong, fontWeight: "700" },
    { tag: t.emphasis, fontStyle: "italic" },
    { tag: t.link, textDecoration: "underline", color: "var(--accent-text)" },
    { tag: t.quote, color: "var(--text-2)" },
    { tag: t.monospace, fontFamily: "var(--font-mono)" },
  ],
});

export const cmHighlightStyles = HighlightStyle.define([
  {
    tag: t.heading1,
    fontSize: "clamp(1.125rem, calc(0.9rem + 2.2cqi), 2.25rem)",
    lineHeight: "1.2",
  },
  {
    tag: t.heading2,
    fontSize: "clamp(1rem, calc(0.9rem + 1.6cqi), 1.5rem)",
    lineHeight: "1.3",
  },
  {
    tag: t.heading3,
    fontSize: "clamp(0.9375rem, calc(0.875rem + 1.0cqi), 1.25rem)",
    lineHeight: "1.4",
  },
  {
    tag: t.monospace,
    fontFamily: "var(--font-mono)",
    backgroundColor: "var(--well)",
    padding: "0 0.25rem",
  },
]);

/*
 * Puts Vim's command line, its messages and search at the bottom of the window instead of the end of the note's
 * text: `place` is the element the note's layout keeps there, as wide as the note.
 */
export function commandLineAt(place: HTMLElement | null | undefined): Extension {
  return [place ? panels({ bottomContainer: place }) : [], nameCommandLine(place)];
}

export const COMMAND_LINE_LABEL = "Vim command line";

/*
 * codemirror-vim builds the command line's field without a name, so a screen reader announces only "edit text".
 * The field is made each time the line opens; this names it as it appears, wherever the panel is.
 */
function nameCommandLine(place: HTMLElement | null | undefined): Extension {
  return ViewPlugin.define((view) => {
    const root = place ?? view.dom;
    const name = () => {
      for (const field of root.querySelectorAll(".cm-vim-panel input:not([aria-label])")) {
        field.setAttribute("aria-label", COMMAND_LINE_LABEL);
      }
    };
    const observer = new MutationObserver(name);
    observer.observe(root, { childList: true, subtree: true });
    name();
    return { destroy: () => observer.disconnect() };
  });
}

export function editorThemeExtensions() {
  return [
    cmAppearanceTheme,
    cmColorTheme,
    EditorView.lineWrapping,
    syntaxHighlighting(cmHighlightStyles),
  ];
}

const VIM_HINT = [
  "Vim is on. Esc switches to Normal mode, i goes back to typing and :w saves.",
  "Turn Vim off in Settings, under Editor.",
];

/**
 * An empty note's placeholder, with the spacer Vim's block cursor sits on (see .cm-placeholder-gap). With Vim on it
 * also teaches the few keys a newcomer needs, until the first character is typed.
 */
export function notePlaceholder(vimMode: boolean): HTMLElement {
  const element = document.createElement("span");
  const gap = document.createElement("span");
  gap.className = "cm-placeholder-gap";
  gap.textContent = "\u00a0";
  element.append(gap, "Start typing");
  if (!vimMode) return element;
  for (const line of VIM_HINT) {
    const hint = document.createElement("span");
    hint.className = "cm-placeholder-hint";
    hint.textContent = line;
    element.append(hint);
  }
  return element;
}
