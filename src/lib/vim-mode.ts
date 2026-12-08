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
