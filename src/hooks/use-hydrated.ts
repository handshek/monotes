import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * False while server-rendered HTML hydrates, true in every render after that.
 * For output that depends on the browser, such as a theme read from storage,
 * so hydration matches the server's HTML first.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
