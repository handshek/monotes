"use client";

/*
 * PROTOTYPE, throw away. The note's actions as icon buttons at the top right of the note column: one click each,
 * with a tooltip that names the shortcut. The row stays under the navbar as the note scrolls.
 *
 *   icons  fade while someone types, and stay clickable
 *   hover  hidden while someone types; back on a pause, Esc or the pointer
 *
 * (The third choice, keys, shows nothing: shortcuts, Ex commands and the Cmd/Ctrl+K palette only.)
 */
import { Button } from "@/components/sodium/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/sodium/ui/tooltip";
import { Icon, Edit, History, Key, StopOutline, Upload, View } from "@/components/sodium/icon";
import { cn } from "@/lib/sodium/utils";
import { useQuietChrome } from "@/contexts/quiet-chrome-context";
import { NOTE_SHORTCUTS, type NoteAction } from "@/lib/note-actions";
import type { NoteChrome } from "../note-chrome";

function glyph(action: NoteAction, chrome: NoteChrome) {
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

export default function NoteActionIcons({ variant, chrome }: { variant: "icons" | "hover"; chrome: NoteChrome }) {
  const { quiet, reveal } = useQuietChrome();
  return (
    // Opaque and as wide as the note, so text scrolls under the row instead of showing through its buttons.
    <div
      data-slot="note-status-bar"
      data-actions={variant}
      role="toolbar"
      aria-label="Note actions"
      onFocus={reveal}
      className="sticky top-12 z-(--z-raised) mb-2 flex min-h-(--row) items-center justify-end bg-page"
    >
      <div
        className={cn(
          "flex items-center gap-1 transition-opacity duration-(--dur-overlay) ease-out motion-reduce:transition-none",
          quiet && (variant === "icons" ? "opacity-30" : "opacity-0"),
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
