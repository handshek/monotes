// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { strFromU8, unzipSync } from "fflate";
import { beforeEach, describe, expect, it } from "vitest";
import { getDB, LOCAL_OWNER, type NoteContent, type RecoveryRecord } from "../../src/lib/local-db";
import { buildExportFiles, fileBaseName, noteFileName, ownerExportFiles, zipFiles } from "../../src/lib/note-export";

const note = (id: string, content: string, extra: Partial<NoteContent> = {}): NoteContent => ({
  id,
  owner: LOCAL_OWNER,
  content,
  updatedAt: new Date(2026, 10, 3, 9, 30, 12).getTime(),
  cloudStatus: "local",
  ...extra,
});
const kept = (noteId: string, text: string, createdAt = new Date(2026, 10, 4, 18, 5, 0).getTime()): RecoveryRecord => ({
  noteId,
  text,
  reason: "cloud_version",
  createdAt,
});

const unzip = (archive: Uint8Array) =>
  Object.fromEntries(Object.entries(unzipSync(archive)).map(([name, data]) => [name, strFromU8(data)]));

/* Each entry's modified time from the central directory, as local "YYYY-MM-DD HH:MM:SS". */
function modifiedTimes(archive: Uint8Array): Record<string, string> {
  const view = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
  const times: Record<string, string> = {};
  for (let at = 0; at + 46 <= archive.length; at++) {
    if (view.getUint32(at, true) !== 0x02014b50) continue;
    const time = view.getUint16(at + 12, true);
    const date = view.getUint16(at + 14, true);
    const nameLength = view.getUint16(at + 28, true);
    const name = strFromU8(archive.subarray(at + 46, at + 46 + nameLength));
    const pad = (n: number) => String(n).padStart(2, "0");
    times[name] =
      `${(date >> 9) + 1980}-${pad((date >> 5) & 15)}-${pad(date & 31)} ` +
      `${pad(time >> 11)}:${pad((time >> 5) & 63)}:${pad((time & 31) * 2)}`;
  }
  return times;
}

describe("file names", () => {
  it.each([
    ["Plan: ship/launch? <now>", "Plan ship launch now"],
    ["  spaced \t out  ", "spaced out"],
    [".env setup", "env setup"],
    ["Ends with dots...", "Ends with dots"],
    ["...", "Untitled note"],
    ["CON", "CON note"],
    ["lpt1.notes", "lpt1.notes note"],
    ["Console", "Console"],
    ["Café ☕ notes", "Café ☕ notes"],
    ["evil\u202Edm.exe", "evil dm.exe"],
    ["zero\u200Bwidth", "zero width"],
  ])("names %j as %j", (title, expected) => {
    expect(fileBaseName(title)).toBe(expected);
  });

  it("cuts a long title to 80 characters as a reader counts them, never splitting one", () => {
    const family = "👩‍👩‍👧";
    expect(fileBaseName(family.repeat(100))).toBe(family.repeat(80));
    const accented = "e\u0301";
    expect(fileBaseName("a".repeat(79) + accented + "z")).toBe("a".repeat(79) + "é");
  });

  it("names a single download after the note's first line", () => {
    expect(noteFileName("# Trip to Lisbon\n\nBook flights")).toBe("Trip to Lisbon.md");
    expect(noteFileName("")).toBe("Untitled note.md");
  });
});

describe("export files", () => {
  it("gives notes with the same title distinct names, ignoring case", () => {
    const files = buildExportFiles(
      [note("a", "# Plan\none"), note("b", "plan\ntwo"), note("c", "Plan (2)\nthree"), note("d", "PLAN\nfour")],
      [],
    );
    expect(files.map((file) => file.path)).toEqual(["Plan.md", "plan (2).md", "Plan (2) (2).md", "PLAN (3).md"]);
  });

  it("leaves out notes without text and keeps each note's text and time", () => {
    const updatedAt = new Date(2026, 0, 2).getTime();
    const files = buildExportFiles([note("a", "  \n "), note("b", "# Groceries\n- eggs", { updatedAt })], []);
    expect(files).toEqual([{ kind: "note", path: "Groceries.md", text: "# Groceries\n- eggs", modifiedAt: updatedAt }]);
  });

  it("puts Kept text for exported notes in its own folder and drops text whose note is gone", () => {
    const files = buildExportFiles(
      [note("a", "Groceries\n- eggs"), note("empty", "")],
      [kept("a", "Groceries\n- milk"), kept("a", "Groceries\n- bread"), kept("empty", "draft"), kept("gone", "orphan")],
    );
    expect(files.map((file) => [file.kind, file.path, file.text])).toEqual([
      ["note", "Groceries.md", "Groceries\n- eggs"],
      ["kept text", "Kept text/Groceries.md", "Groceries\n- milk"],
      ["kept text", "Kept text/Groceries (2).md", "Groceries\n- bread"],
      ["kept text", "Kept text/Untitled note.md", "draft"],
    ]);
  });
});

describe("zip archive", () => {
  it("holds every file's text under its name, with its modified time", () => {
    const archive = zipFiles([
      { kind: "note", path: "Groceries.md", text: "# Groceries\n- eggs", modifiedAt: new Date(2026, 10, 3, 9, 30, 12).getTime() },
      { kind: "note", path: "Café ☕.md", text: "Olá, mundo", modifiedAt: new Date(2025, 0, 31, 23, 59, 58).getTime() },
      { kind: "kept text", path: "Kept text/Groceries.md", text: "- milk", modifiedAt: new Date(2026, 10, 4, 18, 5, 0).getTime() },
    ]);
    expect(unzip(archive)).toEqual({
      "Groceries.md": "# Groceries\n- eggs",
      "Café ☕.md": "Olá, mundo",
      "Kept text/Groceries.md": "- milk",
    });
    expect(modifiedTimes(archive)).toEqual({
      "Groceries.md": "2026-11-03 09:30:12",
      "Café ☕.md": "2025-01-31 23:59:58",
      "Kept text/Groceries.md": "2026-11-04 18:05:00",
    });
  });

  it("dates a note from before 1980 at the earliest time a zip can hold", () => {
    const archive = zipFiles([{ kind: "note", path: "Old.md", text: "old", modifiedAt: 0 }]);
    expect(modifiedTimes(archive)).toEqual({ "Old.md": "1980-01-01 00:00:00" });
  });
});

describe("export of an owner's space", () => {
  beforeEach(async () => {
    await getDB().delete();
    await getDB().open();
  });

  it("exports only the owner's notes and their Kept text", async () => {
    await getDB().notes.bulkPut([
      note("mine", "Mine\ntext", { owner: "user_a" }),
      note("theirs", "Theirs\ntext", { owner: "user_b" }),
      note("local", "Local\ntext"),
    ]);
    await getDB().recoveries.bulkAdd([kept("mine", "Mine\nolder"), kept("theirs", "Theirs\nolder")]);

    const files = await ownerExportFiles("user_a");
    expect(files.map((file) => [file.path, file.text])).toEqual([
      ["Mine.md", "Mine\ntext"],
      ["Kept text/Mine.md", "Mine\nolder"],
    ]);
  });
});
