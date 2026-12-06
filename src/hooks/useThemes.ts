"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BUILT_IN_THEMES, fetchThemeFromUrl, ThemePreset } from "@/lib/themes";

const CACHE_KEY = "monotes-theme-cache";
const CUSTOM_THEMES_KEY = "monotes-custom-themes";

interface ThemeCache {
  themes: Record<string, ThemePreset>;
}

interface ThemeState {
  theme: ThemePreset | null;
  isLoading: boolean;
  error: boolean;
}

export interface PreviewColors {
  primary: string;
  accent: string;
  secondary: string;
  background: string;
  muted: string;
}

interface UseThemesResult {
  themes: Map<string, ThemeState>;
  customThemeNames: Set<string>;
  isInitialLoading: boolean;
  getPreviewColors: (
    themeName: string,
    mode?: "light" | "dark",
  ) => PreviewColors | null;
  addCustomTheme: (theme: ThemePreset) => void;
  removeCustomTheme: (themeName: string) => void;
  existingTheme: (themeName: string) => boolean;
}

function loadCache(): ThemeCache {
  if (typeof window === "undefined") return { themes: {} };
  try {
    const stored = localStorage.getItem(CACHE_KEY);
    if (stored) {
      return JSON.parse(stored);
    }
  } catch (e) {
    console.error("Failed to load theme cache", e);
  }
  return { themes: {} };
}

function saveCache(cache: ThemeCache): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch (e) {
    console.error("Failed to save theme cache", e);
  }
}

interface CustomThemesCache {
  themes: Record<string, ThemePreset>;
}

function loadCustomThemes(): CustomThemesCache {
  if (typeof window === "undefined") return { themes: {} };
  try {
    const stored = localStorage.getItem(CUSTOM_THEMES_KEY);
    if (stored) {
      return JSON.parse(stored);
    }
  } catch (e) {
    console.error("Failed to load custom themes", e);
  }
  return { themes: {} };
}

function saveCustomThemes(cache: CustomThemesCache): void {
  try {
    localStorage.setItem(CUSTOM_THEMES_KEY, JSON.stringify(cache));
  } catch (e) {
    console.error("Failed to save custom themes", e);
  }
}

/** Fetch every built-in theme missing from the cache and cache the ones that arrive. A failed fetch has no theme. */
async function fetchMissingThemes(): Promise<{ name: string; theme: ThemePreset | null }[]> {
  const cache = loadCache();
  const themesToFetch = BUILT_IN_THEMES.filter((t) => !cache.themes[t.name]);
  if (themesToFetch.length === 0) return [];

  const results = await Promise.allSettled(themesToFetch.map((builtIn) => fetchThemeFromUrl(builtIn.url)));
  const newCache = { themes: { ...cache.themes } };
  const fetched = themesToFetch.map((builtIn, i) => {
    const result = results[i];
    const theme = result.status === "fulfilled" && result.value ? result.value : null;
    if (theme) newCache.themes[builtIn.name] = theme;
    return { name: builtIn.name, theme };
  });
  saveCache(newCache);
  return fetched;
}

export function useThemes(): UseThemesResult {
  const [themes, setThemes] = useState<Map<string, ThemeState>>(() => {
    const cache = loadCache();
    const customCache = loadCustomThemes();
    const initial = new Map<string, ThemeState>();

    // Load built-in themes
    for (const builtIn of BUILT_IN_THEMES) {
      const cached = cache.themes[builtIn.name];
      initial.set(builtIn.name, {
        theme: cached || null,
        isLoading: !cached,
        error: false,
      });
    }

    // Load custom themes
    for (const [name, theme] of Object.entries(customCache.themes)) {
      initial.set(name, {
        theme,
        isLoading: false,
        error: false,
      });
    }

    return initial;
  });

  const [customThemeNames, setCustomThemeNames] = useState<Set<string>>(() => {
    const customCache = loadCustomThemes();
    return new Set(Object.keys(customCache.themes));
  });

  const [isInitialLoading, setIsInitialLoading] = useState(() => {
    const cache = loadCache();
    return BUILT_IN_THEMES.some((t) => !cache.themes[t.name]);
  });

  const hasFetchedRef = useRef(false);

  // Fetch the built-in themes the cache lacks, once per mount.
  useEffect(() => {
    if (hasFetchedRef.current) return;
    hasFetchedRef.current = true;
    void fetchMissingThemes().then((fetched) => {
      // Nothing to fetch: the initial state, read from the same cache, already says loading is done.
      if (fetched.length === 0) return;
      setThemes((prev) => {
        const next = new Map(prev);
        for (const { name, theme } of fetched) {
          next.set(name, theme ? { theme, isLoading: false, error: false } : { theme: null, isLoading: false, error: true });
        }
        return next;
      });
      setIsInitialLoading(false);
    });
  }, []);

  const getPreviewColors = useCallback(
    (themeName: string, mode?: "light" | "dark"): PreviewColors | null => {
      const state = themes.get(themeName);
      if (!state?.theme) return null;

      const { cssVarsRaw } = state.theme;

      // Get colors based on mode, falling back to light
      const modeVars =
        mode === "dark" && cssVarsRaw?.dark
          ? { ...(cssVarsRaw.theme || {}), ...cssVarsRaw.dark }
          : { ...(cssVarsRaw?.theme || {}), ...(cssVarsRaw?.light || {}) };

      return {
        primary: modeVars.primary || "",
        accent: modeVars.accent || "",
        secondary: modeVars.secondary || "",
        background: modeVars.background || "",
        muted: modeVars.muted || "",
      };
    },
    [themes],
  );

  const addCustomTheme = useCallback((theme: ThemePreset) => {
    const customCache = loadCustomThemes();
    customCache.themes[theme.name] = theme;
    saveCustomThemes(customCache);

    setThemes((prev) => {
      const next = new Map(prev);
      next.set(theme.name, { theme, isLoading: false, error: false });
      return next;
    });

    setCustomThemeNames((prev) => {
      const next = new Set(prev);
      next.add(theme.name);
      return next;
    });
  }, []);

  const removeCustomTheme = useCallback((themeName: string) => {
    const customCache = loadCustomThemes();
    delete customCache.themes[themeName];
    saveCustomThemes(customCache);

    setThemes((prev) => {
      const next = new Map(prev);
      next.delete(themeName);
      return next;
    });

    setCustomThemeNames((prev) => {
      const next = new Set(prev);
      next.delete(themeName);
      return next;
    });
  }, []);

  const existingTheme = useCallback(
    (themeName: string): boolean => {
      return themes.has(themeName);
    },
    [themes],
  );

  return useMemo(
    () => ({
      themes,
      customThemeNames,
      isInitialLoading,
      getPreviewColors,
      addCustomTheme,
      removeCustomTheme,
      existingTheme,
    }),
    [
      themes,
      customThemeNames,
      isInitialLoading,
      getPreviewColors,
      addCustomTheme,
      removeCustomTheme,
      existingTheme,
    ],
  );
}
