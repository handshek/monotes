import { liveQuery } from "dexie";
import { getDB, type NoteContent, type PendingUpload } from "@/lib/local-db";
import { becomeLocalOnly, becomeSyncedAgain, pullCloudText, recordUpload, resolveConflict } from "@/lib/local-notes";
import type { NoteCloud, UploadResult } from "@/lib/note-cloud";

export interface UploadTiming {
  debounceMs: number;
  retryBaseMs: number;
  retryMaxMs: number;
}

const TIMING: UploadTiming = { debounceMs: 3_000, retryBaseMs: 5_000, retryMaxMs: 60_000 };

/* Uploads the server refused for a reason retrying can't fix; a new edit tries again. */
export type UploadRefusal = Extract<UploadResult["status"], "too_large" | "storage_full" | "invalid">;

const REFUSAL_MESSAGES: Record<UploadRefusal, string> = {
  too_large: "This note is over 200,000 characters. Shorten it to sync.",
  storage_full: "Your cloud storage is full, so this note stays on this device.",
  invalid: "This note can’t be synced.",
};

class UploadRefused extends Error {
  constructor(readonly reason: UploadRefusal) {
    super(REFUSAL_MESSAGES[reason]);
  }
}

/* Where a Synced note's text stands. Synced only when the cloud holds this text. */
export type UploadStatus = "synced" | "syncing" | "waiting" | "sign_in" | UploadRefusal;

/*
 * Runs a task while holding a note's lock. Resolves false if another tab
 * holds it, or with `wait`, waits for that tab to finish.
 */
export type NoteLock = (noteId: string, task: () => Promise<void>, options?: { wait?: boolean }) => Promise<boolean>;

const browserLock: NoteLock = async (noteId, task, options) => {
  if (!navigator.locks) {
    await task();
    return true;
  }
  return navigator.locks.request(`monotes-upload:${noteId}`, { ifAvailable: !options?.wait }, async (lock) => {
    if (!lock) return false;
    await task();
    return true;
  });
};

const isSyncedRow = (note: NoteContent | undefined): note is NoteContent =>
  !!note && !note.collab && note.cloudStatus !== "local";

const NOT_THEIRS = "This note belongs to someone else on this device";

/*
 * Uploads every Synced note with text the cloud lacks, whichever note is open
 * and however the person left it. The work is driven by the durable markers
 * in `pendingUploads`, so it survives reloads and reaches other tabs. Nothing
 * waits on it.
 */
export class UploadQueue {
  private timers = new Map<string, ReturnType<typeof setTimeout>>();
  private seen = new Map<string, number>();
  private failures = new Map<string, number>();
  private refused = new Map<string, UploadRefusal>();
  private running = new Set<string>();
  private urgent = new Set<string>();
  // Requests from the open note that arrived before the session was confirmed.
  private awaitingAccount = new Map<string, () => void>();
  private account: string | null = null;
  private listeners = new Set<() => void>();
  private started = false;
  private loaded = false;
  private timing: UploadTiming;

  constructor(
    private cloud: NoteCloud,
    options: {
      timing?: Partial<UploadTiming>;
      lock?: NoteLock;
      isOnline?: () => boolean;
      /* A note this device thought was Synced turned out to be deleted from the cloud. */
      onDeletedElsewhere?: (note: NoteContent) => void;
    } = {},
  ) {
    this.timing = { ...TIMING, ...options.timing };
    this.lock = options.lock ?? browserLock;
    this.isOnline = options.isOnline ?? (() => navigator.onLine);
    this.onDeletedElsewhere = options.onDeletedElsewhere ?? (() => {});
  }

  private lock: NoteLock;
  private isOnline: () => boolean;
  private onDeletedElsewhere: (note: NoteContent) => void;
  // Notes this device is deleting from the cloud, whose deletion mustn't read as one from elsewhere.
  private deleting = new Set<string>();

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  statusOf = (noteId: string): UploadStatus => {
    if (!this.seen.has(noteId)) return "synced";
    const refusal = this.refused.get(noteId);
    if (refusal) return refusal;
    if (!this.isOnline() || this.failures.has(noteId)) return "waiting";
    return this.account ? "syncing" : "sign_in";
  };

  start() {
    this.started = true;
    const subscription = liveQuery(() => getDB().pendingUploads.toArray()).subscribe({
      next: this.onMarkers,
      // A failed read is retried by the next write or reconnect.
      error: () => {},
    });
    window.addEventListener("online", this.runAll);
    window.addEventListener("offline", this.publish);
    return () => {
      this.started = false;
      this.loaded = false;
      subscription.unsubscribe();
      window.removeEventListener("online", this.runAll);
      window.removeEventListener("offline", this.publish);
      for (const timer of this.timers.values()) clearTimeout(timer);
      this.timers.clear();
      this.seen.clear();
    };
  }

  /*
   * The account the session is confirmed to be, while it is also the current
   * owner, and otherwise null. Only that account's notes upload; everything
   * else waits, so a note never lands in another account.
   */
  setAccount(account: string | null) {
    if (this.account === account) return;
    this.account = account;
    this.publish();
    if (!account) return;
    this.runAll();
    const waiting = [...this.awaitingAccount.values()];
    this.awaitingAccount.clear();
    for (const request of waiting) request();
  }

  /* Send a note's marked text without waiting for the debounce. */
  uploadNow(noteId: string) {
    // The marker's own notification follows this call and mustn't debounce it.
    this.urgent.add(noteId);
    this.schedule(noteId, 0);
  }

  /* The explicit first upload. If it fails the note stays Local only. */
  async syncToCloud(noteId: string) {
    const note = await getDB().notes.get(noteId);
    if (!note) throw new Error("This note isn’t on this device");
    if (note.owner !== this.account) throw new Error(NOT_THEIRS);
    await this.apply(note, await this.cloud.upload(note, { baseRevision: note.cloudRevision ?? null, explicit: true }));
  }

  /*
   * Stop syncing: the note stays on this device as Local only and its cloud
   * copy is deleted. Any upload waiting for it is dropped, and one already in
   * flight finishes first. If the cloud copy can't be deleted, the note is
   * Synced again and nothing typed meanwhile is lost.
   */
  async stopSyncing(noteId: string) {
    const db = getDB();
    const note = await db.notes.get(noteId);
    if (!isSyncedRow(note)) return;
    if (!this.account) throw new Error("Sign in to stop syncing this note");
    if (note.owner !== this.account) throw new Error(NOT_THEIRS);
    if (!this.isOnline()) throw new Error("Connect to the internet to remove the cloud copy");
    let problem: string | undefined;
    await this.lock(noteId, async () => {
      clearTimeout(this.timers.get(noteId));
      this.timers.delete(noteId);
      const before = await db.notes.get(noteId);
      const hadPendingUpload = !!(await db.pendingUploads.get(noteId));
      // Local only first, so the deletion reaching this device's open note
      // doesn't read as one made on another device.
      if (!before || !(await becomeLocalOnly(noteId))) return;
      try {
        const result = await this.cloud.remove(noteId);
        if (result === "removed") return;
        problem = result === "connected"
          ? "This note was connected for agents on another device, so its cloud copy stays. Open it again to see the connected note."
          : "Sign in to stop syncing this note";
      } catch {
        problem = "Couldn’t remove the cloud copy. The note is still Synced; try again.";
      }
      await becomeSyncedAgain(before, hadPendingUpload);
    }, { wait: true });
    if (problem === undefined) return;
    // Its timer was cleared above, and the marker may come back unchanged.
    // Scheduled once the lock is free, or the upload would find it held and back off.
    this.uploadNow(noteId);
    throw new Error(problem);
  }

  /* The open note's cloud copy moved on. Bring it here, or let an upload settle it. */
  async pull(noteId: string) {
    if (!this.account) {
      this.awaitingAccount.set(noteId, () => void this.pull(noteId));
      return;
    }
    try {
      await this.lock(noteId, async () => {
        const db = getDB();
        const note = await db.notes.get(noteId);
        if (!isSyncedRow(note) || note.owner !== this.account) return;
        if (await db.pendingUploads.get(noteId)) {
          this.uploadNow(noteId);
          return;
        }
        const cloud = await this.cloud.fetch(noteId);
        if (!cloud) return;
        if (note.cloudRevision === undefined) await resolveConflict(noteId, cloud);
        else await pullCloudText(noteId, cloud);
      });
    } catch {
      // The note stays as it is; the next change to the cloud copy tries again.
    }
  }

  /* The open note's cloud copy was deleted on another device. */
  async deletedInCloud(noteId: string) {
    if (!this.account) {
      this.awaitingAccount.set(noteId, () => void this.deletedInCloud(noteId));
      return;
    }
    const note = await getDB().notes.get(noteId);
    if (!isSyncedRow(note) || note.owner !== this.account) return;
    await this.becomeLocalOnly(note);
  }

  /*
   * Delete a note from the cloud from this device. While `remove` runs, the
   * cloud reporting the note deleted is this deletion, so the note neither
   * becomes Local only nor announces a deletion from elsewhere.
   */
  async deleteFromCloud<T>(noteId: string, remove: () => Promise<T>): Promise<T> {
    this.deleting.add(noteId);
    try {
      return await remove();
    } finally {
      this.deleting.delete(noteId);
    }
  }

  private async becomeLocalOnly(note: NoteContent) {
    if (this.deleting.has(note.id)) return;
    if (await becomeLocalOnly(note.id)) this.onDeletedElsewhere(note);
  }

  private onMarkers = (markers: PendingUpload[]) => {
    const present = new Set(markers.map((marker) => marker.noteId));
    for (const noteId of this.seen.keys()) {
      if (!present.has(noteId)) {
        this.seen.delete(noteId);
        this.failures.delete(noteId);
        this.refused.delete(noteId);
      }
    }
    for (const { noteId, clock } of markers) {
      if (this.seen.get(noteId) === clock) continue;
      this.seen.set(noteId, clock);
      this.failures.delete(noteId);
      this.refused.delete(noteId);
      this.schedule(noteId, this.loaded && !this.urgent.has(noteId) ? this.timing.debounceMs : 0);
    }
    this.loaded = true;
    this.publish();
  };

  private runAll = () => {
    for (const noteId of this.seen.keys()) {
      this.failures.delete(noteId);
      this.refused.delete(noteId);
      this.schedule(noteId, 0);
    }
    this.publish();
  };

  private publish = () => {
    for (const listener of this.listeners) listener();
  };

  private schedule(noteId: string, delayMs: number) {
    if (!this.started) return;
    clearTimeout(this.timers.get(noteId));
    this.timers.set(noteId, setTimeout(() => {
      this.timers.delete(noteId);
      void this.run(noteId);
    }, delayMs));
  }

  private async run(noteId: string) {
    this.urgent.delete(noteId);
    // Reconnecting or signing in calls runAll, so nothing is lost by stopping.
    if (!this.account || !this.isOnline() || this.running.has(noteId)) return;
    this.running.add(noteId);
    let delayMs: number | null = null;
    try {
      let waiting = false;
      const ran = await this.lock(noteId, async () => { waiting = await this.uploadMarked(noteId); });
      if (this.failures.delete(noteId)) this.publish();
      if (!ran || (!waiting && (await getDB().pendingUploads.get(noteId)))) delayMs = this.timing.debounceMs;
    } catch (error) {
      if (error instanceof UploadRefused) {
        // The marker stays, so the next edit (a shorter note) is sent again.
        this.refused.set(noteId, error.reason);
        this.publish();
        return;
      }
      const failures = (this.failures.get(noteId) ?? 0) + 1;
      this.failures.set(noteId, failures);
      delayMs = Math.min(this.timing.retryBaseMs * 2 ** (failures - 1), this.timing.retryMaxMs);
      this.publish();
    } finally {
      this.running.delete(noteId);
    }
    if (delayMs !== null) this.schedule(noteId, delayMs);
  }

  /* Resolves true if the note must wait for its owner to come back. */
  private async uploadMarked(noteId: string) {
    const db = getDB();
    if (!(await db.pendingUploads.get(noteId))) return false;
    const note = await db.notes.get(noteId);
    if (!isSyncedRow(note)) {
      await db.pendingUploads.delete(noteId);
      return false;
    }
    if (note.owner !== this.account) return true;
    await this.apply(note, await this.cloud.upload(note, { baseRevision: note.cloudRevision ?? null }));
    return false;
  }

  private async apply(note: NoteContent, result: UploadResult) {
    switch (result.status) {
      case "ok":
        await recordUpload(note, result.revision);
        return;
      case "conflict":
        await resolveConflict(note.id, result.cloud);
        return;
      case "deleted":
        await this.becomeLocalOnly(note);
        return;
      case "connected":
        // Opening the note switches it over and keeps any differing text aside.
        await getDB().pendingUploads.delete(note.id);
        if (note.cloudStatus === "local") throw new Error("This note is connected for agents in your account");
        return;
      case "signed_out":
        throw new Error("Sign in to sync this note");
      default:
        throw new UploadRefused(result.status);
    }
  }
}
