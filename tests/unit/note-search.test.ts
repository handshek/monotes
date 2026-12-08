import { describe, expect, it } from "vitest";
import { matchingNotes } from "../../src/hooks/useNoteSearch";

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
const search = (query: string, owner = A) => matchingNotes(query, owner, local, cloud(query));

describe("searching notes", () => {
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
    expect(matchingNotes("flights", A, local, undefined).map((note) => note.id)).toEqual(["trip", "old"]);
  });
});
