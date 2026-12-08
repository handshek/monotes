"use client";

/*
 * PROTOTYPE, throw away. The floating switcher for the note chrome prototype: one selector for the HUD, one for the
 * actions, and a button that makes a long note to scroll. Hidden in production builds so a stray merge can't ship
 * it; there the address (?hud=, ?actions=) still chooses. It binds no keys, so it can't get between Vim and a note.
 */
import { useRouter } from "next/navigation";
import { Button } from "@/components/sodium/ui/button";
import { Select } from "@/components/sodium/ui/select";
import { toast } from "@/components/sodium/ui/toast";
import { generateSlug } from "@/lib/ids";
import { createDraft } from "@/lib/local-drafts";
import { createNewNote, saveNote } from "@/lib/local-notes";
import {
  ACTIONS_VARIANTS,
  HUD_VARIANTS,
  choosePrototypeChrome,
  usePrototypeChrome,
  type ActionsVariant,
  type HudVariant,
} from "@/components/notes/prototype/variants";

const OFF = "off";

/* 300 numbered lines: headings, prose that wraps, a list and a code block, so every kind of line scrolls past. */
export function longNoteText() {
  const lines = ["# Long note for scroll testing", ""];
  for (let i = lines.length + 1; lines.length < 300; i = lines.length + 1) {
    if (i % 25 === 0) lines.push(`## Section at line ${i}`);
    else if (i % 10 === 0) lines.push("");
    else if (i % 7 === 0) lines.push(`- [ ] Line ${i}: a task to tick off`);
    else if (i % 13 === 0) lines.push(`Line ${i}: a longer paragraph that runs past the column so it wraps onto a second row, which is where a status line that covers the last rows of a note would hide the cursor.`);
    else lines.push(`Line ${i}: the quick brown fox jumps over the lazy dog.`);
  }
  lines[299] = "Line 300: the last line. It should sit clear of the status line.";
  return lines.join("\n");
}

function focusEditor() {
  // After the select closes, typing goes on where it was.
  requestAnimationFrame(() => document.querySelector<HTMLElement>('.cm-content[contenteditable="true"]')?.focus());
}

export default function PrototypeSwitcher() {
  const router = useRouter();
  const chrome = usePrototypeChrome();
  if (process.env.NODE_ENV === "production") return null;

  const choose = (hud: string | null, actions: string | null) => {
    choosePrototypeChrome(hud === OFF || actions === OFF || !hud || !actions ? null : { hud: hud as HudVariant, actions: actions as ActionsVariant });
    focusEditor();
  };

  const makeLongNote = async () => {
    try {
      const note = await createNewNote(generateSlug());
      await saveNote(createDraft(note, longNoteText()));
      router.push(`/${note.id}${window.location.search}`);
    } catch {
      toast.fail("Couldn’t make the long note.");
    }
  };

  return (
    <div
      role="toolbar"
      aria-label="Prototype chrome"
      data-theme="dark"
      // On a phone the navbar fills the top, so it sits above the status line instead.
      className="sodium fixed start-1/2 top-2 z-(--z-overlay) max-md:top-auto max-md:bottom-14 flex -translate-x-1/2 items-center gap-1 border border-line bg-panel p-1 text-text-1 rtl:translate-x-1/2"
    >
      <Select
        native
        size="sm"
        aria-label="HUD"
        value={chrome?.hud ?? OFF}
        onValueChange={(hud) => choose(hud, chrome?.actions ?? "icons")}
        items={[{ value: OFF, label: "HUD: today’s bar" }, ...HUD_VARIANTS.map((v) => ({ value: v.key, label: `HUD: ${v.name}` }))]}
      />
      <Select
        native
        size="sm"
        aria-label="Actions"
        value={chrome?.actions ?? OFF}
        onValueChange={(actions) => choose(chrome?.hud ?? "column", actions)}
        items={[{ value: OFF, label: "Actions: today’s bar" }, ...ACTIONS_VARIANTS.map((v) => ({ value: v.key, label: `Actions: ${v.name}` }))]}
      />
      <Button variant="ghost" size="sm" onClick={makeLongNote}>Long note</Button>
    </div>
  );
}
