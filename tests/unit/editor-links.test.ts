import { describe, expect, it } from "vitest";
import { linkAt, linksInLine, safeHref } from "@/lib/editor-links";

describe("safeHref", () => {
  it("allows http, https and mailto", () => {
    expect(safeHref("https://example.com/a?b=1")).toBe("https://example.com/a?b=1");
    expect(safeHref("HTTP://example.com")).toBe("http://example.com/");
    expect(safeHref("mailto:ada@example.com")).toBe("mailto:ada@example.com");
  });

  it("rejects every other scheme and relative targets", () => {
    for (const raw of [
      "javascript:alert(1)",
      "JavaScript:alert(1)",
      " javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "vbscript:msgbox",
      "file:///etc/passwd",
      "ftp://example.com",
      "/notes/abc",
      "example.com",
      "https://",
    ]) {
      expect(safeHref(raw), raw).toBeNull();
    }
  });
});

describe("linkAt", () => {
  it("finds a bare URL and trims sentence punctuation", () => {
    const line = "See https://example.com/docs. Then rest.";
    expect(linkAt(line, 8)).toEqual({ from: 4, to: 28, href: "https://example.com/docs" });
    expect(linkAt(line, 28)).toBeNull();
    expect(linkAt(line, 2)).toBeNull();
  });

  it("keeps balanced parentheses in a bare URL and drops an unmatched one", () => {
    expect(linkAt("https://en.wikipedia.org/wiki/Vim_(text_editor)", 5)?.href).toBe(
      "https://en.wikipedia.org/wiki/Vim_(text_editor)",
    );
    expect(linkAt("(see https://example.com)", 6)?.href).toBe("https://example.com/");
  });

  it("opens a Markdown link's target from its text or its URL", () => {
    const line = "Read [the guide](https://example.com/guide \"Guide\") now";
    const link = { from: 5, to: 51, href: "https://example.com/guide" };
    expect(linkAt(line, 7)).toEqual(link);
    expect(linkAt(line, 30)).toEqual(link);
    expect(linkAt(line, 52)).toBeNull();
  });

  it("keeps balanced parentheses in a Markdown link's URL", () => {
    expect(linkAt("[Vim](https://en.wikipedia.org/wiki/Vim_(text_editor)) rocks", 2)).toEqual({
      from: 0,
      to: 54,
      href: "https://en.wikipedia.org/wiki/Vim_(text_editor)",
    });
  });

  it("finds autolinks and mailto", () => {
    expect(linkAt("<https://example.com/x>", 3)?.href).toBe("https://example.com/x");
    expect(linkAt("Write to mailto:ada@example.com.", 12)?.href).toBe("mailto:ada@example.com");
    expect(linkAt("[mail](mailto:ada@example.com)", 2)?.href).toBe("mailto:ada@example.com");
  });

  it("offers nothing for a Markdown link with an unsafe target, even its inner text", () => {
    expect(linkAt("[click](javascript:alert(1))", 2)).toBeNull();
    expect(linkAt("[x](javascript:fetch('https://evil.example'))", 25)).toBeNull();
    expect(linkAt("[note](/notes/abc)", 2)).toBeNull();
  });

  it("lists links in order", () => {
    expect(linksInLine("a https://a.example b [b](https://b.example)").map((l) => l.href)).toEqual([
      "https://a.example/",
      "https://b.example/",
    ]);
  });
});
