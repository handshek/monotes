/* Finds the link under a position in a line of Markdown, for Cmd/Ctrl+click in the editor. */

export interface LineLink {
  /* Offsets within the line: the link covers [from, to). */
  from: number;
  to: number;
  href: string;
}

const SAFE_PROTOCOLS = new Set(["http:", "https:", "mailto:"]);

/* Returns the URL when it may be opened from a note: http(s) and mailto only. */
export function safeHref(raw: string): string | null {
  const value = raw.trim();
  if (!/^(https?:\/\/|mailto:)/i.test(value)) return null;
  try {
    const url = new URL(value);
    if (!SAFE_PROTOCOLS.has(url.protocol)) return null;
    if (url.protocol !== "mailto:" && !url.hostname) return null;
    return url.href;
  } catch {
    return null;
  }
}

// [text](url "title") and [text](<url>); the URL may hold one level of balanced parentheses
const MARKDOWN_LINK = /!?\[[^\]\n]*\]\(\s*(?:<([^>\n]*)>|((?:[^\s()]|\([^\s()]*\))+))(?:\s+(?:"[^"\n]*"|'[^'\n]*'))?\s*\)/g;
// <https://example.com>
const AUTOLINK = /<((?:https?:\/\/|mailto:)[^>\s]+)>/gi;
// https://example.com and mailto:someone@example.com in running text
const BARE_URL = /(?:https?:\/\/|mailto:)[^\s<>"'`]+/gi;

/* Drops sentence punctuation and unmatched closing brackets that end a bare URL. */
function trimBareUrl(url: string): string {
  let end = url.length;
  while (end > 0) {
    const last = url[end - 1];
    if (".,;:!?*_~".includes(last)) {
      end -= 1;
      continue;
    }
    const pair = last === ")" ? "(" : last === "]" ? "[" : null;
    if (!pair) break;
    const body = url.slice(0, end);
    if (body.split(pair).length >= body.split(last).length) break;
    end -= 1;
  }
  return url.slice(0, end);
}

/* Every link in a line, Markdown links first so a URL inside one isn't found twice. */
export function linksInLine(line: string): LineLink[] {
  const links: LineLink[] = [];
  const taken = (from: number, to: number) => links.some((link) => from < link.to && to > link.from);

  for (const match of line.matchAll(MARKDOWN_LINK)) {
    const href = safeHref(match[1] ?? match[2] ?? "");
    const from = match.index;
    const to = from + match[0].length;
    // An unsafe target still claims its span, so the URL inside isn't offered on its own.
    links.push({ from, to, href: href ?? "" });
  }
  for (const match of line.matchAll(AUTOLINK)) {
    const from = match.index;
    const to = from + match[0].length;
    if (taken(from, to)) continue;
    links.push({ from, to, href: safeHref(match[1]) ?? "" });
  }
  for (const match of line.matchAll(BARE_URL)) {
    const url = trimBareUrl(match[0]);
    const from = match.index;
    const to = from + url.length;
    if (taken(from, to)) continue;
    links.push({ from, to, href: safeHref(url) ?? "" });
  }
  return links.filter((link) => link.href).sort((a, b) => a.from - b.from);
}

/* The link covering a column, or null. The column is a character offset within the line. */
export function linkAt(line: string, column: number): LineLink | null {
  return linksInLine(line).find((link) => column >= link.from && column < link.to) ?? null;
}
