import { ViewPlugin, type EditorView } from "@codemirror/view";
import { getCM, Vim, vim } from "@replit/codemirror-vim";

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
  return [vim(), reporter];
}

/** An empty note opens in Insert mode, so a person's first keystrokes write text instead of running commands. */
export function startInsertWhenEmpty(view: EditorView) {
  if (view.state.doc.length > 0) return;
  const cm = getCM(view);
  if (cm && !cm.state.vim?.insertMode) Vim.handleKey(cm, "i", "api");
}
