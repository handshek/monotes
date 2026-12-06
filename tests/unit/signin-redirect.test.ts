import { describe, expect, test } from "vitest";
import { safeReturnPath, signInHref } from "@/lib/signin-redirect";

describe("safeReturnPath", () => {
  test("keeps a path on this site", () => {
    expect(safeReturnPath("/abc123")).toBe("/abc123");
    expect(safeReturnPath("/agent-access")).toBe("/agent-access");
    expect(safeReturnPath("/abc?x=1")).toBe("/abc?x=1");
    expect(safeReturnPath("/")).toBe("/");
  });

  test("drops the fragment and any sign-in code", () => {
    expect(safeReturnPath("/abc#top")).toBe("/abc");
    expect(safeReturnPath("/abc?code=123&x=1")).toBe("/abc?x=1");
  });

  test.each([
    ["an absolute URL", "https://evil.example/abc"],
    ["a scheme-relative URL", "//evil.example/abc"],
    ["a backslash after the slash", "/\\evil.example"],
    ["a backslash anywhere", "/abc\\..\\..\\evil"],
    ["a tab between slashes", "/\t/evil.example"],
    ["a newline", "/abc\n"],
    ["a dot segment that collapses to //", "/.//evil.example"],
    ["a javascript: URL", "javascript:alert(1)"],
    ["a relative path", "abc"],
    ["an empty string", ""],
    ["the sign-in page", "/signin"],
    ["the sign-in page with a query", "/signin?redirectTo=/abc"],
    ["the sign-in page with a trailing slash", "/signin/"],
  ])("rejects %s", (_label, value) => {
    expect(safeReturnPath(value)).toBeNull();
  });

  test("rejects values that are not strings", () => {
    expect(safeReturnPath(undefined)).toBeNull();
    expect(safeReturnPath(["/abc"])).toBeNull();
  });
});

describe("signInHref", () => {
  test("carries a safe path", () => {
    expect(signInHref("/abc?x=1")).toBe("/signin?redirectTo=%2Fabc%3Fx%3D1");
  });

  test("leaves home and unsafe paths out", () => {
    expect(signInHref("/")).toBe("/signin");
    expect(signInHref("//evil.example")).toBe("/signin");
    expect(signInHref(null)).toBe("/signin");
  });
});
