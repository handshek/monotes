"use client";

/*
 * The note's status line: mode, pending Vim keys, words, cursor, sync state and edited time. Status only; the
 * actions are in note-action-icons.tsx. It sits at the bottom of the window, exactly as wide as the note, and is
 * always visible: while someone types its background fades to the page and its text to half strength, and both
 * return on a pause, Esc or the pointer.
 */
import { Status } from "@/components/sodium/ui/status";
import { cn } from "@/lib/sodium/utils";
import { useQuietChrome } from "@/contexts/quiet-chrome-context";
import { useEditorInfo } from "@/lib/editor-info";
import { formatExactTime, useRelativeTime } from "@/lib/relative-time";
import type { NoteChrome } from "./note-chrome";

export default function NoteHud({ chrome }: { chrome: NoteChrome }) {
  const info = useEditorInfo();
  const { quiet } = useQuietChrome();
  const edited = useRelativeTime(chrome.lastEdited);
  // A failed save is the one thing worth reading mid-sentence, so it never mutes.
  const muted = quiet && !chrome.saveFailed;

  return (
    // In the note's own column (NoteLayout sticks it to the window's bottom), so its width and place are the
    // column's by construction, whatever moves it. The text is in the code role: values as written, not capitals.
    <div
      data-slot="note-hud"
      data-muted={muted || undefined}
      className={cn(
        "pointer-events-none @container flex min-h-(--row-sm) items-center border-t px-2 type-code-sm text-text-2 select-none",
        // One colour transition for the surface and one opacity transition for what it holds.
        "transition-colors duration-(--dur-overlay) ease-out motion-reduce:transition-none",
        muted ? "border-line-faint bg-page" : "border-line bg-panel",
      )}
    >
      <div
        className={cn(
          "flex min-w-0 flex-1 items-center gap-4 transition-opacity duration-(--dur-overlay) ease-out motion-reduce:transition-none",
          muted && "opacity-50",
        )}
      >
        {chrome.mode && (
          // A fixed slot, so the line doesn't shift as the mode changes.
          <span role="status" aria-label={chrome.mode.name} className="min-w-16 shrink-0 text-text-1">
            {chrome.mode.label}
          </span>
        )}
        {info?.pending ? <span aria-label="Pending keys" className="shrink-0 text-text-1">{info.pending}</span> : null}
        <span className="ms-auto flex min-w-0 items-center gap-4">
          {chrome.saveFailed && <Status size="sm" status="fail" className="shrink-0 type-code-sm">Not saved</Status>}
          {info && (
            <span className="shrink-0">
              {info.selected > 0 ? `${info.selected} selected` : `${info.words} ${info.words === 1 ? "word" : "words"}`}
            </span>
          )}
          {info && (
            <span aria-label={`Line ${info.line}, column ${info.col}`} className="min-w-12 shrink-0 text-end @max-[36rem]:hidden">
              {info.line}:{info.col}
            </span>
          )}
          <span role="status" aria-label={chrome.sync.name} className="flex min-w-0 items-center">
            <Status size="sm" status={chrome.sync.tone} className="type-code-sm">
              <span className="truncate">{chrome.sync.label}</span>
            </Status>
          </span>
          <span className="shrink-0 @max-[36rem]:hidden">
            {chrome.lastEdited ? (
              <time dateTime={new Date(chrome.lastEdited).toISOString()} title={`Last edited ${formatExactTime(chrome.lastEdited)}`}>
                Edited {edited}
              </time>
            ) : (
              "Not edited yet"
            )}
          </span>
        </span>
      </div>
    </div>
  );
}
