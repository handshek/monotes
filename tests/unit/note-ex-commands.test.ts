// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { getCM, Vim, vim } from "@replit/codemirror-vim";
import { useNoteExCommands, type NoteExCommands } from "../../src/hooks/useNoteExCommands";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
let view: EditorView | undefined;

function mount(commands: NoteExCommands, enabled = true) {
  const Host = () => {
    useNoteExCommands(enabled, commands);
    return null;
  };
  root ??= createRoot(document.createElement("div"));
  act(() => root!.render(createElement(Host)));
}

function ex(command: string) {
  view ??= new EditorView({ parent: document.body, state: EditorState.create({ doc: "text", extensions: vim() }) });
  Vim.handleEx(getCM(view) as Parameters<typeof Vim.handleEx>[0], command);
}

const spies = () => ({ changes: vi.fn(), agents: vi.fn(), sync: vi.fn() });

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  view?.destroy();
  view = undefined;
});

describe("useNoteExCommands", () => {
  it("runs each action from its Ex command", () => {
    const commands = spies();
    mount(commands);
    ex("changes");
    expect(commands.changes).toHaveBeenCalledTimes(1);
    ex("agents");
    expect(commands.agents).toHaveBeenCalledTimes(1);
    ex("sync");
    expect(commands.sync).toHaveBeenCalledTimes(1);
  });

  it("calls the note that is open now, not the one that registered the commands", () => {
    const before = spies();
    const now = spies();
    mount(before);
    mount(now);
    ex("sync");
    expect(before.sync).not.toHaveBeenCalled();
    expect(now.sync).toHaveBeenCalledTimes(1);
  });

  it("leaves Vim's own commands alone: :s still substitutes and :d still deletes a line", () => {
    const commands = spies();
    mount(commands);
    ex("s/text/words/");
    expect(view!.state.doc.toString()).toBe("words");
    ex("d");
    expect(view!.state.doc.toString()).toBe("");
    expect(commands.sync).not.toHaveBeenCalled();
    expect(commands.changes).not.toHaveBeenCalled();
  });
});
