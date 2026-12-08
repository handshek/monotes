import { Prec } from "@codemirror/state";
import { ViewPlugin, type EditorView } from "@codemirror/view";
import { getCM, Vim, vim } from "@replit/codemirror-vim";

type Motion = Parameters<typeof Vim.defineMotion>[1];
type Cm = Parameters<Motion>[0];

/*
 * A note scrolls the page, not the editor, so the editor is as tall as its text. codemirror-vim measures Ctrl-d,
 * Ctrl-u, Ctrl-f and Ctrl-b against the editor's height, which made each jump half the note or all of it. These
 * measure the window instead, and scroll the page by as much as the cursor moved, as Vim does.
 */
function moveByWindow(share: (lines: number) => number): Motion {
  return (cm, head, motionArgs, vim) => {
    const lineHeight = cm.defaultTextHeight();
    const height = Math.min(cm.getScrollInfo().clientHeight, window.innerHeight);
    const lines = motionArgs.repeat || Math.max(1, Math.round(share(height / lineHeight)));
    const from = cm.charCoords(head, "div");
    vim.lastHSPos = from.left;
    const to = cm.findPosV(head, motionArgs.forward ? lines : -lines, "line", vim.lastHSPos);
    scrollPageWith(cm, cm.charCoords(to, "div").top - from.top);
    return to;
  };
}

function scrollPageWith(cm: Cm, delta: number) {
  // Only when the page is what scrolls; an editor with its own scrollbar follows its cursor by itself.
  const editor = cm.getScrollInfo();
  if (editor.height <= editor.clientHeight + 1) window.scrollBy({ top: delta, behavior: "instant" });
}

Vim.defineMotion("moveByScroll", moveByWindow((lines) => lines / 2));
// A page, less two lines carried over for context.
Vim.defineMotion("moveByPage", moveByWindow((lines) => lines - 2));

/* The editors keep the cursor this far from the window's edges (their scrollMargins), as Vim's scrolloff does. */
const SCROLL_OFF = 200;

/*
 * Ctrl-e and Ctrl-y scroll the text a line without moving the cursor, until the cursor would leave the window; then
 * it moves with the text. codemirror-vim scrolls the editor, which here has nothing to scroll: the page does.
 */
Vim.defineAction("scroll", (cm, actionArgs, vim) => {
  if (vim.visualMode) return;
  const lineHeight = cm.defaultTextHeight();
  const delta = (actionArgs.repeat || 1) * lineHeight * (actionArgs.forward ? 1 : -1);
  const editor = cm.getScrollInfo();
  if (editor.height > editor.clientHeight + 1) {
    cm.scrollTo(null, editor.top + delta);
    return;
  }
  window.scrollBy({ top: delta, behavior: "instant" });
  const at = cm.cm6.coordsAtPos(cm.cm6.state.selection.main.head);
  if (!at) return;
  // A line inside the editors' own margin, so moving the cursor doesn't make the editor scroll the page again.
  const margin = Math.min(SCROLL_OFF, window.innerHeight / 4) + lineHeight;
  const over = at.top < margin ? at.top - margin : Math.max(0, at.bottom - (window.innerHeight - margin));
  if (over === 0) return;
  const lines = Math.ceil(Math.abs(over) / lineHeight);
  cm.setCursor(cm.findPosV(cm.getCursor(), over < 0 ? lines : -lines, "line"));
});

const VIM_MODES = ["normal", "insert", "visual", "replace"] as const;
export type VimMode = (typeof VIM_MODES)[number];

const MODES: ReadonlySet<string> = new Set(VIM_MODES);

/** Vim keybindings, reporting every mode change, starting with the mode the editor opens in. */
export function vimWithMode(onMode: (mode: VimMode) => void) {
  const reporter = ViewPlugin.define((view) => {
    const cm = getCM(view);
    const handle = ({ mode }: { mode: string }) => {
      if (MODES.has(mode)) onMode(mode as VimMode);
    };
    cm?.on("vim-mode-change", handle);
    onMode(cm?.state.vim?.insertMode ? "insert" : "normal");
    return { destroy: () => cm?.off("vim-mode-change", handle) };
  });
  // Ahead of every keymap: on macOS CodeMirror binds Ctrl-d, Ctrl-f, Ctrl-b and other Emacs keys, and whichever
  // comes first takes the key. Keys Vim doesn't use still reach the keymaps after it.
  return [Prec.highest(vim()), reporter];
}

/** An empty note opens in Insert mode, so a person's first keystrokes write text instead of running commands. */
export function startInsertWhenEmpty(view: EditorView) {
  if (view.state.doc.length > 0) return;
  const cm = getCM(view);
  if (cm && !cm.state.vim?.insertMode) Vim.handleKey(cm, "i", "api");
}
