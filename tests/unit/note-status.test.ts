import { describe, expect, it } from "vitest";
import { syncState } from "../../src/lib/note-status";
import type { SessionStatus } from "../../src/lib/collab/session";

const session = (over: Partial<SessionStatus>): SessionStatus => ({
  connection: "live",
  pending: 0,
  storageError: false,
  problem: null,
  ...over,
});

const ordinary = { cloudStatus: "synced", uploadStatus: "synced", signedIn: true } as const;

describe("syncState", () => {
  it("offers a Local only note the way to sync that fits the sign-in state", () => {
    const local = { cloudStatus: "local", uploadStatus: "synced" } as const;
    expect(syncState({ ...local, signedIn: false })).toEqual({ name: "Sync status", label: "Local only", tone: "idle", action: "sign-in" });
    expect(syncState({ ...local, signedIn: true }).action).toBe("sync");
    // Until the sign-in state is known, the state shows and offers nothing.
    expect(syncState({ ...local, signedIn: undefined }).action).toBeNull();
  });

  it("names every upload state of a Synced note, and offers to stop syncing", () => {
    const labels = (["synced", "syncing", "waiting", "sign_in", "too_large", "storage_full", "invalid"] as const).map(
      (uploadStatus) => syncState({ ...ordinary, uploadStatus }),
    );
    expect(labels.map((state) => state.label)).toEqual([
      "Synced", "Syncing", "Waiting to upload", "Sign in to sync", "Too long to sync", "Cloud storage full", "Can’t sync",
    ]);
    expect(labels.map((state) => state.tone)).toEqual(["ok", "running", "paused", "warn", "warn", "warn", "fail"]);
    expect(labels.every((state) => state.name === "Sync status" && state.action === "stop-sync")).toBe(true);
  });

  it("reports a connected note's connection, with no sync action of its own", () => {
    const connected = (status: SessionStatus | null) => syncState({ ...ordinary, connected: { status } });
    expect(connected(null)).toEqual({ name: "Connection status", label: "Connecting…", tone: "running", action: null });
    expect(connected(session({ connection: "connecting" })).label).toBe("Connecting…");
    expect(connected(session({})).label).toBe("Live");
    expect(connected(session({})).tone).toBe("ok");
    expect(connected(session({ pending: 2 })).label).toBe("Sending…");
    expect(connected(session({ connection: "offline", pending: 2 })).label).toBe("Offline · saved on this device");
    expect(connected(session({ connection: "signed_out" })).label).toBe("Signed out · saved on this device");
    expect(connected(session({ connection: "deleted" })).tone).toBe("fail");
  });

  it("stops claiming progress when the server refuses a connected note's changes", () => {
    const state = syncState({ ...ordinary, connected: { status: session({ pending: 3, problem: "rejected" }) } });
    expect(state.label).toBe("Not sent · saved on this device");
    expect(state.tone).toBe("warn");
  });
});
