// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QUIET_PAUSE_MS, QuietChromeProvider, useQuietChrome } from "../../src/contexts/quiet-chrome-context";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let chrome: ReturnType<typeof useQuietChrome>;
let renders = 0;

function Probe() {
  const value = useQuietChrome();
  // After every render, so the test reads what the screen shows and counts how often it changed.
  useEffect(() => {
    chrome = value;
    renders++;
  });
  return null;
}

const type = () => act(() => chrome.typed());
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

beforeEach(() => {
  vi.useFakeTimers();
  renders = 0;
  root = createRoot(document.createElement("div"));
  act(() => root.render(createElement(QuietChromeProvider, null, createElement(Probe))));
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
});

describe("QuietChromeProvider", () => {
  it("goes quiet on typing and returns after the pause", () => {
    expect(chrome.quiet).toBe(false);
    type();
    expect(chrome.quiet).toBe(true);
    wait(QUIET_PAUSE_MS - 1);
    expect(chrome.quiet).toBe(true);
    wait(1);
    expect(chrome.quiet).toBe(false);
  });

  it("changes once for a run of keystrokes: each one restarts the pause", () => {
    type();
    const afterFirst = renders;
    for (let i = 0; i < 5; i++) {
      wait(QUIET_PAUSE_MS - 100);
      type();
    }
    expect(chrome.quiet).toBe(true);
    expect(renders).toBe(afterFirst);
    wait(QUIET_PAUSE_MS);
    expect(chrome.quiet).toBe(false);
  });

  it("returns at once on Escape, Tab, the pointer and a touch, but not on other keys", () => {
    const events = [
      new KeyboardEvent("keydown", { key: "Escape" }),
      new KeyboardEvent("keydown", { key: "Tab" }),
      new MouseEvent("mousemove", { screenX: 10, screenY: 10 }),
      new Event("touchstart"),
    ];
    for (const event of events) {
      type();
      act(() => void document.dispatchEvent(new KeyboardEvent("keydown", { key: "a" })));
      expect(chrome.quiet).toBe(true);
      act(() => void document.dispatchEvent(event));
      expect(chrome.quiet).toBe(false);
    }
  });

  it("ignores a pointer that hasn't gone anywhere, as when the page shifts under it", () => {
    act(() => void document.dispatchEvent(new MouseEvent("mousemove", { screenX: 40, screenY: 40 })));
    type();
    act(() => void document.dispatchEvent(new MouseEvent("mousemove", { screenX: 40, screenY: 40 })));
    expect(chrome.quiet).toBe(true);
    act(() => void document.dispatchEvent(new MouseEvent("mousemove", { screenX: 41, screenY: 40 })));
    expect(chrome.quiet).toBe(false);
  });

  it("a reveal cancels the pause, so typing again stays quiet for a full pause", () => {
    type();
    wait(QUIET_PAUSE_MS - 100);
    act(() => chrome.reveal());
    type();
    wait(200);
    expect(chrome.quiet).toBe(true);
  });
});
