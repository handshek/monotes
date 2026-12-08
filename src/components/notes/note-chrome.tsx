"use client";

import { noteFocusTarget } from "@/lib/editor-focus";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useConvexAuth } from "convex/react";
import { useGoToSignIn } from "@/hooks/use-go-to-sign-in";
import { useNoteExCommands } from "@/hooks/useNoteExCommands";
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
import { REOPEN_KEY } from "@/lib/agent-access-reopen";
import type { RestoreReadiness } from "./note-history-dialog";
import { useIdle } from "@/hooks/use-idle";
import { noteShortcut, publishNoteActions, type NoteAction } from "@/lib/note-actions";
import { SYNC_ACTION_LABEL, syncState, VIM_MODE_LABEL, type SyncState } from "@/lib/note-status";
import type { SessionStatus } from "@/lib/collab/session";
import type { UploadStatus } from "@/lib/upload-queue";
import type { VimMode } from "@/lib/vim-mode";

// The dialogs load once the page is idle, or at once when one opens: a note is editable before their code arrives.
// Each mounts closed, so it still animates in the first time it opens.
const AgentAccessDialog = dynamic(() => import("@/components/agents/agent-access-dialog"), { ssr: false });
const NoteHistoryDialog = dynamic(() => import("./note-history-dialog"), { ssr: false });
const StopSyncDialog = dynamic(() => import("./stop-sync-dialog"), { ssr: false });
const SyncModal = dynamic(() => import("./sync-modal"), { ssr: false });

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
  sync: SyncState;
  saveFailed: boolean;
  lastEdited?: number;
  /* The actions this note offers now, in the order a row of buttons shows them. */
  actions: NoteAction[];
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

const OPEN_DIALOG = ':is([role="dialog"], [role="alertdialog"]):is([data-state="open"], [data-open]):not([data-sidebar="sidebar"])';

/*
 * The note's states and actions, with the dialogs the actions open. Every action has three ways in that no layout
 * has to provide: a Cmd/Ctrl+Alt shortcut, an Ex command (:prev, :changes, :agents, :sync) and a row in the
 * Cmd/Ctrl+K palette.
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
  const idle = useIdle();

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

  // An action that doesn't apply to this note says why, however it was asked for.
  const commands = {
    changes: () => {
      if (openChanges) openChanges();
      else toast("Changes are kept for connected notes. Connect this note from Agent access.");
    },
    agents: () => openAgentAccess?.(),
    sync: () => {
      if (runSync) runSync();
      else if (connected) toast("A connected note syncs as you type.");
    },
  };
  useNoteExCommands(vimMode !== undefined, commands);

  // The shortcuts work from anywhere on the page, the preview included. The preview's own is in useNotePreview.
  const latest = useRef(commands);
  useEffect(() => {
    latest.current = commands;
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.isComposing || event.defaultPrevented || event.repeat) return;
      const id = noteShortcut(event);
      if (!id || id === "preview" || document.querySelector(OPEN_DIALOG)) return;
      event.preventDefault();
      latest.current[id]();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const syncLabel = state.action && runSync ? SYNC_ACTION_LABEL[state.action] : null;
  const actions: NoteAction[] = [];
  if (preview) {
    actions.push({ id: "preview", label: preview.open ? "Back to editing" : "Preview Markdown", run: preview.toggle, pressed: preview.open });
  }
  if (openChanges) actions.push({ id: "changes", label: "Show changes", run: openChanges });
  if (openAgentAccess) actions.push({ id: "agents", label: "Open Agent access", run: openAgentAccess });
  if (runSync && syncLabel) actions.push({ id: "sync", label: syncLabel, run: runSync });

  // The palette lists what the open note offers. Only the labels change what it shows; the handlers are read fresh.
  const actionsRef = useRef(actions);
  useEffect(() => {
    actionsRef.current = actions;
  });
  const listed = actions.map((action) => `${action.id}:${action.label}`).join("|");
  const published = useMemo(
    () =>
      listed.split("|").filter(Boolean).map((entry): NoteAction => {
        const [id, label] = entry.split(":") as [NoteAction["id"], string];
        return { id, label, run: () => actionsRef.current.find((action) => action.id === id)?.run() };
      }),
    [listed],
  );
  useEffect(() => {
    publishNoteActions(published);
    return () => publishNoteActions([]);
  }, [published]);

  const dialogs = (
    <>
      {noteId && (idle || agentAccessOpen) && (
        <AgentAccessDialog
          open={agentAccessOpen}
          onOpenChange={setAgentAccessOpen}
          noteId={noteId}
          connected={Boolean(connected)}
          prepareConnect={prepareConnect}
          stopLiveEditing={connected?.stopLiveEditing}
        />
      )}
      {noteId && connected && (idle || historyOpen) && (
        <NoteHistoryDialog
          open={historyOpen}
          onOpenChange={setHistoryOpen}
          noteId={noteId}
          epoch={connected.epoch}
          flushForRestore={connected.flushForRestore}
        />
      )}
      {noteId && !connected && (idle || stopSyncOpen) && (
        <StopSyncDialog open={stopSyncOpen} onOpenChange={setStopSyncOpen} noteId={noteId} />
      )}
      {noteId && (idle || syncModalOpen) && <SyncModal open={syncModalOpen} onOpenChange={setSyncModalOpen} noteId={noteId} />}

      <Dialog open={authModalOpen} onOpenChange={setAuthModalOpen}>
        <DialogContent size="sm" finalFocus={noteFocusTarget}>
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
    sync: state,
    saveFailed,
    lastEdited,
    actions,
    dialogs,
  };
}
