import { getAuthSessionId, getAuthUserId } from "@convex-dev/auth/server";
import type { Id } from "../_generated/dataModel";
import type { ActionCtx, QueryCtx } from "../_generated/server";

/*
 * Whether this user, with this session, is signed in: the user exists and
 * isn't being deleted, and the session still exists and is theirs. Convex
 * Auth's getAuthUserId trusts any unexpired token; checking the session too
 * means signing out or deleting the account ends access at once rather than
 * when the token expires.
 */
export async function isLiveSession(ctx: QueryCtx, userId: Id<"users">, sessionId: string | null) {
  const user = await ctx.db.get(userId);
  if (!user || user.deletingAt !== undefined) return false;
  const session = sessionId && ctx.db.normalizeId("authSessions", sessionId);
  return Boolean(session && (await ctx.db.get(session))?.userId === userId);
}

/* The signed-in user, or null. An account being deleted reads as signed out. */
export async function getSignedInUserId(ctx: QueryCtx) {
  const userId = await getAuthUserId(ctx);
  if (userId === null) return null;
  return (await isLiveSession(ctx, userId, await getAuthSessionId(ctx))) ? userId : null;
}

/*
 * The token's user and session, for an action. An action can't read the
 * database, so the mutation it calls must pass both to isLiveSession before
 * it writes anything.
 */
export async function getActionSession(ctx: ActionCtx) {
  const userId = await getAuthUserId(ctx);
  if (userId === null) return null;
  return { userId, sessionId: (await getAuthSessionId(ctx)) ?? null };
}
