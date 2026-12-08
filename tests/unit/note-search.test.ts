import { describe, expect, it } from "vitest";
import { searchNoteList } from "../../src/hooks/useNoteSearch";

describe("searchNoteList", () => {
  const A = "user_a";
  const local = [
    { id: "trip", content: "# Lisbon trip\nflights", updatedAt: 30 },
    { id: "both", content: "Lisbon packing list", updatedAt: 20 },
    { id: "food", content: "groceries", updatedAt: 10 },
  ];
  const listed = [...local, { id: "cloud_only", content: "# Porto", updatedAt: 5, words: 2 }];
  const cloud = {
    account: A,
    notes: [
      { noteId: "cloud_only", content: "# Porto\nnear Lisbon", updatedAt: 5 },
      { noteId: "both", content: "older Lisbon text", updatedAt: 15 },
    ],
  };

  it("shows the note list as it stands with no query", () => {
    expect(searchNoteList("", { owner: A, local, listed, cloud: undefined })).toBe(listed);
    expect(searchNoteList("", { owner: A, local, listed: undefined, cloud: undefined })).toBeUndefined();
  });

  it("finds this device's notes ignoring case, then the account's matches this device doesn't hold", () => {
    expect(searchNoteList("lisbon", { owner: A, local, listed, cloud })).toEqual([
      local[0],
      local[1],
      { id: "cloud_only", content: "# Porto\nnear Lisbon", updatedAt: 5 },
    ]);
  });

  it("shows this device's matches while the account is still answering", () => {
    expect(searchNoteList("LISBON", { owner: A, local, listed, cloud: undefined })).toEqual([local[0], local[1]]);
  });

  it("is loading until this device's notes are read", () => {
    expect(searchNoteList("lisbon", { owner: A, local: undefined, listed, cloud })).toBeUndefined();
  });
});

describe("searching notes", () => {
  const A = "user_a";
  const local = [
    { id: "trip", content: "# Lisbon trip\nbook flights", updatedAt: 30 },
    { id: "edited", content: "milk, eggs", updatedAt: 20 },
    { id: "old", content: "Flights to Porto", updatedAt: 5 },
  ];
  const accountNotes = [
    { noteId: "elsewhere", content: "Cheap flights list", updatedAt: 25 },
    // The cloud copy still holds a word this device's text no longer has.
    { noteId: "edited", content: "milk, eggs, flights", updatedAt: 10 },
    { noteId: "trip", content: "# Lisbon trip\nbook flights", updatedAt: 30 },
  ];
  // What the account's search answers: its notes holding the query.
  const cloud = (query: string) => ({
    account: A,
    notes: accountNotes.filter((note) => note.content.toLowerCase().includes(query.toLowerCase())),
  });
  const search = (query: string, owner = A) =>
    searchNoteList(query, { owner, local, listed: local, cloud: cloud(query) }) ?? [];

  it("finds the query in any case, newest first, across this device and the account", () => {
    expect(search("FLIGHTS").map((note) => note.id)).toEqual(["trip", "elsewhere", "old"]);
  });

  it("judges a note this device holds by its own text, not an older cloud copy", () => {
    expect(search("flights").map((note) => note.id)).not.toContain("edited");
    expect(search("eggs")).toEqual([{ id: "edited", content: "milk, eggs", updatedAt: 20 }]);
  });

  it("lists a note only in the account with its cloud text", () => {
    expect(search("cheap")).toEqual([{ id: "elsewhere", content: "Cheap flights list", updatedAt: 25 }]);
  });

  it("never lists an account's notes in another owner's space", () => {
    expect(search("flights", "local").map((note) => note.id)).toEqual(["trip", "old"]);
    expect(search("flights", "user_b").map((note) => note.id)).toEqual(["trip", "old"]);
  });

  it("searches this device alone before the account answers", () => {
    const found = searchNoteList("flights", { owner: A, local, listed: local, cloud: undefined }) ?? [];
    expect(found.map((note) => note.id)).toEqual(["trip", "old"]);
  });
});
