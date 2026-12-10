"use client";

/*
 * The note's actions as icon buttons at the top right of the note column: one click each, with a tooltip that names
 * the shortcut. The row stays under the navbar as the note scrolls. The icons hide while someone types and return on
 * a pause, Esc, the pointer, a touch, or keyboard focus: hidden, they can still be tabbed to, and focus shows them.
 */
import { Button } from "@/components/sodium/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/sodium/ui/tooltip";
import { Icon, Edit, History, Key, StopOutline, Upload, View } from "@/components/sodium/icon";
import { cn } from "@/lib/sodium/utils";
import { useQuietChrome } from "@/contexts/quiet-chrome-context";
import { NOTE_SHORTCUTS, type NoteAction } from "@/lib/note-actions";
import type { NoteChrome } from "./note-chrome";

/* The icon an action shows: the hover actions and the phone's bar draw the same ones. */
export function glyph(action: NoteAction, chrome: NoteChrome) {
  switch (action.id) {
    case "preview":
      return action.pressed ? Edit : View;
    case "changes":
      return History;
    case "agents":
      return Key;
    case "sync":
      return chrome.sync.action === "stop-sync" ? StopOutline : Upload;
  }
}

export default function NoteActionIcons({ chrome }: { chrome: NoteChrome }) {
  const { quiet, reveal } = useQuietChrome();
  return (
    // Opaque and as wide as the note, so text scrolls under the row instead of showing through its buttons.
    <div
      data-slot="note-actions"
      role="toolbar"
      aria-label="Note actions"
      onFocus={reveal}
      className="sticky top-12 z-(--z-raised) mb-2 flex min-h-(--row) items-center justify-end bg-page"
    >
      <div
        className={cn(
          "flex items-center gap-1 transition-opacity duration-(--dur-overlay) ease-out motion-reduce:transition-none",
          quiet && "opacity-0",
        )}
      >
        {chrome.actions.map((action) => (
          <Tooltip key={action.id}>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={action.label}
                  aria-pressed={action.pressed}
                  // A click leaves the caret where it is: focus stays in the note, and returns there from a dialog.
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={action.run}
                >
                  <Icon icon={glyph(action, chrome)} />
                </Button>
              }
            />
            <TooltipContent side="bottom" shortcut={NOTE_SHORTCUTS[action.id].keys}>
              {/* No Ex command here: a tooltip is set in capitals, and :PREV is not the command. */}
              {action.label}
            </TooltipContent>
          </Tooltip>
        ))}
      </div>
    </div>
  );
}
