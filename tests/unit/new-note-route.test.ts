// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { createElement, StrictMode } from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDB, LOCAL_OWNER } from "../../src/lib/local-db";
import { NoteSession } from "../../src/lib/note-session";

const replace = vi.fn<(href: string) => void>();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace, push: vi.fn() }) }));
vi.mock("next/link", () => ({ default: (props: object) => createElement("a", props) }));

const { default: NewNote } = await import("../../src/app/(notes)/new/page");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLElement;

beforeEach(async () => {
  replace.mockClear();
  localStorage.clear();
  sessionStorage.clear();
  await getDB().delete();
  await getDB().open();
  container = document.createElement("div");
  document.body.append(container);
});

afterEach(() => container.remove());

/* Open /new the way dev does: StrictMode mounts, unmounts and remounts it. Returns where it sent the person. */
async function openNewNoteRoute() {
  const root = createRoot(container);
  await act(async () => {
    root.render(createElement(StrictMode, null, createElement(NewNote)));
    // Anything still in flight from either mount lands before we look.
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
  act(() => root.unmount());
  return replace.mock.calls.map(([href]) => href);
}

describe("the /new route", () => {
  it("saves no note until the person types, even mounted twice", async () => {
    const addresses = new Set(await openNewNoteRoute());

    expect(addresses.size).toBe(1);
    expect([...addresses][0]).toMatch(/^\/[0-9A-Za-z]{10}$/);
    expect(await getDB().notes.count()).toBe(0);
  });

  it("opens an empty note at that address, and the first typing saves exactly one note", async () => {
    const slug = (await openNewNoteRoute())[0].slice(1);

    const session = new NoteSession(slug);
    const close = session.open();
    await vi.waitFor(() => expect(session.getSnapshot().note?.content).toBe(""));
    session.setMarkdown("First words");
    await session.saveNow();
    close();

    expect(await getDB().notes.toArray()).toMatchObject([{ id: slug, owner: LOCAL_OWNER, content: "First words", cloudStatus: "local" }]);
  });

  it("says so, and goes nowhere, when this browser won't keep the new note", async () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("refused", "SecurityError");
    });
    const root = createRoot(container);
    await act(async () => root.render(createElement(StrictMode, null, createElement(NewNote))));
    setItem.mockRestore();

    expect(container.querySelector('[role="alert"]')?.textContent).toBe("Could not create note. Please try again.");
    expect(replace.mock.calls).toEqual([]);
    act(() => root.unmount());
  });
});
