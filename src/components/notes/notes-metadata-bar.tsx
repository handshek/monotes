"use client";

import { Authenticated, Unauthenticated } from "convex/react";
import { useGoToSignIn } from "@/hooks/use-go-to-sign-in";
import React, { useEffect, useState } from "react";
import SyncModal from "./sync-modal";
import StopSyncDialog from "./stop-sync-dialog";
import {
  Dialog,
  DialogAction,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/sodium/ui/dialog";
import { Button } from "@/components/sodium/ui/button";
import { Status, type StatusValue } from "@/components/sodium/ui/status";
import { Tag } from "@/components/sodium/ui/tag";
import { Icon, DataBase, Edit, History, Key, Time, View } from "@/components/sodium/icon";
import { cn } from "@/lib/sodium/utils";
import { formatExactTime, useRelativeTime } from "@/lib/relative-time";
import AgentAccessDialog, { REOPEN_KEY } from "@/components/agents/agent-access-dialog";
import NoteHistoryDialog, { type RestoreReadiness } from "./note-history-dialog";
import type { SessionStatus } from "@/lib/collab/session";
import type { UploadStatus } from "@/lib/upload-queue";
import type { VimMode } from "@/lib/vim-mode";

interface NotesMetadataBarProps {
  lastEdited?: number;
  cloudStatus?: "local" | "synced";
  uploadStatus?: UploadStatus;
  noteId?: string;
  className?: string;
  /* Present for notes connected for live agent editing. */
  connected?: {
    status: SessionStatus | null;
    epoch: string;
    flushForRestore: () => Promise<RestoreReadiness>;
    stopLiveEditing: () => Promise<void>;
  };
  /* Saves pending typing and returns this device's text, before connecting. */
  prepareConnect?: () => Promise<string>;
  /* Switches between the editor and the read-only preview. */
  preview?: { open: boolean; toggle: () => void };
  /* The editor's Vim mode, while Vim is on. */
  vimMode?: VimMode;
}

const VIM_MODE_LABEL: Record<VimMode, string> = {
  normal: "Normal",
  insert: "Insert",
  visual: "Visual",
  replace: "Replace",
};

const UPLOAD_STATUS: Record<UploadStatus, { label: string; tone: StatusValue }> = {
  synced: { label: "Synced", tone: "ok" },
  syncing: { label: "Syncing", tone: "running" },
  waiting: { label: "Waiting to upload", tone: "paused" },
  sign_in: { label: "Sign in to sync", tone: "warn" },
  too_large: { label: "Too long to sync", tone: "warn" },
  storage_full: { label: "Cloud storage full", tone: "warn" },
  invalid: { label: "Can’t sync", tone: "fail" },
};

function connectionLabel(status: SessionStatus | null): string {
  if (!status) return "Connecting…";
  switch (status.connection) {
    case "connecting":
      return "Connecting…";
    case "live":
      return status.pending > 0 ? "Sending…" : "Live";
    case "offline":
      return "Offline · saved on this device";
    case "signed_out":
      return "Signed out · saved on this device";
    case "deleted":
      return "Deleted";
    default:
      return "Not available · saved on this device";
  }
}

/* Where the shared connection stands, as a Status mark beside the label. */
function connectionTone(status: SessionStatus | null): StatusValue {
  switch (status?.connection) {
    case undefined:
    case "connecting":
      return "running";
    case "live":
      return status.pending > 0 ? "running" : "ok";
    case "offline":
    case "signed_out":
      return "paused";
    case "deleted":
      return "fail";
    default:
      return "warn";
  }
}

/* Whether connecting this note asked for the agent access dialog to reopen. */
function reopenRequested(noteId: string) {
  try {
    return sessionStorage.getItem(REOPEN_KEY) === noteId;
  } catch {
    // Without sessionStorage the person reopens the dialog themselves.
    return false;
  }
}

function clearReopenRequest(noteId: string) {
  try {
    if (sessionStorage.getItem(REOPEN_KEY) === noteId) sessionStorage.removeItem(REOPEN_KEY);
  } catch {
    // Nothing was stored.
  }
}

export default function NotesMetadataBar({
  lastEdited,
  cloudStatus = "local",
  uploadStatus = "synced",
  noteId,
  className = "",
  connected,
  prepareConnect,
  preview,
  vimMode,
}: NotesMetadataBarProps) {
  const goToSignIn = useGoToSignIn();
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [stopSyncOpen, setStopSyncOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  // Connecting swaps in the collaborative editor, whose bar mounts connected;
  // it opens with the dialog so the person can go straight on to choosing
  // which agents may use the note.
  const [agentAccessOpen, setAgentAccessOpen] = useState(() => !!connected && !!noteId && reopenRequested(noteId));
  const [historyOpen, setHistoryOpen] = useState(false);

  useEffect(() => {
    if (connected && noteId) clearReopenRequest(noteId);
  }, [connected, noteId]);

  const editedAgo = useRelativeTime(lastEdited);

  return (
    <React.Fragment>
      <div
        data-slot="note-status-bar"
        className={cn(
          "@container flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-2 py-4 type-label-sm text-text-2",
          className,
        )}
      >
        <div className="flex min-w-0 items-center gap-2">
          {vimMode && (
            <span role="status" aria-label="Vim mode" className="me-2 flex">
              <Tag size="sm">{VIM_MODE_LABEL[vimMode]}</Tag>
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
          {connected && (
            <>
              <span role="status" aria-label="Connection status" className="me-2 flex items-center">
                <Status size="sm" status={connectionTone(connected.status)}>
                  {connectionLabel(connected.status)}
                </Status>
              </span>
              <Button variant="ghost" size="sm" onClick={() => setHistoryOpen(true)}>
                <Icon icon={History} />
                {/* In a narrow bar (a phone, or a 60ch note) the glyph stands alone so the row fits; the name stays for screen readers. */}
                <span className="@max-[36rem]:sr-only">Changes</span>
              </Button>
            </>
          )}
          {noteId && (
            <Button variant="ghost" size="sm" onClick={() => setAgentAccessOpen(true)}>
              <Icon icon={Key} />
              <span className="@max-[36rem]:sr-only">Agent access</span>
            </Button>
          )}
          {!connected && cloudStatus === "local" && (
            <>
              <Unauthenticated>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setAuthModalOpen(true)}
                  title="Sign in to sync to cloud"
                >
                  <Icon icon={DataBase} />
                  Local only
                </Button>
              </Unauthenticated>
              <Authenticated>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setSyncModalOpen(true)}
                  title="Click to sync to cloud"
                >
                  <Icon icon={DataBase} />
                  Local only
                </Button>
              </Authenticated>
            </>
          )}
          {!connected && cloudStatus !== "local" && (
            <span role="status" aria-label="Sync status" className="flex items-center">
              {/* Mirrors Local only, which opens Sync to cloud: the status opens Stop syncing. */}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setStopSyncOpen(true)}
                aria-haspopup="dialog"
                title="Stop syncing"
              >
                <Status size="sm" status={UPLOAD_STATUS[uploadStatus].tone}>
                  {UPLOAD_STATUS[uploadStatus].label}
                </Status>
              </Button>
            </span>
          )}
        </div>
      </div>
      {noteId && (
        <AgentAccessDialog
          open={agentAccessOpen}
          onOpenChange={setAgentAccessOpen}
          noteId={noteId}
          connected={Boolean(connected)}
          prepareConnect={prepareConnect}
          stopLiveEditing={connected?.stopLiveEditing}
        />
      )}
      {noteId && connected && (
        <NoteHistoryDialog
          open={historyOpen}
          onOpenChange={setHistoryOpen}
          noteId={noteId}
          epoch={connected.epoch}
          flushForRestore={connected.flushForRestore}
        />
      )}
      {noteId && !connected && (
        <StopSyncDialog open={stopSyncOpen} onOpenChange={setStopSyncOpen} noteId={noteId} />
      )}
      {noteId && (
        <SyncModal
          open={syncModalOpen}
          onOpenChange={setSyncModalOpen}
          noteId={noteId}
        />
      )}

      <Dialog open={authModalOpen} onOpenChange={setAuthModalOpen}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>Sign in to sync</DialogTitle>
          </DialogHeader>
          <DialogBody>
            <DialogDescription>
              Sign in to sync this note to your account and open it on any
              device where you sign in. Signing in also lets you connect a
              coding agent to a note.
            </DialogDescription>
          </DialogBody>
          <DialogFooter>
            <DialogClose>Stay local</DialogClose>
            <DialogAction onAction={goToSignIn}>Sign in</DialogAction>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </React.Fragment>
  );
}
