import { describe, expect, it } from "vitest";
import { lineDiff } from "../../src/lib/collab/line-diff";

/* A diff as the history dialog shows it: one marked line each. */
const shown = (before: string, after: string) =>
  lineDiff(before, after).map(({ kind, text }) => `${kind === "added" ? "+" : kind === "removed" ? "-" : " "}${text}`);

describe("lineDiff", () => {
  it("marks nothing when the text is unchanged", () => {
    expect(shown("a\nb", "a\nb")).toEqual([" a", " b"]);
  });

  it("shows an edited line as the old one removed and the new one added, between the lines kept", () => {
    expect(shown("# Plan\nbuy milk\ncall Sam", "# Plan\nbuy oat milk\ncall Sam")).toEqual([
      " # Plan",
      "-buy milk",
      "+buy oat milk",
      " call Sam",
    ]);
  });

  it("keeps the lines two versions share even when lines move around them", () => {
    expect(shown("one\ntwo\nthree\nfour", "zero\none\nthree\nfour\nfive")).toEqual([
      "+zero",
      " one",
      "-two",
      " three",
      " four",
      "+five",
    ]);
  });

  it("shows a repeated line once for each copy added", () => {
    expect(shown("x\ny", "x\ny\ny\ny")).toEqual([" x", " y", "+y", "+y"]);
  });

  it("treats empty text as no lines, so writing into an empty note only adds", () => {
    expect(shown("", "Hello\nWorld")).toEqual(["+Hello", "+World"]);
    expect(shown("Gone", "")).toEqual(["-Gone"]);
    expect(shown("", "")).toEqual([]);
  });

  it("still separates kept lines from changed ones when the texts are too large to align line by line", () => {
    const before = Array.from({ length: 1500 }, (_, i) => `old ${i}`);
    const after = Array.from({ length: 1500 }, (_, i) => `new ${i}`);
    const lines = lineDiff(["top", ...before, "bottom"].join("\n"), ["top", ...after, "bottom"].join("\n"));
    expect(lines[0]).toEqual({ kind: "same", text: "top" });
    expect(lines.at(-1)).toEqual({ kind: "same", text: "bottom" });
    expect(lines.filter((line) => line.kind === "removed")).toHaveLength(1500);
    expect(lines.filter((line) => line.kind === "added")).toHaveLength(1500);
    expect(lines[1]).toEqual({ kind: "removed", text: "old 0" });
    expect(lines[1501]).toEqual({ kind: "added", text: "new 0" });
  });
});
