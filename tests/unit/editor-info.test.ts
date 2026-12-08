// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { EditorSelection, EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { getCM, vim } from "@replit/codemirror-vim";
import { countWords, editorInfo, useEditorInfo } from "../../src/lib/editor-info";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { act } from "react";
import { createRoot } from "react-dom/client";

let views: EditorView[] = [];

function open(doc: string, withVim = true) {
  const view = new EditorView({
    parent: document.body,
    state: EditorState.create({ doc, extensions: [...(withVim ? [vim()] : []), editorInfo()] }),
  });
  views.push(view);
  return view;
}

/* What the status line would read now. */
function read() {
  let info: ReturnType<typeof useEditorInfo> = null;
  const Probe = () => {
    info = useEditorInfo();
    return null;
  };
  const host = document.createElement("div");
  const root = createRoot(host);
  act(() => root.render(createElement(Probe)));
  act(() => root.unmount());
  return info as ReturnType<typeof useEditorInfo>;
}

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  views.forEach((view) => view.destroy());
  views = [];
});

describe("countWords", () => {
  it("counts runs between whitespace, across lines", () => {
    expect(countWords("")).toBe(0);
    expect(countWords("  \n\t\n")).toBe(0);
    expect(countWords("one")).toBe(1);
    expect(countWords("# Launch plan\n\n- [x] Write spec\n  two three")).toBe(9);
    expect(countWords(EditorState.create({ doc: "a b\nc" }).doc)).toBe(3);
  });
});

describe("editorInfo", () => {
  it("is empty with no editor open, on the server too", () => {
    expect(read()).toBeNull();
    const Probe = () => createElement("i", null, String(useEditorInfo()));
    expect(renderToString(createElement(Probe))).toContain("null");
  });

  it("reports the word count as the text changes, and what is selected", () => {
    const view = open("one two", false);
    expect(read()).toEqual({ line: 1, col: 1, words: 2, selected: 0, pending: "" });
    view.dispatch({ changes: { from: 7, insert: " three" } });
    expect(read()?.words).toBe(3);
    view.dispatch({ selection: EditorSelection.range(0, 3) });
    expect(read()?.selected).toBe(3);
    view.dispatch({ changes: { from: 13, insert: "\nfour" }, selection: EditorSelection.cursor(16) });
    expect(read()).toMatchObject({ line: 2, col: 3, words: 4, selected: 0 });
  });

  it("shows the Vim keys waiting for the rest of a command, and clears them when it runs", () => {
    const view = open("one two three");
    // Vim tracks pending keys from real key events, so the keys go through its plugin as the browser sends them.
    const plugin = getCM(view)!.state.vimPlugin as { handleKey(event: KeyboardEvent, view: EditorView): boolean };
    const press = (key: string) => plugin.handleKey(new KeyboardEvent("keydown", { key }), view);
    press("2");
    press("d");
    expect(read()?.pending).toBe("2d");
    press("w");
    expect(read()).toMatchObject({ words: 1, pending: "" });
  });

  it("keeps the open note's numbers when the note before it closes afterwards", () => {
    const first = open("one", false);
    open("one two", false);
    first.destroy();
    expect(read()?.words).toBe(2);
  });
});
