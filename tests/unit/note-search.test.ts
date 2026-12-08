import { describe, expect, it } from "vitest";
import { searchNoteList } from "../../src/hooks/useNoteSearch";

const local = [
  { id: "trip", content: "# Lisbon trip\nflights", updatedAt: 30 },
  { id: "both", content: "Lisbon packing list", updatedAt: 20 },
  { id: "food", content: "groceries", updatedAt: 10 },
];
const listed = [...local, { id: "cloud_only", content: "# Porto", updatedAt: 5, words: 2 }];
const cloud = [
  { noteId: "cloud_only", content: "# Porto\nnear Lisbon", updatedAt: 5 },
  { noteId: "both", content: "older Lisbon text", updatedAt: 15 },
];
// Only the fields the search reads; the account sends whole notes.
const fromAccount = cloud as unknown as Parameters<typeof searchNoteList>[1]["cloud"];

describe("searchNoteList", () => {
  it("shows the note list as it stands with no query", () => {
    expect(searchNoteList("", { local, listed, cloud: undefined })).toBe(listed);
    expect(searchNoteList("", { local, listed: undefined, cloud: undefined })).toBeUndefined();
  });

  it("finds this device's notes ignoring case, then the account's matches this device doesn't hold", () => {
    expect(searchNoteList("lisbon", { local, listed, cloud: fromAccount })).toEqual([
      local[0],
      local[1],
      { id: "cloud_only", content: "# Porto\nnear Lisbon", updatedAt: 5 },
    ]);
  });

  it("shows this device's matches while the account is still answering", () => {
    expect(searchNoteList("LISBON", { local, listed, cloud: undefined })).toEqual([local[0], local[1]]);
  });

  it("is loading until this device's notes are read", () => {
    expect(searchNoteList("lisbon", { local: undefined, listed, cloud: fromAccount })).toBeUndefined();
  });
});
