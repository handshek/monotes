"use client";

import { useSyncExternalStore } from "react";
import { isValidSlug } from "@/lib/ids";

/*
 * Whether the page has had its first quiet moment since it loaded. Code that no first paint needs, such as dialogs
 * nobody has opened yet, waits for it so a note is editable sooner, then loads while the person reads or types, in
 * time to be cached for offline use. On a note's page the moment comes only after its editor is ready. Every caller
 * waits for the same moment, and once it has passed, it stays passed.
 */
let idle = false;
let scheduled = false;
let editorReady = false;
let onEditorReady: (() => void) | null = null;
const listeners = new Set<() => void>();

/* A note that never opens, missing or failed, holds the rest back this long at most. */
const EDITOR_WAIT_MS = 3000;

/* The editor calls this once a person can type in it. */
export function markEditorReady() {
  editorReady = true;
  onEditorReady?.();
  onEditorReady = null;
}

function becomeIdle() {
  idle = true;
  for (const listener of listeners) listener();
  listeners.clear();
}

function whenIdle() {
  // Safari has no requestIdleCallback.
  if (typeof requestIdleCallback === "function") requestIdleCallback(becomeIdle, { timeout: 2000 });
  else setTimeout(becomeIdle, 300);
}

function opensNote(pathname: string) {
  return pathname === "/new" || isValidSlug(pathname.slice(1));
}

function schedule() {
  if (scheduled) return;
  scheduled = true;
  const afterLoad = () => {
    if (editorReady || !opensNote(location.pathname)) return whenIdle();
    const fallback = setTimeout(() => {
      onEditorReady = null;
      whenIdle();
    }, EDITOR_WAIT_MS);
    onEditorReady = () => {
      clearTimeout(fallback);
      whenIdle();
    };
  };
  if (document.readyState === "complete") afterLoad();
  else window.addEventListener("load", afterLoad, { once: true });
}

function subscribe(listener: () => void) {
  if (idle) return () => {};
  listeners.add(listener);
  schedule();
  return () => {
    listeners.delete(listener);
  };
}

export function useIdle(): boolean {
  return useSyncExternalStore(subscribe, () => idle, () => false);
}
