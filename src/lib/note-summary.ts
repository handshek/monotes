/*
 * How a note is named in lists and the browser tab: its first non-empty line,
 * without the Markdown that starts it, then a preview of what follows. Both
 * share one word budget so a row never grows past a glance.
 */

export const UNTITLED_NOTE = "Untitled note";

// Heading, quote, list and task markers at the start of a line.
const LEADING_MARKDOWN = /^\s{0,3}(?:#{1,6}(?=\s|$)|>+|[-*+](?=\s)|\d+[.)](?=\s))\s*(?:\[[ xX]\]\s+)?/;
const CLOSING_HASHES = /\s+#+\s*$/;

function words(text: string): string[] {
  return text.split(/\s+/).filter(Boolean);
}

export function noteTitleLine(line: string): string {
  return line.replace(LEADING_MARKDOWN, "").replace(CLOSING_HASHES, "").trim();
}

export interface NoteSummary {
  /** The first line as a title, or null for a note with no text. */
  title: string | null;
  /** The words after the title, within the budget, joined by single spaces. */
  preview: string;
}

export function summarizeNote(content: string | undefined | null, maxWords = 20): NoteSummary {
  const lines = (content ?? "").split(/\r?\n/);
  const first = lines.findIndex((line) => noteTitleLine(line).length > 0);
  if (first === -1) return { title: null, preview: "" };

  const titleWords = words(noteTitleLine(lines[first])).slice(0, maxWords);
  const rest = words(lines.slice(first + 1).map(noteTitleLine).join(" ")).slice(0, maxWords - titleWords.length);
  return { title: titleWords.join(" "), preview: rest.join(" ") };
}

export function noteTitle(content: string | undefined | null): string {
  return summarizeNote(content).title ?? UNTITLED_NOTE;
}

export interface TextMatch {
  before: string;
  match: string;
  after: string;
}

/** The first case-insensitive match of the query in the text, or null. */
export function findMatch(text: string, query: string): TextMatch | null {
  const needle = query.trim().toLowerCase();
  const at = needle ? text.toLowerCase().indexOf(needle) : -1;
  if (at === -1) return null;
  return { before: text.slice(0, at), match: text.slice(at, at + needle.length), after: text.slice(at + needle.length) };
}

// Keep the last `radius` characters, dropping a word the cut splits.
function cutStart(text: string, radius: number): string {
  if (text.length <= radius) return text;
  const tail = text.slice(-radius);
  return `…${(/\s/.test(text[text.length - radius - 1]) ? tail : tail.replace(/^\S*/, "")).trimStart()}`;
}

// Keep the first `radius` characters, dropping a word the cut splits.
function cutEnd(text: string, radius: number): string {
  if (text.length <= radius) return text;
  const head = text.slice(0, radius);
  return `${(/\s/.test(text[radius]) ? head : head.replace(/\S*$/, "")).trimEnd()}…`;
}

/**
 * The first line that matches the query, without its leading Markdown and cut to `contextChars` characters on each
 * side of the match, with "…" where it was cut. Null when no line matches.
 */
export function searchSnippet(content: string | undefined | null, query: string, contextChars = 40): TextMatch | null {
  for (const line of (content ?? "").split(/\r?\n/)) {
    const found = findMatch(noteTitleLine(line).replace(/\s+/g, " "), query);
    if (found) return { before: cutStart(found.before, contextChars), match: found.match, after: cutEnd(found.after, contextChars) };
  }
  return null;
}

export interface SearchSummary extends NoteSummary {
  /** The match within the title, when the title holds one. */
  titleMatch: TextMatch | null;
  /** The line that matched, when the title as shown holds no match. */
  snippet: TextMatch | null;
}

/** A search result: the note's title, then the line that matched, or the usual preview when the title matched. */
export function summarizeSearchResult(content: string | undefined | null, query: string, maxWords = 20): SearchSummary {
  const summary = summarizeNote(content, maxWords);
  const titleMatch = summary.title ? findMatch(summary.title, query) : null;
  return { ...summary, titleMatch, snippet: titleMatch ? null : searchSnippet(content, query) };
}
