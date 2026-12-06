import { useSyncExternalStore } from "react";

/*
 * localStorage as a store React can read during render. Writes made through
 * writeStoredString reach every reader in this tab at once; writes from other
 * tabs arrive through the storage event.
 */

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

/** The stored value, or null when it is missing or storage is unavailable. */
export function readStoredString(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Store a value, or remove it with null, and tell this tab's readers. */
export function writeStoredString(key: string, value: string | null) {
  if (value === null) localStorage.removeItem(key);
  else localStorage.setItem(key, value);
  for (const listener of listeners) listener();
}

/**
 * The value stored under a key: undefined on the server and while hydrating,
 * so the first client render matches the server's HTML, then null or the text.
 * A null key reads as null.
 */
export function useStoredString(key: string | null): string | null | undefined {
  return useSyncExternalStore(
    subscribe,
    () => (key === null ? null : readStoredString(key)),
    () => undefined,
  );
}
