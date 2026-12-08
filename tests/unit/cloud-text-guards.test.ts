// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { getDB, type NoteContent } from "../../src/lib/local-db";
import { becomeLocalOnly, pullCloudText, recordUpload, resolveConflict } from "../../src/lib/local-notes";

const NOTE = "Note000001";
const note = (patch: Partial<NoteContent> = {}): NoteContent => ({
  id: NOTE,
  owner: "user_a",
  content: "on this device",
  updatedAt: 10,
  cloudStatus: "synced",
  cloudRevision: 1,
  ...patch,
});
const connected = { epoch: "epoch-1" } as unknown as NonNullable<NoteContent["collab"]>;
const cloud = (content: string, revision = 2, updatedAt = 20) => ({ content, revision, updatedAt });
const stored = () => getDB().notes.get(NOTE);

beforeEach(async () => {
  await getDB().delete();
  await getDB().open();
});

describe("cloud text never lands where it doesn't belong", () => {
  it("leaves a Local only note's text alone when the cloud moves on", async () => {
    await getDB().notes.put(note({ cloudStatus: "local", cloudRevision: undefined }));
    await pullCloudText(NOTE, cloud("from the cloud"));
    expect(await stored()).toMatchObject({ content: "on this device", cloudStatus: "local" });
  });

  it("leaves a connected note to collaboration, and keeps it connected", async () => {
    await getDB().notes.put(note({ collab: connected }));
    await pullCloudText(NOTE, cloud("from the cloud"));
    await resolveConflict(NOTE, cloud("from the cloud"));
    expect(await becomeLocalOnly(NOTE)).toBe(false);
    expect(await stored()).toMatchObject({ content: "on this device", cloudStatus: "synced", collab: connected });
    expect(await getDB().recoveries.count()).toBe(0);
  });

  it("sets nothing aside for blank device text the newer cloud text replaces on first contact", async () => {
    await getDB().notes.put(note({ content: "  \n", cloudRevision: undefined }));
    await resolveConflict(NOTE, cloud("from the cloud", 3, 99));
    expect(await stored()).toMatchObject({ content: "from the cloud", cloudRevision: 3 });
    expect(await getDB().recoveries.count()).toBe(0);
  });
});

describe("an upload that finishes after the note was deleted", () => {
  it("doesn't bring the note back or leave it waiting to upload", async () => {
    const uploaded = note();
    await getDB().pendingUploads.put({ noteId: NOTE, clock: 10 });
    await recordUpload(uploaded, 4);
    expect(await stored()).toBeUndefined();
    expect(await getDB().pendingUploads.count()).toBe(0);
  });
});
