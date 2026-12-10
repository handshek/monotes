"use client";

/*
 * The note's chrome on a phone: one bar at the bottom of the screen, under the thumb. From the start: the sidebar,
 * where the note is kept, then the note's actions and New note. It takes the place of the top bar, the hover actions
 * and the status line, which a phone doesn't show (see PHONE_CHROME_QUERY), and sits on the on-screen keyboard while
 * someone writes, so every action stays one tap away. While someone types it mutes as the status line does: the page's
 * ground, a faint rule and the status at half strength; the buttons stay as they are, ready for a tap.
 *
 * Rendered on every screen and shown only on a phone, by globals.css, so the layout is right before hydration.
 */
import { useRef, type MouseEvent } from "react";
import { Button } from "@/components/sodium/ui/button";
import { Status } from "@/components/sodium/ui/status";
import { Icon, Add, SidebarToggle } from "@/components/sodium/icon";
import { toast } from "@/components/sodium/ui/toast";
import { useSidebar } from "@/components/sidebar";
import { useQuietChrome } from "@/contexts/quiet-chrome-context";
import { useOpenNewNote } from "@/hooks/use-open-new-note";
import { useKeyboardInset } from "@/hooks/use-keyboard-inset";
import { usePhoneChrome } from "@/lib/phone-chrome";
import { cn } from "@/lib/sodium/utils";
import { glyph } from "./note-action-icons";
import type { NoteChrome } from "./note-chrome";

// A tap leaves the caret where it is: focus stays in the note, so the keyboard stays up.
const keepFocus = (event: MouseEvent) => event.preventDefault();

export default function NoteThumbBar({ chrome }: { chrome: NoteChrome }) {
  const { quiet } = useQuietChrome();
  const { toggleSidebar, isMobile, open } = useSidebar();
  const openNewNote = useOpenNewNote();
  const bar = useRef<HTMLDivElement>(null);
  useKeyboardInset(bar, usePhoneChrome());
  // A failed save is the one thing worth reading mid-sentence, so it never mutes.
  const muted = quiet && !chrome.saveFailed;

  const onCreateNew = async () => {
    if (!(await openNewNote())) toast.fail("Could not create note. Please try again.");
  };

  return (
    <div
      ref={bar}
      data-slot="thumb-bar"
      data-muted={muted || undefined}
      role="toolbar"
      aria-label="Note actions"
      className={cn(
        "items-center border-t px-1",
        "transition-colors duration-(--dur-overlay) ease-out motion-reduce:transition-none",
        muted ? "border-line-faint bg-page" : "border-line bg-panel",
      )}
    >
      {/* A phone turned sideways docks the sidebar, which carries its own toggle while it is open. */}
      {(isMobile || !open) && (
        <Button variant="ghost" size="icon" aria-label="Toggle sidebar" onClick={toggleSidebar}>
          <Icon icon={SidebarToggle} />
        </Button>
      )}
      <span
        className={cn(
          "flex min-w-0 flex-1 items-center gap-3 px-2 type-code-sm text-text-2 select-none",
          "transition-opacity duration-(--dur-overlay) ease-out motion-reduce:transition-none",
          muted && "opacity-50",
        )}
      >
        {chrome.saveFailed && <Status size="sm" status="fail" className="shrink-0 type-code-sm">Not saved</Status>}
        <span role="status" aria-label={chrome.sync.name} className="flex min-w-0 items-center">
          <Status size="sm" status={chrome.sync.tone} className="min-w-0 type-code-sm">
            <span className="truncate">{chrome.sync.label}</span>
          </Status>
        </span>
      </span>
      {chrome.actions.map((action) => (
        <Button
          key={action.id}
          variant="ghost"
          size="icon"
          aria-label={action.label}
          aria-pressed={action.pressed}
          onMouseDown={keepFocus}
          onClick={action.run}
        >
          <Icon icon={glyph(action, chrome)} />
        </Button>
      ))}
      <Button variant="ghost" size="icon" aria-label="New note" onMouseDown={keepFocus} onClick={onCreateNew}>
        <Icon icon={Add} />
      </Button>
    </div>
  );
}
