// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { getCM, Vim } from "@replit/codemirror-vim";
import { startInsertWhenEmpty, vimWithMode, type VimMode } from "../../src/lib/vim-mode";

let view: EditorView;

function open(doc: string) {
  const modes: VimMode[] = [];
  view = new EditorView({
    parent: document.body,
    // Leaving Visual mode reports Normal twice; the status bar shows the latest, so repeats are dropped.
    state: EditorState.create({ doc, extensions: vimWithMode((mode) => modes.at(-1) !== mode && modes.push(mode)) }),
  });
  return modes;
}

function press(...keys: string[]) {
  for (const key of keys) Vim.handleKey(getCM(view)!, key, "user");
}

afterEach(() => view.destroy());

describe("vimWithMode", () => {
  it("opens an empty note in Insert mode, so the first keys type text", () => {
    const modes = open("");
    startInsertWhenEmpty(view);
    expect(modes).toEqual(["normal", "insert"]);
    // In Insert mode Vim leaves a letter to the browser to type instead of running it as a command.
    expect(Vim.handleKey(getCM(view)!, "x", "user")).toBeFalsy();
  });

  it("leaves a note with text in Normal mode", () => {
    const modes = open("Kept line.");
    startInsertWhenEmpty(view);
    press("x");
    expect(view.state.doc.toString()).toBe("ept line.");
    expect(modes).toEqual(["normal"]);
  });

  it("reports each mode a person moves through", () => {
    const modes = open("Some text");
    press("v", "<Esc>", "i", "<Esc>", "R", "<Esc>");
    expect(modes).toEqual(["normal", "visual", "normal", "insert", "normal", "replace", "normal"]);
  });
});
