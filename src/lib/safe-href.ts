const SAFE_PROTOCOLS = new Set(["http:", "https:", "mailto:"]);

/* Returns the URL when a note may link to it: http(s) and mailto only. */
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
