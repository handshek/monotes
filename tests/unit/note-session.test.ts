// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDB, LOCAL_OWNER, type NoteContent } from "../../src/lib/local-db";
import { createDraft, readPendingDraft, writePendingDraft } from "../../src/lib/local-drafts";
import { discardEmptyNote, saveNote, startNewNote } from "../../src/lib/local-notes";
import { setCurrentOwner } from "../../src/lib/current-owner";
import { deviceNoteStore, NoteSession } from "../../src/lib/note-session";
import { FakeLocks } from "./fake-locks";

const NOTE = "Note000001";
const row = (content: string, cloudStatus: NoteContent["cloudStatus"] = "local"): NoteContent => ({
  id: NOTE,
  owner: LOCAL_OWNER,
  content,
  updatedAt: 1,
  cloudStatus,
});

async function opened(store = deviceNoteStore) {
  const session = new NoteSession(NOTE, store);
  const close = session.open();
  await vi.waitFor(() => expect(session.getSnapshot().isLoading).toBe(false));
  return { session, close };
}

beforeEach(async () => {
  sessionStorage.clear();
  localStorage.clear();
  await getDB().delete();
  await getDB().open();
});

describe("NoteSession", () => {
  it("shows typing at once and clears the draft once stored", async () => {
    await getDB().notes.put(row("old"));
    const { session, close } = await opened();
    session.setMarkdown("new");
    expect(session.getSnapshot().note?.content).toBe("new");
    expect(session.getSnapshot().isSaving).toBe(true);
    expect(readPendingDraft(NOTE)?.content).toBe("new");
    await vi.waitFor(() => expect(session.getSnapshot().isSaving).toBe(false));
    expect((await getDB().notes.get(NOTE))?.content).toBe("new");
    expect(readPendingDraft(NOTE)).toBeNull();
    close();
  });

  it("reports a missing note as null", async () => {
    const { session, close } = await opened();
    expect(session.getSnapshot().note).toBeNull();
    close();
  });

  it("finishes the save after the note is closed", async () => {
    await getDB().notes.put(row("old"));
    const { session, close } = await opened();
    session.setMarkdown("left behind");
    close();
    await vi.waitFor(async () => expect((await getDB().notes.get(NOTE))?.content).toBe("left behind"));
  });

  it("recovers a draft a reload left in this tab", async () => {
    await getDB().notes.put(row("old"));
    writePendingDraft(createDraft(row("old"), "recovered"));
    const { session, close } = await opened();
    expect(session.getSnapshot().note?.content).toBe("recovered");
    await vi.waitFor(async () => expect((await getDB().notes.get(NOTE))?.content).toBe("recovered"));
    close();
  });

  it("drops a recovered draft older than the row, and reports the replaced text", async () => {
    writePendingDraft({ ...createDraft(row("old"), "stale"), updatedAt: 2, localRevision: { clock: 2, actor: "a" } });
    await getDB().notes.put({ ...row("newer"), updatedAt: 9, localRevision: { clock: 9, actor: "b" } });
    const { session, close } = await opened();
    expect(session.getSnapshot().note?.content).toBe("newer");
    expect(session.getSnapshot().replacedRevision).toEqual({ clock: 2, actor: "a" });
    expect(readPendingDraft(NOTE)).toBeNull();
    close();
  });

  it("drops a recovered draft for a deleted note", async () => {
    writePendingDraft(createDraft(row("old"), "gone"));
    const { session, close } = await opened();
    expect(session.getSnapshot().note).toBeNull();
    expect(readPendingDraft(NOTE)).toBeNull();
    close();
  });

  it("gives way when another tab's newer write lands first", async () => {
    await getDB().notes.put(row("old"));
    const mine = createDraft(row("old"), "mine");
    let release = () => {};
    const blocked = new Promise<void>((resolve) => { release = resolve; });
    const store = { ...deviceNoteStore, save: async () => { await blocked; return saveNote(mine); } };
    const slow = await opened(store);
    slow.session.setMarkdown("mine");
    await saveNote({ ...createDraft(row("old"), "theirs"), updatedAt: Date.now() + 5_000, localRevision: { clock: Date.now() + 5_000, actor: "z" } });
    await vi.waitFor(() => expect(slow.session.getSnapshot().note?.content).toBe("theirs"));
    release();
    expect(slow.session.getSnapshot().replacedRevision).not.toBeNull();
    slow.close();
  });

  it("surfaces a storage failure and keeps the typing visible", async () => {
    await getDB().notes.put(row("old"));
    const { session, close } = await opened({ ...deviceNoteStore, save: () => Promise.reject(new Error("quota")) });
    session.setMarkdown("unsaved");
    await vi.waitFor(() => expect(session.getSnapshot().saveError).toMatch(/aren’t saved/));
    expect(session.getSnapshot().note?.content).toBe("unsaved");
    expect(readPendingDraft(NOTE)?.content).toBe("unsaved");
    await expect(session.saveNow()).rejects.toThrow("quota");
    close();
  });

  it("saveNow says when the note was deleted", async () => {
    await getDB().notes.put(row("old"));
    const { session, close } = await opened();
    session.setMarkdown("typed");
    await getDB().notes.clear();
    await vi.waitFor(() => expect(session.getSnapshot().note).toBeNull());
    await expect(session.saveNow()).rejects.toThrow("unavailable");
    close();
  });
});

describe("leaving an empty note", () => {
  const stored = async () => (await getDB().notes.get(NOTE)) ?? null;
  const settled = () => new Promise((resolve) => setTimeout(resolve, 50));

  beforeEach(() => new FakeLocks().install());
  afterEach(() => FakeLocks.uninstall());

  it("deletes a note left without text", async () => {
    await getDB().notes.put(row(""));
    const { close } = await opened();
    close();
    await vi.waitFor(async () => expect(await stored()).toBeNull());
  });

  it("keeps typing that is still saving when the note is left", async () => {
    await getDB().notes.put(row(""));
    const { session, close } = await opened();
    session.setMarkdown("typed just before leaving");
    close();
    await settled();
    expect((await stored())?.content).toBe("typed just before leaving");
  });

  it("deletes a note whose text was all erased", async () => {
    await getDB().notes.put(row(""));
    const { session, close } = await opened();
    session.setMarkdown("brief");
    session.setMarkdown("");
    close();
    await vi.waitFor(async () => expect(await stored()).toBeNull());
  });

  it("keeps the note while another tab has it open, and saves that tab's typing", async () => {
    await getDB().notes.put(row(""));
    const left = await opened();
    const other = await opened();
    left.close();
    await settled();
    expect((await stored())?.content).toBe("");
    other.session.setMarkdown("typed in the other tab");
    await vi.waitFor(async () => expect((await stored())?.content).toBe("typed in the other tab"));
    other.close();
  });

  it("keeps typing still saving in a tab that leaves as another tab leaves the note empty", async () => {
    await getDB().notes.put(row(""));
    let finish = () => {};
    const blocked = new Promise<void>((resolve) => { finish = resolve; });
    const slowSave = { ...deviceNoteStore, save: async (draft: Parameters<typeof saveNote>[0]) => { await blocked; return saveNote(draft); } };
    const typing = await opened(slowSave);
    const idle = await opened();
    typing.session.setMarkdown("typed in the first tab");
    sessionStorage.clear(); // Each tab has its own; the idle tab can't see this draft.
    typing.close();
    idle.close();
    await settled();
    finish();
    await vi.waitFor(async () => expect((await stored())?.content).toBe("typed in the first tab"));
    await settled();
    expect((await stored())?.content).toBe("typed in the first tab");
  });

  it("brings back a note deleted while empty when a reloaded tab still holds typing for it", async () => {
    await getDB().notes.put(row(""));
    const unsaved = createDraft(row(""), "typed just before a reload");
    const left = await opened();
    left.close();
    await vi.waitFor(async () => expect(await stored()).toBeNull());
    writePendingDraft(unsaved);
    const reloaded = await opened();
    await vi.waitFor(() => expect(reloaded.session.getSnapshot().note?.content).toBe("typed just before a reload"));
    expect(await stored()).toMatchObject({ content: "typed just before a reload", cloudStatus: "local", owner: LOCAL_OWNER });
    expect(readPendingDraft(NOTE)).toBeNull();
    reloaded.close();
  });

  it("lets typing go with a note the person deleted", async () => {
    writePendingDraft(createDraft(row(""), "typed in a deleted note"));
    const session = new NoteSession(NOTE);
    const close = session.open();
    await vi.waitFor(() => expect(session.getSnapshot().note).toBeNull());
    await vi.waitFor(() => expect(readPendingDraft(NOTE)).toBeNull());
    expect(await stored()).toBeNull();
    close();
  });

  it("keeps the note when it is opened again at once, as a remount does", async () => {
    await getDB().notes.put(row(""));
    const first = new NoteSession(NOTE);
    const closeFirst = first.open();
    closeFirst();
    const second = new NoteSession(NOTE);
    const closeSecond = second.open();
    await settled();
    expect((await stored())?.content).toBe("");
    expect(second.getSnapshot().note?.content).toBe("");
    closeSecond();
  });

  it("keeps the note when the save fails", async () => {
    await getDB().notes.put(row(""));
    const { session, close } = await opened({ ...deviceNoteStore, save: () => Promise.reject(new Error("quota")) });
    session.setMarkdown("unsaved");
    close();
    await settled();
    expect(await stored()).not.toBeNull();
    expect(readPendingDraft(NOTE)?.content).toBe("unsaved");
  });

  it("deletes nothing without Web Locks", async () => {
    FakeLocks.uninstall();
    await getDB().notes.put(row(""));
    const { close } = await opened();
    close();
    await settled();
    expect((await stored())?.content).toBe("");
  });
});

describe("a new note before anything is typed", () => {
  const stored = async () => (await getDB().notes.get(NOTE)) ?? null;
  const settled = () => new Promise((resolve) => setTimeout(resolve, 50));

  beforeEach(() => new FakeLocks().install());
  afterEach(() => {
    FakeLocks.uninstall();
    setCurrentOwner(LOCAL_OWNER);
  });

  it("opens empty and saves nothing, even opened twice at once, until the person types", async () => {
    await startNewNote(NOTE);
    const first = new NoteSession(NOTE);
    first.open()();
    const { session, close } = await opened();
    await settled();
    expect(session.getSnapshot().note?.content).toBe("");
    expect(await stored()).toBeNull();

    session.setMarkdown("Shopping");
    await session.saveNow();
    expect(await stored()).toMatchObject({ content: "Shopping", owner: LOCAL_OWNER, cloudStatus: "local" });
    close();
    await settled();
    expect((await stored())?.content).toBe("Shopping");
  });

  it("stops opening once left without typing", async () => {
    await startNewNote(NOTE);
    const { close } = await opened();
    close();
    await settled();
    const again = await opened();
    expect(again.session.getSnapshot().note).toBeNull();
    expect(await stored()).toBeNull();
    again.close();
  });

  it("stays open in another tab when this one leaves, and that tab's typing saves it", async () => {
    await startNewNote(NOTE);
    const left = await opened();
    const other = await opened();
    left.close();
    await settled();
    other.session.setMarkdown("typed in the other tab");
    await vi.waitFor(async () => expect((await stored())?.content).toBe("typed in the other tab"));
    other.close();
  });

  it("keeps typing a reload caught before its first save", async () => {
    await startNewNote(NOTE);
    writePendingDraft(createDraft(row(""), "typed just before a reload"));
    const { session, close } = await opened();
    await vi.waitFor(async () => expect((await stored())?.content).toBe("typed just before a reload"));
    expect(session.getSnapshot().note?.content).toBe("typed just before a reload");
    close();
  });

  it("opens only in the space of the owner who started it", async () => {
    await startNewNote(NOTE);
    setCurrentOwner("user_a");
    const { session, close } = await opened();
    expect(session.getSnapshot().note).toBeNull();
    close();
  });
});

describe("discardEmptyNote", () => {
  it.each([
    ["whitespace", row(" ")],
    ["a Synced note", row("", "synced")],
    ["a connected note", { ...row(""), collab: { epoch: "e1" } }],
    ["another owner's note", { ...row(""), owner: "account-b" }],
  ])("keeps %s", async (_, note) => {
    await getDB().notes.put(note);
    expect(await discardEmptyNote(NOTE)).toBe(false);
    expect(await getDB().notes.get(NOTE)).toBeDefined();
  });

  it("keeps a note with kept text", async () => {
    await getDB().notes.put(row(""));
    await getDB().recoveries.add({ noteId: NOTE, text: "set aside", reason: "cloud_version", createdAt: 1 });
    expect(await discardEmptyNote(NOTE)).toBe(false);
  });

  it("keeps a note waiting to upload", async () => {
    await getDB().notes.put(row(""));
    await getDB().pendingUploads.put({ noteId: NOTE, clock: 2 });
    expect(await discardEmptyNote(NOTE)).toBe(false);
  });

  it("keeps a note this tab still has typing for", async () => {
    await getDB().notes.put(row(""));
    writePendingDraft(createDraft(row(""), "not stored yet"));
    expect(await discardEmptyNote(NOTE)).toBe(false);
  });

  it("deletes an empty Local only note", async () => {
    await getDB().notes.put(row(""));
    expect(await discardEmptyNote(NOTE)).toBe(true);
    expect(await getDB().notes.get(NOTE)).toBeUndefined();
  });
});
