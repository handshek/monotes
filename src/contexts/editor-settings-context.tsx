"use client";

import React, { createContext, useContext, useCallback, useMemo } from "react";
import { useIsTouchDevice } from "@/hooks/use-touch-device";
import {
  readStoredString,
  useStoredString,
  writeStoredString,
} from "@/hooks/use-stored-string";
import {
  DEFAULT_NOTE_MEASURE,
  isNoteMeasure,
  type NoteMeasure,
} from "@/lib/note-measure";

export interface EditorSettings {
  vimMode: boolean;
  vimCommands: string;
  fontSize: number;
  highlightActiveLine: boolean;
  lineNumbers: boolean;
  tabSize: number;
  /** How wide the note column runs, in characters, or "full". */
  measure: NoteMeasure;
}

const DEFAULT_SETTINGS: EditorSettings = {
  vimMode: true,
  vimCommands: "",
  fontSize: 14,
  highlightActiveLine: false,
  lineNumbers: false,
  tabSize: 4,
  measure: DEFAULT_NOTE_MEASURE,
};

const STORAGE_KEY = "monotes-editor-settings";

interface EditorSettingsContextType {
  settings: EditorSettings;
  updateSetting: <K extends keyof EditorSettings>(
    key: K,
    value: EditorSettings[K]
  ) => void;
  isLoading: boolean;
}

const EditorSettingsContext = createContext<
  EditorSettingsContextType | undefined
>(undefined);

function parseSettings(stored: string | null | undefined): EditorSettings {
  if (!stored) return DEFAULT_SETTINGS;
  try {
    const next = { ...DEFAULT_SETTINGS, ...JSON.parse(stored) };
    if (!isNoteMeasure(next.measure)) next.measure = DEFAULT_NOTE_MEASURE;
    return next;
  } catch (e) {
    console.error("Failed to parse editor settings", e);
    return DEFAULT_SETTINGS;
  }
}

export function EditorSettingsProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  // Settings live in localStorage. Until hydration ends they read as the
  // defaults and loading, so the first render matches the server's HTML.
  const stored = useStoredString(STORAGE_KEY);
  const settings = useMemo(() => parseSettings(stored), [stored]);
  const mounted = stored !== undefined;
  const isTouchDevice = useIsTouchDevice();

  const updateSetting = useCallback(
    <K extends keyof EditorSettings>(key: K, value: EditorSettings[K]) => {
      const prev = parseSettings(readStoredString(STORAGE_KEY));
      writeStoredString(STORAGE_KEY, JSON.stringify({ ...prev, [key]: value }));
    },
    []
  );

  // Compute effective settings, disabling vim mode on touch devices
  const effectiveSettings = useMemo(
    () => ({
      ...settings,
      vimMode: settings.vimMode && !isTouchDevice,
    }),
    [settings, isTouchDevice]
  );

  return (
    <EditorSettingsContext.Provider
      value={{
        settings: effectiveSettings,
        updateSetting,
        isLoading: !mounted,
      }}
    >
      {children}
    </EditorSettingsContext.Provider>
  );
}

export function useEditorSettings() {
  const context = useContext(EditorSettingsContext);
  if (!context) {
    throw new Error(
      "useEditorSettings must be used within an EditorSettingsProvider. " +
        "Ensure you've wrapped your app (or the relevant branch) with the provider."
    );
  }
  return context;
}
