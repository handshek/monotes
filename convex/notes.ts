import { getAuthUserId } from "@convex-dev/auth/server";
import { mutation, query } from "./_generated/server";
import { v } from "convex/values";

/*
 * Upload an ordinary note, checking it was edited from the latest cloud text.
 * A null baseRevision means this device has never seen the cloud copy. Only
 * an explicit Sync to cloud may reuse a deleted note; a background upload
 * must never bring one back. A connected note, even a deleted one, accepts
 * changes only through collaboration updates, so a whole-note upload never
 * replaces its history.
 */
export const uploadNote = mutation({
  args: {
    noteId: v.string(),
    content: v.string(),
    updatedAt: v.number(),
    baseRevision: v.union(v.number(), v.null()),
    explicit: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) return { status: "signed_out" as const };

    const existing = await ctx.db
      .query("notes")
      .withIndex("by_user_and_noteId", (q) =>
        q.eq("userId", userId).eq("noteId", args.noteId)
      )
      .first();

    if (!existing) {
      await ctx.db.insert("notes", {
        userId,
        noteId: args.noteId,
        content: args.content,
        updatedAt: args.updatedAt,
        revision: 1,
      });
      return { status: "ok" as const, revision: 1 };
    }

    if (existing.collab) return { status: "connected" as const };
    if (existing.deletedAt && !args.explicit) return { status: "deleted" as const };

    const revision = existing.revision ?? 0;
    if (!existing.deletedAt) {
      if (existing.content === args.content) return { status: "ok" as const, revision };
      if (args.baseRevision !== revision) {
        return {
          status: "conflict" as const,
          cloud: { content: existing.content, updatedAt: existing.updatedAt, revision },
        };
      }
    }

    await ctx.db.patch(existing._id, {
      content: args.content,
      updatedAt: args.updatedAt,
      revision: revision + 1,
      deletedAt: undefined,
    });
    return { status: "ok" as const, revision: revision + 1 };
  },
});

/*
 * List all user's notes (excluding soft-deleted)
 */
export const listUserNotes = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) {
      return [];
    }

    const notes = await ctx.db
      .query("notes")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();

    // Filter out soft-deleted notes and sort by updatedAt descending
    return notes
      .filter((notes) => !notes.deletedAt)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  },
});

/*
 * The ids of a user's notes, without their text
 */
export const listNoteIds = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) {
      return [];
    }

    const notes = await ctx.db
      .query("notes")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();

    return notes.filter((note) => !note.deletedAt).map((note) => note.noteId);
  },
});

/*
 * Search user's notes by content (case-insensitive)
 */
export const searchNotes = query({
  args: {
    searchQuery: v.string(),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) {
      return [];
    }

    const notes = await ctx.db
      .query("notes")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();

    const query = args.searchQuery.toLowerCase();

    return notes
      .filter((note) => !note.deletedAt)
      .filter((note) => note.content.toLowerCase().includes(query))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  },
});
