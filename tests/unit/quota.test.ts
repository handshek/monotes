import { describe, expect, it } from "vitest";
import { z } from "zod";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { MAX_NOTE_CHARS } from "../../convex/lib/collabCore";
import { MAX_ACCOUNT_CHARS, MAX_ACCOUNT_NOTES } from "../../convex/lib/usage";
import { TestClient, agentFetch, createAgent, enableNote, setup, signIn, type Backend, type Owner } from "./backend-helpers";

const NOTE = "Note000001";
const noteBody = z.object({ note: z.object({ version: z.string(), content: z.string() }) });

function upload(owner: Owner, noteId: string, content: string, baseRevision: number | null = null) {
  return owner.mutation(api.notes.uploadNote, { noteId, content, updatedAt: 1, baseRevision });
}

async function usage(t: Backend, userId: Id<"users">) {
  const row = await t.run((ctx) =>
    ctx.db.query("accountUsage").withIndex("by_user", (q) => q.eq("userId", userId)).unique(),
  );
  return row && { notes: row.notes, chars: row.chars };
}

async function setUsage(t: Backend, userId: Id<"users">, value: { notes: number; chars: number }) {
  await t.run(async (ctx) => {
    const row = await ctx.db.query("accountUsage").withIndex("by_user", (q) => q.eq("userId", userId)).unique();
    if (row) await ctx.db.patch(row._id, value);
    else await ctx.db.insert("accountUsage", { userId, ...value });
  });
}

async function editingAgent(t: Backend, owner: Owner) {
  const agent = await createAgent(owner);
  await owner.mutation(api.agents.setGrant, { noteId: NOTE, connectionId: agent.connectionId, access: "edit" });
  const call = agentFetch(t, agent.token);
  let requests = 0;
  return async (edits: unknown[]) => {
    const { note } = noteBody.parse((await call(`notes/${NOTE}`)).json);
    requests++;
    return call(`notes/${NOTE}`, {
      method: "PATCH",
      body: { version: note.version, requestId: `req-quota-${String(requests).padStart(5, "0")}`, edits },
    });
  };
}

describe("account storage", () => {
  it("counts notes and characters across uploads, connecting, typing and agent edits", async () => {
    const t = setup();
    const { userId, as: owner } = await signIn(t);
    await upload(owner, NOTE, "hello");
    await upload(owner, "Note000002", "second note");
    expect(await usage(t, userId)).toEqual({ notes: 2, chars: 16 });

    await upload(owner, NOTE, "hi", 1);
    expect(await usage(t, userId)).toEqual({ notes: 2, chars: 13 });

    const { epoch } = await owner.mutation(api.collab.enable, { noteId: NOTE, localText: "hi there" }).then((result) => {
      if (result.status !== "needs_choice") throw new Error(result.status);
      return owner.mutation(api.collab.enable, {
        noteId: NOTE,
        localText: "hi there",
        choice: "local",
        expectedCloudUpdatedAt: result.cloudUpdatedAt,
      });
    }).then((result) => {
      if (result.status !== "enabled") throw new Error(result.status);
      return result;
    });
    expect(await usage(t, userId)).toEqual({ notes: 2, chars: 19 });

    const tab = new TestClient(owner, NOTE, epoch, "c_tab_one_0001", "hi there");
    await tab.push([tab.change({ from: 8, insert: "!!" })]);
    expect(await usage(t, userId)).toEqual({ notes: 2, chars: 21 });

    const edit = await editingAgent(t, owner);
    expect((await edit([{ type: "replace", old: "hi", new: "hello" }])).status).toBe(200);
    expect(await usage(t, userId)).toEqual({ notes: 2, chars: 24 });

    await enableNote(owner, "Note000003", "abc");
    expect(await usage(t, userId)).toEqual({ notes: 3, chars: 27 });
  });

  it("counts an account's existing notes the first time it is needed", async () => {
    const t = setup();
    const { userId, as: owner } = await signIn(t);
    await t.run(async (ctx) => {
      await ctx.db.insert("notes", { userId, noteId: "Old0000001", content: "x".repeat(40), updatedAt: 1 });
      await ctx.db.insert("notes", { userId, noteId: "Old0000002", content: "y".repeat(2), updatedAt: 1, deletedAt: 5 });
    });
    await upload(owner, NOTE, "new");
    // The deleted note's text is still stored, so it still counts.
    expect(await usage(t, userId)).toEqual({ notes: 3, chars: 45 });
  });

  it("refuses a new note past the note limit, and growth past the character limit, writing nothing", async () => {
    const t = setup();
    const { userId, as: owner } = await signIn(t);
    await upload(owner, NOTE, "existing note");
    await setUsage(t, userId, { notes: MAX_ACCOUNT_NOTES, chars: 13 });
    expect(await upload(owner, "Note000002", "one too many")).toEqual({ status: "storage_full" });
    expect(await owner.mutation(api.collab.enable, { noteId: "Note000002", localText: "x" })).toEqual({ status: "storage_full" });
    expect(await upload(owner, NOTE, "existing note, edited", 1)).toEqual({ status: "ok", revision: 2 });

    await setUsage(t, userId, { notes: 2, chars: MAX_ACCOUNT_CHARS });
    expect(await upload(owner, NOTE, "existing note, edited again", 2)).toEqual({ status: "storage_full" });
    expect(await upload(owner, NOTE, "short", 2)).toEqual({ status: "ok", revision: 3 });
    expect(await owner.mutation(api.collab.enable, { noteId: NOTE, localText: "short, then longer" })).toMatchObject({
      status: "needs_choice",
    });
    const stored = await t.run((ctx) => ctx.db.query("notes").collect());
    expect(stored.map((note) => note.content)).toEqual(["short"]);
  });

  it("applies the same checks to whole-note writes from tabs older than uploadNote", async () => {
    const t = setup();
    const { userId, as: owner } = await signIn(t);
    const write = (noteId: string, content: string) => owner.mutation(api.notes.syncNote, { noteId, content, updatedAt: 1 });
    await expect(write("bad id", "text")).rejects.toThrow("Invalid note id");
    await expect(write(NOTE, "x".repeat(MAX_NOTE_CHARS + 1))).rejects.toThrow("Note too long to sync");
    await write(NOTE, "old tab text");
    await setUsage(t, userId, { notes: 1, chars: MAX_ACCOUNT_CHARS });
    await expect(write("Note000002", "a")).rejects.toThrow("Cloud storage full");
    await expect(owner.mutation(api.notes.updateNote, { noteId: NOTE, content: "old tab text, longer", updatedAt: 2 })).rejects.toThrow(
      "Cloud storage full",
    );
    await owner.mutation(api.notes.updateNote, { noteId: NOTE, content: "old tab", updatedAt: 3 });
    const stored = await t.run((ctx) => ctx.db.query("notes").collect());
    expect(stored.map((note) => note.content)).toEqual(["old tab"]);
  });

  it("refuses an agent edit that grows a full account without writing anything, but never refuses typing", async () => {
    const t = setup();
    const { userId, as: owner } = await signIn(t);
    const { epoch } = await enableNote(owner, NOTE, "# Plan\nTBD\n");
    const edit = await editingAgent(t, owner);
    await setUsage(t, userId, { notes: 1, chars: MAX_ACCOUNT_CHARS });
    const counts = () =>
      t.run(async (ctx) => ({
        steps: (await ctx.db.query("noteSteps").collect()).length,
        checkpoints: (await ctx.db.query("noteCheckpoints").collect()).length,
      }));
    const before = await counts();

    const grow = await edit([{ type: "append", text: "- more\n" }]);
    expect(grow.status).toBe(403);
    expect(grow.json).toMatchObject({ error: { code: "storage_full" } });
    expect(await counts()).toEqual(before);

    const shrink = await edit([{ type: "replace", old: "TBD\n", new: "" }]);
    expect(shrink.status).toBe(200);

    const tab = new TestClient(owner, NOTE, epoch, "c_tab_one_0001", "# Plan\n", 1);
    expect(await tab.push([tab.change({ from: 7, insert: "typed anyway\n" })])).toEqual({ status: "ok", version: 2 });
    expect(await usage(t, userId)).toEqual({ notes: 1, chars: MAX_ACCOUNT_CHARS - 4 + 13 });
  });
});
