"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

interface DistractionFreeContextType {
  isDistracted: boolean;
  triggerDistraction: () => void;
  resetDistraction: () => void;
}

const DistractionFreeContext = createContext<DistractionFreeContextType | undefined>(undefined);

export function DistractionFreeProvider({ children }: { children: ReactNode }) {
  const [isDistracted, setIsDistracted] = useState(false);

  // Stable, so the editor's extensions and the navbar's listeners aren't rebuilt on every keystroke.
  const triggerDistraction = useCallback(() => setIsDistracted(true), []);
  const resetDistraction = useCallback(() => setIsDistracted(false), []);

  const value = useMemo(
    () => ({ isDistracted, triggerDistraction, resetDistraction }),
    [isDistracted, triggerDistraction, resetDistraction],
  );

  return <DistractionFreeContext.Provider value={value}>{children}</DistractionFreeContext.Provider>;
}

export function useDistractionFree() {
  const context = useContext(DistractionFreeContext);
  if (context === undefined) {
    throw new Error("useDistractionFree must be used within a DistractionFreeProvider");
  }
  return context;
}
