"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useConvexAuth } from "convex/react";
import { useGoToSignIn } from "@/hooks/use-go-to-sign-in";
import { useNoteExCommands } from "@/hooks/useNoteExCommands";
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
import { toast } from "@/components/sodium/ui/toast";
import AgentAccessDialog, { REOPEN_KEY } from "@/components/agents/agent-access-dialog";
import NoteHistoryDialog, { type RestoreReadiness } from "./note-history-dialog";
import { SYNC_ACTION_LABEL, syncState, VIM_MODE_LABEL, type SyncState } from "@/lib/note-status";
import type { SessionStatus } from "@/lib/collab/session";
import type { UploadStatus } from "@/lib/upload-queue";
import type { VimMode } from "@/lib/vim-mode";

export interface NoteChromeProps {
  lastEdited?: number;
  cloudStatus?: "local" | "synced";
  uploadStatus?: UploadStatus;
  noteId?: string;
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
  /* The latest typing isn't stored on this device. */
  saveFailed?: boolean;
}

/* Everything a note's chrome shows and does, whatever its layout. */
export interface NoteChrome {
  /* Which mode the note is in, named for a screen reader: Vim's, or the preview. Null on a phone, where Vim is off. */
  mode: { name: "Vim mode" | "View"; label: string } | null;
  sync: SyncState & { actionLabel: string | null; run: (() => void) | null };
  saveFailed: boolean;
  lastEdited?: number;
  preview?: { open: boolean; toggle: () => void };
  /* Only connected notes keep changes. */
  openChanges: (() => void) | null;
  openAgentAccess: (() => void) | null;
  /* Whether Vim is on, so the chrome can name the Ex commands. */
  vim: boolean;
  /* The dialogs the actions open; render once. */
  dialogs: ReactNode;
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

/*
 * The note's states and actions, with the dialogs the actions open and the Ex commands that reach them:
 * :changes, :agents and :sync, beside :prev and :w.
 */
export function useNoteChrome({
  lastEdited,
  cloudStatus = "local",
  uploadStatus = "synced",
  noteId,
  connected,
  prepareConnect,
  preview,
  vimMode,
  saveFailed = false,
}: NoteChromeProps): NoteChrome {
  const goToSignIn = useGoToSignIn();
  const { isAuthenticated, isLoading } = useConvexAuth();
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [stopSyncOpen, setStopSyncOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  // Connecting swaps in the collaborative editor, whose chrome mounts connected;
  // it opens with the dialog so the person can go straight on to choosing
  // which agents may use the note.
  const [agentAccessOpen, setAgentAccessOpen] = useState(() => !!connected && !!noteId && reopenRequested(noteId));
  const [historyOpen, setHistoryOpen] = useState(false);

  useEffect(() => {
    if (connected && noteId) clearReopenRequest(noteId);
  }, [connected, noteId]);

  const state = syncState({ connected, cloudStatus, uploadStatus, signedIn: isLoading ? undefined : isAuthenticated });
  const runSync =
    !noteId || !state.action
      ? null
      : state.action === "sign-in"
        ? () => setAuthModalOpen(true)
        : state.action === "sync"
          ? () => setSyncModalOpen(true)
          : () => setStopSyncOpen(true);
  const openChanges = noteId && connected ? () => setHistoryOpen(true) : null;
  const openAgentAccess = noteId ? () => setAgentAccessOpen(true) : null;

  useNoteExCommands(vimMode !== undefined, {
    changes: () => {
      if (openChanges) openChanges();
      else toast("Changes are kept for connected notes. Connect this note from Agent access.");
    },
    agents: () => openAgentAccess?.(),
    sync: () => {
      if (runSync) runSync();
      else if (connected) toast("A connected note syncs as you type.");
    },
  });

  const dialogs = (
    <>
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
      {noteId && !connected && <StopSyncDialog open={stopSyncOpen} onOpenChange={setStopSyncOpen} noteId={noteId} />}
      {noteId && <SyncModal open={syncModalOpen} onOpenChange={setSyncModalOpen} noteId={noteId} />}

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
    </>
  );

  return {
    mode: preview?.open
      ? { name: "View", label: "Preview" }
      : vimMode
        ? { name: "Vim mode", label: VIM_MODE_LABEL[vimMode] }
        : null,
    sync: { ...state, actionLabel: state.action && runSync ? SYNC_ACTION_LABEL[state.action] : null, run: runSync },
    saveFailed,
    lastEdited,
    preview,
    openChanges,
    openAgentAccess,
    vim: vimMode !== undefined,
    dialogs,
  };
}
