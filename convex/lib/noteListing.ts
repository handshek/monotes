import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

// Enough of a note's start for its title and a line of preview in a list.
export const NOTE_HEAD_CHARS = 300;

/* What a list shows of a note: the start of its text and its word count. */
export function listingOf(content: string) {
  const text = content.trim();
  return { head: text.slice(0, NOTE_HEAD_CHARS), words: text ? text.split(/\s+/).length : 0 };
}

/*
 * Bring a note's listing in line with the note as it now stands. A deleted
 * note has no listing. Every write to a note goes through insertNote or
 * patchNote, which call this, so the list never reads note text. Calling it
 * again changes nothing, so it also fills in notes stored before listings.
 */
type ListedFields = Pick<Doc<"notes">, "_id" | "userId" | "noteId" | "content" | "updatedAt" | "deletedAt">;

export async function writeListing(ctx: MutationCtx, note: ListedFields) {
  const listing = await ctx.db
    .query("noteListings")
    .withIndex("by_note", (q) => q.eq("note", note._id))
    .unique();
  if (note.deletedAt) {
    if (listing) await ctx.db.delete(listing._id);
    return;
  }
  const fields = { updatedAt: note.updatedAt, ...listingOf(note.content) };
  if (!listing) {
    await ctx.db.insert("noteListings", { userId: note.userId, note: note._id, noteId: note.noteId, ...fields });
  } else if (listing.head !== fields.head || listing.words !== fields.words || listing.updatedAt !== fields.updatedAt) {
    await ctx.db.patch(listing._id, fields);
  }
}

type NoteFields = Omit<Doc<"notes">, "_id" | "_creationTime">;

export async function insertNote(ctx: MutationCtx, fields: NoteFields): Promise<Id<"notes">> {
  const id = await ctx.db.insert("notes", fields);
  await writeListing(ctx, { ...fields, _id: id });
  return id;
}

export async function patchNote(ctx: MutationCtx, note: Doc<"notes">, fields: Partial<NoteFields>) {
  await ctx.db.patch(note._id, fields);
  await writeListing(ctx, { ...note, ...fields });
}
