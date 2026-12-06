"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/sodium/utils";

const KEYS = ["h", "j", "k", "l"] as const;
type Key = (typeof KEYS)[number];

/*
 * The hero's aside: Vim's four movement keys drawn in box characters. Pressing
 * one anywhere on the page lights its cap for a moment, unless focus is in a
 * field or a modifier is held.
 */
export function VimKeys() {
  const [lit, setLit] = useState<Key | null>(null);

  useEffect(() => {
    let timer = 0;
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target;
      if (target instanceof Element && target.closest("input, textarea, select, [contenteditable='true']")) return;
      const key = event.key.toLowerCase();
      if (!KEYS.includes(key as Key)) return;
      setLit(key as Key);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setLit(null), 180);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.clearTimeout(timer);
    };
  }, []);

  return (
    <div aria-hidden="true" className="flex flex-col items-end gap-2">
      <pre className="type-code whitespace-pre text-text-2">
        {"┌───┬───┬───┬───┐\n│"}
        {KEYS.map((key) => (
          <span key={key}>
            <span className={cn(lit === key ? "bg-selected text-text-1" : "text-text-1")}> {key} </span>│
          </span>
        ))}
        {"\n└───┴───┴───┴───┘\n  ←   ↓   ↑   →  "}
      </pre>
      <span className="type-micro text-text-3">Press h j k l</span>
    </div>
  );
}
