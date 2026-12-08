"use client";

import { Button } from "@/components/sodium/ui/button";
import { Status } from "@/components/sodium/ui/status";
import { Tag } from "@/components/sodium/ui/tag";
import { Icon, DataBase, Edit, History, Key, Time, View } from "@/components/sodium/icon";
import { cn } from "@/lib/sodium/utils";
import { formatExactTime, useRelativeTime } from "@/lib/relative-time";
import { useNoteChrome, type NoteChromeProps } from "./note-chrome";

/* The bar above a note. What it says and does comes from useNoteChrome; this file is only its layout. */
export default function NotesMetadataBar({ className = "", ...props }: NoteChromeProps & { className?: string }) {
  const chrome = useNoteChrome(props);
  const { mode, sync, preview, lastEdited } = chrome;
  const editedAgo = useRelativeTime(lastEdited);
  const status = <Status size="sm" status={sync.tone}>{sync.label}</Status>;

  return (
    <>
      <div
        data-slot="note-status-bar"
        className={cn(
          "@container flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-2 py-4 type-label-sm text-text-2",
          className,
        )}
      >
        <div className="flex min-w-0 items-center gap-2">
          {mode && (
            <span role="status" aria-label={mode.name} className="me-2 flex">
              <Tag size="sm">{mode.label}</Tag>
            </span>
          )}
          <Icon icon={Time} />
          {lastEdited ? (
            <time
              dateTime={new Date(lastEdited).toISOString()}
              title={`Last edited ${formatExactTime(lastEdited)}`}
              className="truncate"
            >
              Edited {editedAgo}
            </time>
          ) : (
            <span>Not edited yet</span>
          )}
          {chrome.saveFailed && (
            <Status size="sm" status="fail">Not saved</Status>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {preview && (
            <Button
              variant="ghost"
              size="sm"
              aria-pressed={preview.open}
              title={preview.open ? "Back to editing (Esc)" : "Preview Markdown (Cmd/Ctrl+Alt+P)"}
              onClick={preview.toggle}
            >
              <Icon icon={preview.open ? Edit : View} />
              <span className="@max-[36rem]:sr-only">{preview.open ? "Edit" : "Preview"}</span>
            </Button>
          )}
          {chrome.openChanges && (
            <Button variant="ghost" size="sm" onClick={chrome.openChanges}>
              <Icon icon={History} />
              {/* In a narrow bar (a phone, or a 60ch note) the glyph stands alone so the row fits; the name stays for screen readers. */}
              <span className="@max-[36rem]:sr-only">Changes</span>
            </Button>
          )}
          {chrome.openAgentAccess && (
            <Button variant="ghost" size="sm" onClick={chrome.openAgentAccess}>
              <Icon icon={Key} />
              <span className="@max-[36rem]:sr-only">Agent access</span>
            </Button>
          )}
          <span role="status" aria-label={sync.name} className="flex items-center">
            {sync.run ? (
              // Pressing the state acts on it: Local only opens Sync to cloud, a synced state opens Stop syncing.
              <Button variant="ghost" size="sm" onClick={sync.run} aria-haspopup="dialog" title={sync.actionLabel ?? undefined}>
                {sync.action === "stop-sync" ? status : <><Icon icon={DataBase} />{sync.label}</>}
              </Button>
            ) : (
              <span className="me-2 flex items-center">{status}</span>
            )}
          </span>
        </div>
      </div>
      {chrome.dialogs}
    </>
  );
}
