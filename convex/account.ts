import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { internalMutation, mutation, type MutationCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { getSignedInUserId } from "./lib/auth";
import { Budget, eraseAll, eraseHistory } from "./deletion";
import { deleteStorageCount } from "./lib/usage";

/* What a person without an email address types to confirm deleting their account. */
export const DELETE_ACCOUNT_PHRASE = "delete my account";

const one = async (ctx: MutationCtx, id: Id<"authAccounts" | "authVerificationCodes" | "authSessions" | "authRefreshTokens" | "agentPairings" | "agentRequests" | "agentRateWindows" | "agentGrants">) => {
  await ctx.db.delete(id);
  return 0;
};

/*
 * Delete the signed-in person's account. They type their email address (or
 * DELETE_ACCOUNT_PHRASE without one) to confirm. From this transaction on the
 * account reads as signed out everywhere, its agent keys and pending setup
 * codes stop working, and its sign-in methods and profile are gone, so
 * signing in again makes a new, empty account. eraseAccount then removes every row it owns.
 */
export const deleteAccount = mutation({
  args: { confirmation: v.string() },
  handler: async (ctx, { confirmation }) => {
    const userId = await getSignedInUserId(ctx);
    if (userId === null) return { status: "signed_out" as const };
    const user = (await ctx.db.get(userId))!;
    const expected = (user.email ?? DELETE_ACCOUNT_PHRASE).trim().toLowerCase();
    if (confirmation.trim().toLowerCase() !== expected) return { status: "mismatch" as const };
    const now = Date.now();
    // Convex Auth links a sign-in to an existing user by verified email, so
    // the profile goes now: signing in again must make a new account, not
    // reach this one while it is erased.
    await ctx.db.patch(userId, {
      deletingAt: now,
      email: undefined,
      emailVerificationTime: undefined,
      name: undefined,
      image: undefined,
    });
    for (const connection of await ctx.db
      .query("agentConnections")
      .withIndex("by_user_revoked", (q) => q.eq("userId", userId).eq("revokedAt", undefined))
      .collect()) {
      await ctx.db.patch(connection._id, { revokedAt: now });
    }
    for (const account of await ctx.db
      .query("authAccounts")
      .withIndex("userIdAndProvider", (q) => q.eq("userId", userId))
      .collect()) {
      for (const code of await ctx.db
        .query("authVerificationCodes")
        .withIndex("accountId", (q) => q.eq("accountId", account._id))
        .collect()) {
        await ctx.db.delete(code._id);
      }
      await ctx.db.delete(account._id);
    }
    await ctx.scheduler.runAfter(0, internal.account.eraseAccount, { userId });
    return { status: "deleting" as const };
  },
});

/*
 * Remove everything an account being deleted owns, in batches inside
 * Convex's per-transaction limits, continuing itself until the user row
 * itself is gone: every note with its listing, history, saved versions and
 * activity (tombstones and Trash included), agent connections with their
 * grants, request receipts and rate windows, setup codes, sign-in methods,
 * sessions with their refresh tokens, and its storage count.
 */
export const eraseAccount = internalMutation({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    const user = await ctx.db.get(userId);
    if (!user || user.deletingAt === undefined) return;
    const budget = new Budget();
    const done =
      (await eraseAll(
        budget,
        () => ctx.db.query("notes").withIndex("by_user", (q) => q.eq("userId", userId)).take(1),
        async (note) => {
          if (!(await eraseHistory(ctx, note._id, budget))) return 0;
          for (const listing of await ctx.db.query("noteListings").withIndex("by_note", (q) => q.eq("note", note._id)).collect()) {
            await ctx.db.delete(listing._id);
          }
          await ctx.db.delete(note._id);
          return note.content.length * 3;
        },
      )) &&
      (await eraseAll(
        budget,
        () => ctx.db.query("agentConnections").withIndex("by_user", (q) => q.eq("userId", userId)).take(1),
        async (connection) => {
          const id = connection._id;
          const cleared =
            (await eraseAll(budget, () => ctx.db.query("agentGrants").withIndex("by_connection", (q) => q.eq("connectionId", id)).take(200), (row) => one(ctx, row._id))) &&
            (await eraseAll(budget, () => ctx.db.query("agentRequests").withIndex("by_connection_created", (q) => q.eq("connectionId", id)).take(50), async (row) => {
              await ctx.db.delete(row._id);
              return row.body.length * 3;
            })) &&
            (await eraseAll(budget, () => ctx.db.query("agentRateWindows").withIndex("by_connection", (q) => q.eq("connectionId", id)).take(200), (row) => one(ctx, row._id)));
          if (cleared) await ctx.db.delete(id);
          return 0;
        },
      )) &&
      (await eraseAll(
        budget,
        () => ctx.db.query("agentPairings").withIndex("by_user_created", (q) => q.eq("userId", userId)).take(200),
        (row) => one(ctx, row._id),
      )) &&
      (await eraseAll(
        budget,
        () => ctx.db.query("authAccounts").withIndex("userIdAndProvider", (q) => q.eq("userId", userId)).take(1),
        async (account) => {
          for (const code of await ctx.db.query("authVerificationCodes").withIndex("accountId", (q) => q.eq("accountId", account._id)).collect()) {
            await ctx.db.delete(code._id);
          }
          return one(ctx, account._id);
        },
      )) &&
      (await eraseAll(
        budget,
        () => ctx.db.query("authSessions").withIndex("userId", (q) => q.eq("userId", userId)).take(1),
        async (session) => {
          const cleared = await eraseAll(
            budget,
            () => ctx.db.query("authRefreshTokens").withIndex("sessionId", (q) => q.eq("sessionId", session._id)).take(200),
            (row) => one(ctx, row._id),
          );
          if (cleared) await ctx.db.delete(session._id);
          return 0;
        },
      ));
    if (done) {
      await deleteStorageCount(ctx, userId);
      await ctx.db.delete(userId);
    } else {
      await ctx.scheduler.runAfter(0, internal.account.eraseAccount, { userId });
    }
  },
});
