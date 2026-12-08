"use client";

/*
 * PROTOTYPE, throw away. The note's status HUD: mode, pending Vim keys, sync state, words, cursor and edited time.
 * Status only; the actions live elsewhere (see note-action-icons.tsx). It is always visible: while someone types
 * its background fades to the page and its text to half strength, and both return on a pause, Esc or the pointer.
 *
 *   column  at the bottom of the window, exactly as wide as the note and in the same place
 *   pill    a small box at the bottom right of the window
 *   bar     across the whole editor area, as in VS Code
 */
import { Status } from "@/components/sodium/ui/status";
import { cn } from "@/lib/sodium/utils";
import { useSidebar } from "@/components/sidebar";
import { useQuietChrome } from "@/contexts/quiet-chrome-context";
import { useEditorInfo } from "@/lib/editor-info";
import { formatExactTime, useRelativeTime } from "@/lib/relative-time";
import type { NoteChrome } from "../note-chrome";
import type { HudVariant } from "./variants";

// One colour transition for the surface and one opacity transition for what it holds, both an overlay's length.
const SURFACE = "pointer-events-none select-none type-code-sm text-text-2 transition-colors duration-(--dur-overlay) ease-out motion-reduce:transition-none";
const CONTENT = "flex items-center transition-opacity duration-(--dur-overlay) ease-out motion-reduce:transition-none";

export default function NoteHud({ variant, chrome }: { variant: HudVariant; chrome: NoteChrome }) {
  const info = useEditorInfo();
  const { quiet } = useQuietChrome();
  const { isMobile, open } = useSidebar();
  const edited = useRelativeTime(chrome.lastEdited);
  // A failed save is the one thing worth reading mid-sentence, so it never mutes.
  const muted = quiet && !chrome.saveFailed;
  const pill = variant === "pill";

  const mode = chrome.mode && (
    // A fixed slot, so the line doesn't shift as the mode changes.
    <span role="status" aria-label={chrome.mode.name} className={cn("shrink-0 text-text-1", !pill && "min-w-16")}>
      {chrome.mode.label}
    </span>
  );
  const pending = info?.pending ? <span aria-label="Pending keys" className="shrink-0 text-text-1">{info.pending}</span> : null;
  const sync = (
    <span role="status" aria-label={chrome.sync.name} className="flex min-w-0 items-center">
      {/* The state as a value in the code role: written as it reads, not in capitals. */}
      <Status size="sm" status={chrome.sync.tone} className="type-code-sm">
        <span className="truncate">{chrome.sync.label}</span>
      </Status>
    </span>
  );
  const notSaved = chrome.saveFailed && <Status size="sm" status="fail" className="shrink-0 type-code-sm">Not saved</Status>;
  const words = info && (
    <span className="shrink-0">
      {info.selected > 0 ? `${info.selected} selected` : `${info.words} ${info.words === 1 ? "word" : "words"}`}
    </span>
  );
  const position = info && (
    <span aria-label={`Line ${info.line}, column ${info.col}`} className="min-w-12 shrink-0 text-end @max-[36rem]:hidden">
      {info.line}:{info.col}
    </span>
  );
  const editedAt = (
    <span className="shrink-0 @max-[36rem]:hidden">
      {chrome.lastEdited ? (
        <time dateTime={new Date(chrome.lastEdited).toISOString()} title={`Last edited ${formatExactTime(chrome.lastEdited)}`}>
          Edited {edited}
        </time>
      ) : (
        "Not edited yet"
      )}
    </span>
  );

  if (pill) {
    return (
      <div
        data-slot="note-hud"
        data-hud="pill"
        data-muted={muted || undefined}
        className={cn(
          SURFACE,
          // Sized by what it holds, so it is no container: a container can't take its width from its contents.
          "fixed end-3 bottom-3 z-(--z-raised) flex min-h-(--row-sm) items-center border px-3",
          muted ? "border-line-faint bg-page" : "border-line bg-panel",
        )}
      >
        <div className={cn(CONTENT, "gap-3", muted && "opacity-50")}>
          {mode}
          {pending}
          {notSaved}
          {sync}
          {words}
        </div>
      </div>
    );
  }

  return (
    <div
      data-slot="note-hud"
      data-hud={variant}
      data-muted={muted || undefined}
      className={cn(
        SURFACE,
        "@container flex min-h-(--row-sm) items-center border-t px-2",
        muted ? "border-line-faint bg-page" : "border-line bg-panel",
        variant === "column"
          ? // In the note's own column (NoteLayout sticks it to the window's bottom), so its width and place are the
            // column's by construction, whatever moves it.
            ""
          : cn(
              "fixed end-0 bottom-0 z-(--z-raised) px-4 transition-[color,background-color,border-color,inset-inline-start]",
              !isMobile && open ? "start-64" : "start-0",
            ),
      )}
    >
      <div className={cn(CONTENT, "min-w-0 flex-1 gap-4", muted && "opacity-50")}>
        {mode}
        {pending}
        <span className="ms-auto flex min-w-0 items-center gap-4">
          {notSaved}
          {words}
          {position}
          {sync}
          {editedAt}
        </span>
      </div>
    </div>
  );
}
