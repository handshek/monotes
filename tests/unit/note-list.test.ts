import { describe, expect, it } from "vitest";
import { awaitsAccountList, withAccountNotes } from "../../src/hooks/useNoteList";
import type { AccountNotes } from "../../src/lib/note-cloud";

const A = "user_a";
const local = [
  { id: "here_new", content: "edited on this device", updatedAt: 30 },
  { id: "both", content: "unuploaded typing", updatedAt: 10 },
];
const account = (owner: string): AccountNotes => ({
  account: owner as NonNullable<AccountNotes>["account"],
  notes: [
    { noteId: "cloud_new", head: "# Lisbon\nflights", words: 3, updatedAt: 40 },
    { noteId: "both", head: "older cloud text", words: 3, updatedAt: 20 },
    { noteId: "cloud_old", head: "groceries", words: 1, updatedAt: 5 },
  ],
});

describe("withAccountNotes", () => {
  it("adds the account's notes this device doesn't hold, newest first", () => {
    expect(withAccountNotes(A, local, account(A))).toEqual([
      { id: "cloud_new", content: "# Lisbon\nflights", updatedAt: 40, words: 3 },
      { id: "here_new", content: "edited on this device", updatedAt: 30 },
      { id: "both", content: "unuploaded typing", updatedAt: 10 },
      { id: "cloud_old", content: "groceries", updatedAt: 5, words: 1 },
    ]);
  });

  it("lists only this device's notes before the account answers", () => {
    expect(withAccountNotes(A, local, undefined)).toEqual(local);
    expect(withAccountNotes(A, local, null)).toEqual(local);
  });

  it("never lists one account's notes in another owner's space", () => {
    expect(withAccountNotes("user_b", local, account(A))).toEqual(local);
    expect(withAccountNotes("local", local, account(A))).toEqual(local);
  });
});

describe("awaitsAccountList", () => {
  const signedIn = { asking: true, online: true };

  it("waits for the account on an empty device rather than reading as empty", () => {
    expect(awaitsAccountList([], undefined, signedIn)).toBe(true);
  });

  it("shows this device's notes at once while the account answers", () => {
    expect(awaitsAccountList(local, undefined, signedIn)).toBe(false);
  });

  it("stops waiting once the account answers, or when there is none to ask", () => {
    expect(awaitsAccountList([], account(A), signedIn)).toBe(false);
    expect(awaitsAccountList([], null, signedIn)).toBe(false);
    expect(awaitsAccountList([], undefined, { asking: false, online: true })).toBe(false);
  });

  it("doesn't wait offline, where the account can't answer", () => {
    expect(awaitsAccountList([], undefined, { asking: true, online: false })).toBe(false);
  });
});
