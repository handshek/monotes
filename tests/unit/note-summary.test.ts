// @vitest-environment node
import { describe, expect, it } from "vitest";
import { findMatch, noteTitle, noteTitleLine, searchSnippet, summarizeNote, summarizeSearchResult, UNTITLED_NOTE } from "../../src/lib/note-summary";
import { formatRelativeTime } from "../../src/lib/relative-time";

describe("summarizeNote", () => {
  it("names a note by its first line without the Markdown that starts it", () => {
    expect(summarizeNote("# Groceries\n\nOat milk, lemons and **coffee**.")).toEqual({
      title: "Groceries",
      preview: "Oat milk, lemons and **coffee**.",
    });
    expect(noteTitle("  ## Release plan ##\n- ship")).toBe("Release plan");
    expect(noteTitle("> A quote")).toBe("A quote");
    expect(noteTitle("- [ ] Buy bread")).toBe("Buy bread");
    expect(noteTitle("1. First step")).toBe("First step");
  });

  it("drops list and quote markers from the preview", () => {
    expect(summarizeNote("## Release plan\n- Parser unit tests\n- [x] Ship on Friday\n> Not before")).toEqual({
      title: "Release plan",
      preview: "Parser unit tests Ship on Friday Not before",
    });
  });

  it("keeps text that only looks like Markdown", () => {
    expect(noteTitle("#hashtag notes")).toBe("#hashtag notes");
    expect(noteTitle("-5 degrees")).toBe("-5 degrees");
  });

  it("skips blank and marker-only lines to find the title", () => {
    expect(summarizeNote("\n#\n  \nActual title\nmore")).toEqual({ title: "Actual title", preview: "more" });
  });

  it("shares one word budget between the title and the preview", () => {
    const words = Array.from({ length: 24 }, (_, index) => `word${index + 1}`);
    const summary = summarizeNote(`  ${words[0]} ${words[1]}\n${words.slice(2).join("\t")}`);
    expect(summary.title).toBe("word1 word2");
    expect(`${summary.title} ${summary.preview}`).toBe(words.slice(0, 20).join(" "));
  });

  it("has no title for a note without text", () => {
    expect(summarizeNote(" \t\n  ")).toEqual({ title: null, preview: "" });
    expect(noteTitle(undefined)).toBe(UNTITLED_NOTE);
  });

  it("reads only as far as it needs and gives what reading the whole note gives", () => {
    // The whole-note reading this summary replaced, kept as the reference.
    const whole = (content: string, maxWords: number) => {
      const lines = content.split(/\r?\n/);
      const first = lines.findIndex((line) => noteTitleLine(line).length > 0);
      if (first === -1) return { title: null, preview: "" };
      const words = (text: string) => text.split(/\s+/).filter(Boolean);
      const title = words(noteTitleLine(lines[first])).slice(0, maxWords);
      const rest = words(lines.slice(first + 1).map(noteTitleLine).join(" ")).slice(0, maxWords - title.length);
      return { title: title.join(" "), preview: rest.join(" ") };
    };
    const pieces = ["", " ", "word", "# ", "- [ ] ", "> ", "1. ", "\n", "\r\n", "\r", "\t", "##", " ## ", "two words"];
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let run = 0; run < 2000; run++) {
      const content = Array.from({ length: Math.floor(random() * 40) }, () => pieces[Math.floor(random() * pieces.length)]).join("");
      const maxWords = Math.floor(random() * 6);
      expect(summarizeNote(content, maxWords), JSON.stringify({ content, maxWords })).toEqual(whole(content, maxWords));
    }
  });
});

describe("formatRelativeTime", () => {
  const now = new Date(2026, 9, 29, 15, 0).getTime();
  it("reads recent edits relative to now", () => {
    expect(formatRelativeTime(now - 20_000, now)).toBe("just now");
    expect(formatRelativeTime(now - 3 * 60_000, now)).toBe("3 min ago");
    expect(formatRelativeTime(now - 2 * 3_600_000, now)).toBe("2 h ago");
    expect(formatRelativeTime(new Date(2026, 9, 28, 22, 0).getTime(), now)).toBe("yesterday");
  });

  it("falls back to a date, with the year only when it differs", () => {
    expect(formatRelativeTime(new Date(2026, 8, 3).getTime(), now)).toBe("Sep 3");
    expect(formatRelativeTime(new Date(2025, 11, 31).getTime(), now)).toBe("Dec 31, 2025");
  });
});

describe("searchSnippet", () => {
  it("finds the first match in any case and keeps the text's own case", () => {
    expect(findMatch("Morning Atlas", "  atlas ")).toEqual({ before: "Morning ", match: "Atlas", after: "" });
    expect(findMatch("Morning atlas", "copper")).toBeNull();
    expect(findMatch("Morning atlas", "   ")).toBeNull();
  });

  it("shows the matching line after the title without its Markdown", () => {
    expect(searchSnippet("# Groceries\n- oat milk\n- eggs", "MILK")).toEqual({ before: "oat ", match: "milk", after: "" });
  });

  it("finds nothing in a note without the query", () => {
    expect(searchSnippet("Groceries\n- eggs", "milk")).toBeNull();
    expect(searchSnippet("", "groc")).toBeNull();
  });

  it("cuts a long line to a window around the match", () => {
    const line = `${"a ".repeat(40)}needle${" b".repeat(40)}`;
    const snippet = searchSnippet(`Title\n${line}`, "needle", 10)!;
    expect(snippet.match).toBe("needle");
    expect(snippet.before).toBe("…a a a a a ");
    expect(snippet.after).toBe(" b b b b b…");
  });

  it("drops a word the cut would split", () => {
    const snippet = searchSnippet("Trip\nfind a bakery that sells oat milk for the flat before Sunday", "milk", 12)!;
    expect(snippet.before).toBe("…sells oat ");
    expect(snippet.after).toBe(" for the…");
  });
});

describe("summarizeSearchResult", () => {
  it("marks the title when it matches and keeps the preview below it", () => {
    const result = summarizeSearchResult("Groceries\n- milk", "groc");
    expect(result.titleMatch).toEqual({ before: "", match: "Groc", after: "eries" });
    expect(result.snippet).toBeNull();
    expect(result.preview).toBe("milk");
  });

  it("keeps the title and shows the matching line when only the text matches", () => {
    const result = summarizeSearchResult("Groceries\n- milk\n- eggs", "eggs");
    expect(result.title).toBe("Groceries");
    expect(result.titleMatch).toBeNull();
    expect(result.snippet).toEqual({ before: "", match: "eggs", after: "" });
  });

  it("shows a match past the title's word budget as a snippet", () => {
    const result = summarizeSearchResult("one two three four five six", "six", 3);
    expect(result.title).toBe("one two three");
    expect(result.titleMatch).toBeNull();
    expect(result.snippet).toEqual({ before: "one two three four five ", match: "six", after: "" });
  });
});
