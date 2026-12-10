"use client";

import { useTheme } from "next-themes";
import { Button } from "@/components/sodium/ui/button";
import { Icon, Desktop, Moon, Sun } from "@/components/sodium/icon";
import { useHydrated } from "@/hooks/use-hydrated";

/* size: icon-sm where it shares a row with small controls, as in the sidebar's foot. */
export default function ThemeToggeler({ size = "icon" }: { size?: "icon" | "icon-sm" }) {
  const { theme, setTheme } = useTheme();
  const mounted = useHydrated();

  if (!mounted) {
    // Holds the button's place until the stored theme is known.
    return (
      <Button variant="ghost" size={size} aria-label="Toggle theme">
        <span className="size-(--icon)" />
      </Button>
    );
  }

  const cycleTheme = () => {
    if (theme === "light") {
      setTheme("dark");
    } else if (theme === "dark") {
      setTheme("system");
    } else {
      setTheme("light");
    }
  };

  return (
    <Button
      variant="ghost"
      size={size}
      onClick={cycleTheme}
      aria-label="Toggle theme"
    >
      {theme === "light" && <Icon icon={Sun} />}
      {theme === "dark" && <Icon icon={Moon} />}
      {(theme === "system" || !theme) && <Icon icon={Desktop} />}
    </Button>
  );
}
