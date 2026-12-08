/*
 * What a note's chrome says about it, whatever the chrome looks like: where the text is kept, whether it is saved,
 * and which Vim mode the editor is in. Plain data, so a status line, a menu and a screen reader all say the same.
 */
import type { SessionStatus } from "@/lib/collab/session";
import type { UploadStatus } from "@/lib/upload-queue";
import type { VimMode } from "@/lib/vim-mode";

/* The tones of Sodium's Status mark. */
export type StatusTone = "idle" | "queued" | "running" | "paused" | "ok" | "warn" | "fail";

export interface SyncState {
  /* The accessible name of the status: a connected note reports its connection, an ordinary note its sync. */
  name: "Sync status" | "Connection status";
  label: string;
  tone: StatusTone;
  /* What acting on the status does, by its name in the interface. Connected notes are managed from Agent access. */
  action: "sign-in" | "sync" | "stop-sync" | null;
}

export const SYNC_ACTION_LABEL: Record<NonNullable<SyncState["action"]>, string> = {
  "sign-in": "Sign in to sync",
  sync: "Sync to cloud",
  "stop-sync": "Stop syncing",
};

const UPLOAD_STATUS: Record<UploadStatus, { label: string; tone: StatusTone }> = {
  synced: { label: "Synced", tone: "ok" },
  syncing: { label: "Syncing", tone: "running" },
  waiting: { label: "Waiting to upload", tone: "paused" },
  sign_in: { label: "Sign in to sync", tone: "warn" },
  too_large: { label: "Too long to sync", tone: "warn" },
  storage_full: { label: "Cloud storage full", tone: "warn" },
  invalid: { label: "Can’t sync", tone: "fail" },
};

function connectionState(status: SessionStatus | null): { label: string; tone: StatusTone } {
  switch (status?.connection) {
    case undefined:
    case "connecting":
      return { label: "Connecting…", tone: "running" };
    case "live":
      // A send the server refuses stays pending; the note's alert says why, and the status stops claiming progress.
      if (status.problem) return { label: "Not sent · saved on this device", tone: "warn" };
      return status.pending > 0 ? { label: "Sending…", tone: "running" } : { label: "Live", tone: "ok" };
    case "offline":
      return { label: "Offline · saved on this device", tone: "paused" };
    case "signed_out":
      return { label: "Signed out · saved on this device", tone: "paused" };
    case "deleted":
      return { label: "Deleted", tone: "fail" };
    default:
      return { label: "Not available · saved on this device", tone: "warn" };
  }
}

export interface SyncInput {
  /* Present for a connected note; null until its session reports. */
  connected?: { status: SessionStatus | null };
  cloudStatus: "local" | "synced";
  uploadStatus: UploadStatus;
  /* Undefined while the sign-in state is still loading. */
  signedIn: boolean | undefined;
}

export function syncState({ connected, cloudStatus, uploadStatus, signedIn }: SyncInput): SyncState {
  if (connected) return { name: "Connection status", ...connectionState(connected.status), action: null };
  if (cloudStatus === "local") {
    return {
      name: "Sync status",
      label: "Local only",
      tone: "idle",
      action: signedIn === undefined ? null : signedIn ? "sync" : "sign-in",
    };
  }
  return { name: "Sync status", ...UPLOAD_STATUS[uploadStatus], action: "stop-sync" };
}

export const VIM_MODE_LABEL: Record<VimMode, string> = {
  normal: "Normal",
  insert: "Insert",
  visual: "Visual",
  replace: "Replace",
};
