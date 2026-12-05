// @vitest-environment node
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import MarkdownPreview from "@/components/notes/markdown-preview";
import { safeHref } from "@/lib/safe-href";

const render = (text: string) => renderToStaticMarkup(createElement(MarkdownPreview, { text }));
/* An anchor to exactly this href that opens in a new tab with no opener and no referrer. */
const externalLink = (href: string) =>
  new RegExp(`<a href="${href.replace(/[?.*+()]/g, "\\$&")}"[^>]*target="_blank" rel="noopener noreferrer"`);

describe("MarkdownPreview: untrusted note text", () => {
  it("drops raw HTML, script tags and event handlers", () => {
    const html = render(
      [
        "<script>alert(1)</script>",
        '<img src=x onerror="alert(1)">',
        '<a href="javascript:alert(1)" onclick="alert(1)">x</a>',
        '<iframe src="https://evil.example"></iframe>',
        '<div style="background:url(javascript:alert(1))">styled</div>',
        "",
        "Text <b onmouseover=alert(1)>bold</b> after.",
      ].join("\n"),
    );
    expect(html).not.toMatch(/<script|<iframe|<img|<b[ >]|<div style/i);
    expect(html).not.toMatch(/onerror|onclick|onmouseover|javascript:/i);
    expect(html).toContain("Text ");
  });

  it("renders javascript:, data: and vbscript: links as plain text", () => {
    const html = render(
      [
        "[a](javascript:alert(1)) [b](JAVASCRIPT:alert(1)) [c](  javascript:alert(1))",
        "[d](data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==) [e](vbscript:msgbox(1))",
        "[f]: javascript:alert(1)",
        "[ref][f] <javascript:alert(1)>",
      ].join("\n"),
    );
    // The autolink's text stays readable as text; nothing is a link.
    expect(html).not.toMatch(/href=|<a /);
    expect(html).not.toMatch(/data:text|vbscript:/i);
  });

  it("opens http(s) and mailto links in a new tab without opener or referrer", () => {
    const html = render("[site](https://example.com/a?b=1&c=2) <mailto:ada@example.com> https://example.org");
    expect(html).toMatch(externalLink("https://example.com/a?b=1&amp;c=2"));
    expect(html).toMatch(externalLink("mailto:ada@example.com"));
    expect(html).toMatch(externalLink("https://example.org/"));
  });

  it("never loads an image; it links to it instead", () => {
    const html = render('![chart](https://tracker.example/pixel.gif) ![x](javascript:alert(1)) ![rel](/a.png "t")');
    expect(html).not.toContain("<img");
    expect(html).toMatch(externalLink("https://tracker.example/pixel.gif"));
    expect(html).toContain("Image: chart");
    expect(html).toContain("Image: rel");
    expect(html).not.toMatch(/javascript:/);
  });
});

describe("MarkdownPreview: rendering", () => {
  it("renders GFM tables, task lists, code blocks and strikethrough", () => {
    const html = render(
      [
        "# Plan",
        "",
        "| Step | Owner |",
        "| :-- | --: |",
        "| Ship | Ada |",
        "",
        "- [x] Write spec",
        "- [ ] Review",
        "",
        "```ts",
        "const a = 1 < 2;",
        "```",
        "",
        "~~old~~ and `inline`",
      ].join("\n"),
    );
    expect(html).toMatch(/<h1[^>]*>Plan<\/h1>/);
    expect(html).toMatch(/<table[^>]*>[\s\S]*<th[^>]*>Step<\/th>[\s\S]*<td[^>]*>Ada<\/td>/);
    expect(html).toMatch(/role="checkbox"[^>]*aria-checked="true"[^>]*aria-label="Done"/);
    expect(html).toMatch(/role="checkbox"[^>]*aria-checked="false"[^>]*aria-label="To do"/);
    expect(html).toMatch(/<pre[^>]*><code[^>]*>const a = 1 &lt; 2;\n<\/code><\/pre>/);
    expect(html).toContain("<del>old</del>");
    expect(html).not.toContain(' node="');
  });

  it("says so when the note is empty", () => {
    expect(render("  \n")).toContain("Nothing to preview yet.");
  });
});

describe("safeHref", () => {
  it("allows only http, https and mailto", () => {
    expect(safeHref("https://example.com")).toBe("https://example.com/");
    expect(safeHref("mailto:ada@example.com")).toBe("mailto:ada@example.com");
    for (const raw of ["javascript:alert(1)", "data:text/html,x", "file:///etc/passwd", "/notes/a", "https://"]) {
      expect(safeHref(raw), raw).toBeNull();
    }
  });
});

describe("isPreviewShortcut", () => {
  const key = (init: Partial<KeyboardEvent>) => ({ code: "KeyP", metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...init });
  it("takes Cmd/Ctrl+Alt+P and leaves Cmd/Ctrl+Shift+P and Cmd/Ctrl+P to the browser", async () => {
    const { isPreviewShortcut } = await import("@/hooks/useNotePreview");
    expect(isPreviewShortcut(key({ metaKey: true, altKey: true }))).toBe(true);
    expect(isPreviewShortcut(key({ ctrlKey: true, altKey: true }))).toBe(true);
    expect(isPreviewShortcut(key({ metaKey: true, shiftKey: true }))).toBe(false);
    expect(isPreviewShortcut(key({ ctrlKey: true }))).toBe(false);
    expect(isPreviewShortcut(key({ altKey: true }))).toBe(false);
  });
});
