import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../../convex/_generated/api";
import { convexNoteCloud, type NoteCloud } from "../../src/lib/note-cloud";
import { enableNote, setup, signIn, TestClient, type Owner } from "./backend-helpers";
import { MemoryCloud } from "./memory-cloud";
import { MAX_NOTE_CHARS } from "../../convex/lib/collabCore";
import { MAX_ACCOUNT_CHARS } from "../../convex/lib/usage";

// Stop syncing schedules the cloud copy's erasure; keep it queued so it can't
// run after a test's backend is gone.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
});
afterEach(() => {
  vi.useRealTimers();
});

const NOTE = "Note000001";
const note = (content: string, updatedAt = 1) => ({ id: NOTE, content, updatedAt });
const background = { baseRevision: null };

interface Harness {
  cloud: NoteCloud;
  signedOutCloud: () => NoteCloud;
  read(noteId: string): Promise<string | null>;
  remove(noteId: string): Promise<void>;
  connect(noteId: string, text: string): Promise<void>;
  /* Bring the account to its storage quota. */
  fillStorage(): Promise<void>;
}

async function memoryHarness(): Promise<Harness> {
  const cloud = new MemoryCloud();
  return {
    cloud,
    signedOutCloud() {
      const out = new MemoryCloud();
      out.signedOut = true;
      return out;
    },
    read: async (noteId) => (cloud.rows.get(noteId)?.deleted ? null : (cloud.rows.get(noteId)?.content ?? null)),
    remove: async (noteId) => { cloud.rows.get(noteId)!.deleted = true; },
    connect: async (noteId, text) => {
      cloud.rows.set(noteId, { content: text, updatedAt: 1, revision: 0, connected: true });
    },
    fillStorage: async () => { cloud.storageFull = true; },
  };
}

async function convexHarness(): Promise<Harness> {
  const t = setup();
  const { as, userId } = await signIn(t);
  const client = (who: typeof t | typeof as) =>
    ({ mutation: who.mutation, query: who.query }) as unknown as Parameters<typeof convexNoteCloud>[0];
  return {
    cloud: convexNoteCloud(client(as)),
    signedOutCloud: () => convexNoteCloud(client(t)),
    read: async (noteId) => {
      const row = await t.run((ctx) =>
        ctx.db.query("notes").withIndex("by_user_and_noteId", (q) => q.eq("userId", userId).eq("noteId", noteId)).first(),
      );
      return row && !row.deletedAt ? row.content : null;
    },
    remove: async (noteId) => { await as.mutation(api.collab.deleteCloudNote, { noteId }); },
    connect: async (noteId, text) => { await enableNote(as, noteId, text); },
    fillStorage: async () => {
      // Count the account's notes first, then top its characters up to the quota.
      await as.mutation(api.notes.uploadNote, { noteId: "Fill000001", content: "x", updatedAt: 1, baseRevision: null });
      await t.run(async (ctx) => {
        const usage = await ctx.db.query("accountUsage").withIndex("by_user", (q) => q.eq("userId", userId)).unique();
        await ctx.db.patch(usage!._id, { chars: MAX_ACCOUNT_CHARS });
      });
    },
  };
}

/* The tests trust MemoryCloud only as far as it behaves like the real functions. */
describe.each([
  ["memory", memoryHarness],
  ["convex", convexHarness],
])("note cloud contract: %s", (_name, harness) => {
  it("creates a note on first upload", async () => {
    const { cloud, read } = await harness();
    expect(await cloud.upload(note("first"), background)).toEqual({ status: "ok", revision: 1 });
    expect(await read(NOTE)).toBe("first");
  });

  it("accepts text edited from the latest revision", async () => {
    const { cloud, read } = await harness();
    await cloud.upload(note("first"), background);
    expect(await cloud.upload(note("second", 2), { baseRevision: 1 })).toEqual({ status: "ok", revision: 2 });
    expect(await read(NOTE)).toBe("second");
  });

  it("refuses text edited from an older revision and returns the cloud text", async () => {
    const { cloud, read } = await harness();
    await cloud.upload(note("first", 7), background);
    await cloud.upload(note("second", 8), { baseRevision: 1 });
    expect(await cloud.upload(note("stale"), { baseRevision: 1 })).toEqual({
      status: "conflict",
      cloud: { content: "second", updatedAt: 8, revision: 2 },
    });
    expect(await read(NOTE)).toBe("second");
  });

  it("refuses differing text before first contact", async () => {
    const { cloud } = await harness();
    await cloud.upload(note("first", 7), background);
    expect((await cloud.upload(note("other"), background)).status).toBe("conflict");
  });

  it("accepts matching text without a new revision", async () => {
    const { cloud } = await harness();
    await cloud.upload(note("same"), background);
    expect(await cloud.upload(note("same"), background)).toEqual({ status: "ok", revision: 1 });
  });

  it("never brings a deleted note back from a background upload", async () => {
    const { cloud, read, remove } = await harness();
    await cloud.upload(note("first"), background);
    await remove(NOTE);
    expect(await cloud.upload(note("edited"), { baseRevision: 1 })).toEqual({ status: "deleted" });
    expect(await read(NOTE)).toBeNull();
  });

  it("brings a deleted note back on an explicit sync", async () => {
    const { cloud, read, remove } = await harness();
    await cloud.upload(note("first"), background);
    await remove(NOTE);
    expect(await cloud.upload(note("back"), { baseRevision: null, explicit: true })).toEqual({ status: "ok", revision: 2 });
    expect(await read(NOTE)).toBe("back");
  });

  it("refuses a connected note", async () => {
    const { cloud, connect } = await harness();
    await connect(NOTE, "shared");
    expect(await cloud.upload(note("whole note"), background)).toEqual({ status: "connected" });
  });

  it("refuses a note over the connected-note length limit, new or existing, without writing", async () => {
    const { cloud, read } = await harness();
    const tooLong = "a".repeat(MAX_NOTE_CHARS + 1);
    expect(await cloud.upload(note(tooLong), background)).toEqual({ status: "too_large" });
    expect(await read(NOTE)).toBeNull();
    await cloud.upload(note("first"), background);
    expect(await cloud.upload(note(tooLong), { baseRevision: 1 })).toEqual({ status: "too_large" });
    expect(await read(NOTE)).toBe("first");
    const longest = "a".repeat(MAX_NOTE_CHARS);
    expect(await cloud.upload(note(longest), { baseRevision: 1 })).toEqual({ status: "ok", revision: 2 });
  });

  it("refuses a note id that no device would generate", async () => {
    const { cloud, read } = await harness();
    for (const id of ["short", "Note00000001", "Note/00001", ""]) {
      expect(await cloud.upload({ id, content: "text", updatedAt: 1 }, background)).toEqual({ status: "invalid" });
      expect(await read(id)).toBeNull();
    }
  });

  it("refuses an upload that would grow a full account, but accepts one that shrinks a note", async () => {
    const { cloud, read, fillStorage } = await harness();
    await cloud.upload(note("first draft"), background);
    await fillStorage();
    expect(await cloud.upload({ id: "Note000002", content: "new", updatedAt: 1 }, background)).toEqual({ status: "storage_full" });
    expect(await read("Note000002")).toBeNull();
    expect(await cloud.upload(note("first draft, longer"), { baseRevision: 1 })).toEqual({ status: "storage_full" });
    expect(await cloud.upload(note("first"), { baseRevision: 1 })).toEqual({ status: "ok", revision: 2 });
    expect(await read(NOTE)).toBe("first");
  });

  it("reports a signed-out session", async () => {
    const { signedOutCloud } = await harness();
    expect(await signedOutCloud().upload(note("text"), background)).toEqual({ status: "signed_out" });
  });

  it("fetches the cloud text and revision", async () => {
    const { cloud } = await harness();
    await cloud.upload(note("first", 7), background);
    expect(await cloud.fetch(NOTE)).toEqual({ content: "first", updatedAt: 7, revision: 1 });
  });

  it("fetches nothing for a missing, deleted or connected note", async () => {
    const { cloud, remove, connect } = await harness();
    expect(await cloud.fetch(NOTE)).toBeNull();
    await cloud.upload(note("first"), background);
    await remove(NOTE);
    expect(await cloud.fetch(NOTE)).toBeNull();
    await connect("Note000002", "shared");
    expect(await cloud.fetch("Note000002")).toBeNull();
  });

  describe("remove, for Stop syncing", () => {
    it("deletes the cloud copy, and a later background upload is refused as deleted", async () => {
      const { cloud, read } = await harness();
      await cloud.upload(note("first"), background);
      expect(await cloud.remove(NOTE)).toBe("removed");
      expect(await read(NOTE)).toBeNull();
      expect(await cloud.listNotes()).toEqual([]);
      expect(await cloud.upload(note("from another device"), { baseRevision: 1 })).toEqual({ status: "deleted" });
    });

    it("lets an explicit sync bring the note back afterwards", async () => {
      const { cloud, read } = await harness();
      await cloud.upload(note("first"), background);
      await cloud.remove(NOTE);
      expect((await cloud.upload(note("again"), { baseRevision: null, explicit: true })).status).toBe("ok");
      expect(await read(NOTE)).toBe("again");
    });

    it("treats a missing note as removed", async () => {
      const { cloud } = await harness();
      expect(await cloud.remove(NOTE)).toBe("removed");
    });

    it("leaves a note connected for agents alone", async () => {
      const { cloud, connect } = await harness();
      await connect(NOTE, "shared");
      expect(await cloud.remove(NOTE)).toBe("connected");
      expect(await cloud.upload(note("whole note"), background)).toEqual({ status: "connected" });
    });

    it("reports a signed-out session", async () => {
      const { cloud, signedOutCloud } = await harness();
      await cloud.upload(note("first"), background);
      expect(await signedOutCloud().remove(NOTE)).toBe("signed_out");
    });
  });

  it("lists the notes it holds, newest first, each with only the start of its text", async () => {
    const { cloud } = await harness();
    const long = `# Trip\n\n${"word ".repeat(200)}SECRET-TAIL`;
    await cloud.upload(note("  older note  ", 1), background);
    await cloud.upload({ id: "Note000002", content: long, updatedAt: 2 }, background);
    const listed = await cloud.listNotes();
    expect(listed).toEqual([
      { noteId: "Note000002", head: long.slice(0, 300), words: 203, updatedAt: 2 },
      { noteId: NOTE, head: "older note", words: 2, updatedAt: 1 },
    ]);
    expect(JSON.stringify(listed)).not.toContain("SECRET-TAIL");
  });

  it("lists a note's latest text, and stops listing it once deleted", async () => {
    const { cloud, remove } = await harness();
    await cloud.upload(note("first"), background);
    await cloud.upload(note("second draft", 5), { baseRevision: 1 });
    expect(await cloud.listNotes()).toEqual([{ noteId: NOTE, head: "second draft", words: 2, updatedAt: 5 }]);
    await remove(NOTE);
    expect(await cloud.listNotes()).toEqual([]);
    await cloud.upload(note("back", 6), { baseRevision: null, explicit: true });
    expect(await cloud.listNotes()).toEqual([{ noteId: NOTE, head: "back", words: 1, updatedAt: 6 }]);
  });

  it("lists connected notes", async () => {
    const { cloud, connect } = await harness();
    await connect("Note000002", "shared with an agent");
    expect((await cloud.listNotes()).map(({ noteId, head }) => ({ noteId, head }))).toEqual([
      { noteId: "Note000002", head: "shared with an agent" },
    ]);
  });

  it("lists nothing for a signed-out session", async () => {
    const { signedOutCloud } = await harness();
    expect(await signedOutCloud().listNotes()).toEqual([]);
  });
});

describe("openInfo", () => {
  it("treats a row from before revisions as revision 0", async () => {
    const t = setup();
    const { as, userId } = await signIn(t);
    await t.run((ctx) => ctx.db.insert("notes", { userId, noteId: NOTE, content: "legacy", updatedAt: 1 }));
    expect(await as.query(api.collab.openInfo, { noteId: NOTE })).toMatchObject({ revision: 0 });
    const cloud = convexNoteCloud({ mutation: as.mutation, query: as.query } as unknown as Parameters<typeof convexNoteCloud>[0]);
    expect(await cloud.upload(note("edited", 2), { baseRevision: 0 })).toEqual({ status: "ok", revision: 1 });
  });

  it("keeps openInfo free of note text", async () => {
    const { as } = await signIn(setup());
    await as.mutation(api.notes.uploadNote, { noteId: NOTE, content: "private", updatedAt: 1, baseRevision: null });
    expect(JSON.stringify(await as.query(api.collab.openInfo, { noteId: NOTE }))).not.toContain("private");
  });
});

describe("account note list", () => {
  const upload = (as: Owner, noteId: string, content: string, updatedAt: number) =>
    as.mutation(api.notes.uploadNote, { noteId, content, updatedAt, baseRevision: null });
  const heads = async (as: Owner) =>
    (await as.query(api.notes.listUserNotes, {}))?.notes.map(({ noteId, head }) => [noteId, head]);

  it("lists only the signed-in account's notes, and nothing when signed out", async () => {
    const t = setup();
    const first = await signIn(t, "First");
    const second = await signIn(t, "Second");
    await upload(first.as, NOTE, "first account", 1);
    expect(await first.as.query(api.notes.listUserNotes, {})).toMatchObject({ account: first.userId });
    expect(await second.as.query(api.notes.listUserNotes, {})).toEqual({ account: second.userId, notes: [] });
    expect(await t.query(api.notes.listUserNotes, {})).toBeNull();
  });

  it("follows every kind of write to a note", async () => {
    const { as } = await signIn(setup());
    // Whole-note uploads, first and following.
    await upload(as, NOTE, "old tab", 1);
    await as.mutation(api.notes.uploadNote, { noteId: NOTE, content: "old tab again", updatedAt: 2, baseRevision: 1 });
    expect(await heads(as)).toEqual([[NOTE, "old tab again"]]);

    // Connecting a note, then editing it live.
    const { epoch } = await enableNote(as, "Note000002", "connected");
    const client = new TestClient(as, "Note000002", epoch, "c_tab_one_0001", "connected");
    const edit = client.change({ from: 9, insert: " and edited" });
    expect((await client.push([edit])).status).toBe("ok");
    expect(await heads(as)).toEqual([
      ["Note000002", "connected and edited"],
      [NOTE, "old tab again"],
    ]);

    // Deleting, a connected note and an ordinary one.
    await as.mutation(api.collab.deleteCloudNote, { noteId: "Note000002" });
    expect(await heads(as)).toEqual([[NOTE, "old tab again"]]);
    await as.mutation(api.collab.deleteCloudNote, { noteId: NOTE });
    expect(await heads(as)).toEqual([]);
  });

  it("fills in notes stored before listings existed", async () => {
    const t = setup();
    const { as, userId } = await signIn(t);
    await t.run(async (ctx) => {
      await ctx.db.insert("notes", { userId, noteId: NOTE, content: "from before", updatedAt: 1 });
      await ctx.db.insert("notes", { userId, noteId: "Note000002", content: "deleted", updatedAt: 2, deletedAt: 3 });
    });
    expect(await heads(as)).toEqual([]);
    await t.mutation(internal.notes.backfillListings, {});
    expect(await heads(as)).toEqual([[NOTE, "from before"]]);
    await t.mutation(internal.notes.backfillListings, {});
    expect(await heads(as)).toEqual([[NOTE, "from before"]]);
  });
});
