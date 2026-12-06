import { getAuthSessionId, getAuthUserId } from "@convex-dev/auth/server";
import type { QueryCtx } from "../_generated/server";

/*
 * The signed-in user, or null. Stricter than Convex Auth's getAuthUserId,
 * which trusts any unexpired token: the session must still exist, so signing
 * out or deleting the account ends access at once rather than when the token
 * expires, and an account being deleted reads as signed out.
 */
export async function getSignedInUserId(ctx: QueryCtx) {
  const userId = await getAuthUserId(ctx);
  if (userId === null) return null;
  const user = await ctx.db.get(userId);
  if (!user || user.deletingAt !== undefined) return null;
  const sessionId = await getAuthSessionId(ctx);
  const session = sessionId && ctx.db.normalizeId("authSessions", sessionId);
  if (!session || (await ctx.db.get(session))?.userId !== userId) return null;
  return userId;
}
