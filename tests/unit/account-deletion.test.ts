import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import schema from "../../convex/schema";
import { DELETE_ACCOUNT_PHRASE } from "../../convex/account";
import { TestClient, agentFetch, createAgent, enableNote, setup, signIn, type Backend } from "./backend-helpers";

const EMAIL = "alice@test.local";

// Scheduled continuations stay queued, so each test runs erasure itself.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
});
afterEach(() => {
  vi.useRealTimers();
});

/* Every row in every table, as text, so a test can look for any id of a deleted account. */
async function everyRow(t: Backend) {
  return t.run(async (ctx) => {
    const rows: { table: string; text: string }[] = [];
    for (const table of Object.keys(schema.tables) as (keyof typeof schema.tables)[]) {
      for (const row of await ctx.db.query(table).collect()) rows.push({ table, text: JSON.stringify(row) });
    }
    return rows;
  });
}

async function eraseUntilGone(t: Backend, userId: Id<"users">) {
  for (let run = 0; run < 50; run++) {
    if (!(await t.run((ctx) => ctx.db.get(userId)))) return run;
    await t.mutation(internal.account.eraseAccount, { userId });
  }
  throw new Error("account never finished erasing");
}

/* A person with one of everything Monotes stores: notes in every state, agents, setup codes, sign-in methods and sessions. */
async function aliceWithEverything(t: Backend) {
  const alice = await signIn(t, "Alice");
  const ids: string[] = [alice.userId, alice.sessionId];
  await t.run(async (ctx) => {
    await ctx.db.patch(alice.userId, { email: EMAIL });
    const account = await ctx.db.insert("authAccounts", { userId: alice.userId, provider: "password", providerAccountId: EMAIL, secret: "hash" });
    const code = await ctx.db.insert("authVerificationCodes", { accountId: account, provider: "password", code: "123456", expirationTime: Date.now() + 1000 });
    const token = await ctx.db.insert("authRefreshTokens", { sessionId: alice.sessionId, expirationTime: Date.now() + 1000 });
    const other = await ctx.db.insert("authSessions", { userId: alice.userId, expirationTime: Date.now() + 1000 });
    ids.push(account, code, token, other);
  });
  const as = alice.as;
  await as.mutation(api.notes.uploadNote, { noteId: "Synced0001", content: "synced text", updatedAt: 1, baseRevision: null });
  await as.mutation(api.notes.uploadNote, { noteId: "Trashed001", content: "in the trash", updatedAt: 1, baseRevision: null });
  await as.mutation(api.collab.deleteCloudNote, { noteId: "Trashed001" });
  await as.mutation(api.notes.uploadNote, { noteId: "Tombstone1", content: "erased", updatedAt: 1, baseRevision: null });
  await as.mutation(api.collab.deleteCloudNote, { noteId: "Tombstone1" });
  await as.mutation(api.deletion.deleteForever, { noteId: "Tombstone1" });
  await t.mutation(internal.deletion.purgeDueNotes, {});
  const enabled = await enableNote(as, "Connected1", "# Plan\n");
  const tab = new TestClient(as, "Connected1", enabled.epoch, "c_tab_one_0001", enabled.text);
  expect(await tab.push([tab.change({ from: tab.text.length, insert: "step\n" })])).toMatchObject({ status: "ok" });
  const agent = await createAgent(as);
  await as.mutation(api.agents.setGrant, { noteId: "Connected1", connectionId: agent.connectionId, access: "edit" });
  expect((await agentFetch(t, agent.token)("notes/Connected1")).status).toBe(200);
  ids.push(agent.connectionId);
  await t.run(async (ctx) => {
    const note = (await ctx.db.query("notes").withIndex("by_user_and_noteId", (q) => q.eq("userId", alice.userId).eq("noteId", "Connected1")).unique())!;
    ids.push(note._id);
    await ctx.db.insert("noteActivity", { note: note._id, kind: "agent_edit", connectionId: agent.connectionId, fromVersion: 0, toVersion: 1, createdAt: 1 });
    await ctx.db.insert("agentRequests", { connectionId: agent.connectionId, requestId: "r1", payloadHash: "h", status: 200, body: "{}", createdAt: 1 });
    await ctx.db.insert("agentRateWindows", { connectionId: agent.connectionId, windowStart: 0, count: 1 });
    ids.push(
      await ctx.db.insert("agentPairings", {
        userId: alice.userId, note: note._id, noteId: "Connected1", epoch: enabled.epoch, access: "edit", name: "Codex",
        siteOrigin: "https://monotes.test", codeHash: "pending-code", createdAt: Date.now(), expiresAt: Date.now() + 60_000, status: "pending",
      }),
    );
    for (const row of await ctx.db.query("notes").withIndex("by_user", (q) => q.eq("userId", alice.userId)).collect()) ids.push(row._id);
  });
  return { ...alice, agent, ids };
}

describe("deleting an account", () => {
  it("leaves no row that names the account, and leaves other people's data alone", async () => {
    const t = setup();
    const alice = await aliceWithEverything(t);
    const bob = await signIn(t, "Bob");
    await bob.as.mutation(api.notes.uploadNote, { noteId: "Synced0001", content: "bob's text", updatedAt: 1, baseRevision: null });
    const before = await everyRow(t);
    expect(before.filter((row) => alice.ids.some((id) => row.text.includes(id))).map((row) => row.table)).toEqual(
      expect.arrayContaining(["users", "authSessions", "authAccounts", "authRefreshTokens", "authVerificationCodes", "notes", "noteListings", "noteSteps", "noteCheckpoints", "noteActivity", "collabClients", "agentConnections", "agentGrants", "agentRequests", "agentRateWindows", "agentPairings"]),
    );

    expect(await alice.as.mutation(api.account.deleteAccount, { confirmation: ` ${EMAIL.toUpperCase()} ` })).toEqual({ status: "deleting" });
    await eraseUntilGone(t, alice.userId);

    const after = await everyRow(t);
    expect(after.filter((row) => alice.ids.some((id) => row.text.includes(id)))).toEqual([]);
    // Checkpoint bodies hold no ids, so count them: Bob has no history, so none may remain.
    expect(after.filter((row) => row.table === "noteCheckpointBodies")).toEqual([]);
    expect(after.some((row) => row.table === "users" && row.text.includes(bob.userId))).toBe(true);
    expect((await bob.as.query(api.notes.listUserNotes, {}))?.notes.map((note) => note.noteId)).toEqual(["Synced0001"]);
  });

  it("ends the account's access at once, before erasure finishes", async () => {
    const t = setup();
    const alice = await aliceWithEverything(t);
    await alice.as.mutation(api.account.deleteAccount, { confirmation: EMAIL });

    expect(await alice.as.query(api.notes.listUserNotes, {})).toBeNull();
    expect(await alice.as.query(api.user.currentUser, {})).toBeNull();
    expect(await alice.as.mutation(api.notes.uploadNote, { noteId: "Late000001", content: "late", updatedAt: 2, baseRevision: null })).toMatchObject({ status: "signed_out" });
    expect((await agentFetch(t, alice.agent.token)("notes/Connected1")).status).toBe(401);
    expect(await alice.as.action(api.agents.createConnection, { name: "Another" })).toEqual({ status: "signed_out" });
    expect(await t.run((ctx) => ctx.db.query("authAccounts").collect())).toEqual([]);
    // Nothing a new sign-in could link to by email is left on the user row.
    const row = await t.run((ctx) => ctx.db.get(alice.userId));
    expect(row && { email: row.email, name: row.name, verified: row.emailVerificationTime }).toEqual({ email: undefined, name: undefined, verified: undefined });
  });

  it("refuses without the typed confirmation, or without a session", async () => {
    const t = setup();
    const alice = await aliceWithEverything(t);
    expect(await alice.as.mutation(api.account.deleteAccount, { confirmation: "alice@test.loca" })).toEqual({ status: "mismatch" });
    expect(await alice.as.mutation(api.account.deleteAccount, { confirmation: DELETE_ACCOUNT_PHRASE })).toEqual({ status: "mismatch" });
    expect(await t.mutation(api.account.deleteAccount, { confirmation: EMAIL })).toEqual({ status: "signed_out" });
    expect(await t.run((ctx) => ctx.db.get(alice.userId))).toMatchObject({ email: EMAIL });
    expect((await t.run((ctx) => ctx.db.get(alice.userId)))?.deletingAt).toBeUndefined();
  });

  it("asks a person without an email address to type the phrase", async () => {
    const t = setup();
    const { userId, as } = await signIn(t);
    expect(await as.mutation(api.account.deleteAccount, { confirmation: "Delete My Account" })).toEqual({ status: "deleting" });
    await eraseUntilGone(t, userId);
  });

  it("erases a long history over several transactions", async () => {
    const t = setup();
    const alice = await signIn(t, "Alice");
    const enabled = await enableNote(alice.as, "Connected1", "");
    await t.run(async (ctx) => {
      const note = (await ctx.db.query("notes").withIndex("by_user", (q) => q.eq("userId", alice.userId)).first())!;
      for (let i = 0; i < 2_500; i++) {
        await ctx.db.insert("noteActivity", { note: note._id, kind: "restore", fromVersion: i, toVersion: i + 1, createdAt: i });
      }
    });
    expect(enabled.status).toBe("enabled");
    await alice.as.mutation(api.account.deleteAccount, { confirmation: DELETE_ACCOUNT_PHRASE });
    expect(await eraseUntilGone(t, alice.userId)).toBeGreaterThan(2);
    expect((await everyRow(t)).filter((row) => row.table === "noteActivity")).toEqual([]);
  });

  it("signing out ends access at once, even with an unexpired token", async () => {
    const t = setup();
    const alice = await signIn(t, "Alice");
    await t.run((ctx) => ctx.db.delete(alice.sessionId));
    expect(await alice.as.query(api.notes.listUserNotes, {})).toBeNull();
  });
});
