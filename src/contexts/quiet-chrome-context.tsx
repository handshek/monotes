"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

/* How long after the last keystroke the chrome returns by itself. */
export const QUIET_PAUSE_MS = 2000;

interface QuietChromeContextType {
  /* True while someone is typing: the navbar is hidden and the note's status line is muted. */
  quiet: boolean;
  /* The editor reports each change a person types. */
  typed: () => void;
  /* Brings the chrome back at once. */
  reveal: () => void;
}

const QuietChromeContext = createContext<QuietChromeContextType | undefined>(undefined);

/*
 * The note screen is always quiet: typing clears the chrome, and it returns after a pause, or at once on anything
 * that isn't typing: the pointer moving, a touch, or Tab and Escape, the keys that leave the text.
 */
export function QuietChromeProvider({ children }: { children: ReactNode }) {
  const [quiet, setQuiet] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Stable, so the editor's extensions and the listeners below aren't rebuilt on every keystroke.
  const reveal = useCallback(() => {
    clearTimeout(timer.current);
    setQuiet(false);
  }, []);
  // Every keystroke restarts the pause, so the chrome changes once when typing starts and once when it stops.
  const typed = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setQuiet(false), QUIET_PAUSE_MS);
    setQuiet(true);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Tab" || event.key === "Escape") reveal();
    };
    // A browser may report a move when the page shifts under a resting pointer, as it does while someone types.
    // Only a pointer that went somewhere counts.
    let at: { x: number; y: number } | null = null;
    const onMouseMove = (event: MouseEvent) => {
      const moved = !at || at.x !== event.screenX || at.y !== event.screenY;
      at = { x: event.screenX, y: event.screenY };
      if (moved) reveal();
    };
    // Capture sees Escape even when Vim keeps it.
    const options = { capture: true, passive: true };
    document.addEventListener("mousemove", onMouseMove, options);
    document.addEventListener("touchstart", reveal, options);
    document.addEventListener("keydown", onKeyDown, options);
    return () => {
      clearTimeout(timer.current);
      document.removeEventListener("mousemove", onMouseMove, options);
      document.removeEventListener("touchstart", reveal, options);
      document.removeEventListener("keydown", onKeyDown, options);
    };
  }, [reveal]);

  const value = useMemo(() => ({ quiet, typed, reveal }), [quiet, typed, reveal]);

  return <QuietChromeContext.Provider value={value}>{children}</QuietChromeContext.Provider>;
}

export function useQuietChrome() {
  const context = useContext(QuietChromeContext);
  if (context === undefined) {
    throw new Error("useQuietChrome must be used within a QuietChromeProvider");
  }
  return context;
}
