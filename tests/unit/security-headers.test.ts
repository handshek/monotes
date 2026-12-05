import { describe, expect, it } from "vitest";
import { contentSecurityPolicy, createNonce } from "../../src/lib/security-headers";

describe("contentSecurityPolicy", () => {
  it("allows a cloud deployment over HTTPS and secure WebSockets", () => {
    expect(
      contentSecurityPolicy({ nonce: "abc", convexUrl: "https://happy-otter-123.convex.cloud", dev: false }),
    ).toBe(
      "default-src 'self'; " +
        "script-src 'self' 'nonce-abc' 'strict-dynamic'; " +
        "style-src 'self' 'unsafe-inline'; " +
        "img-src 'self' https://lh3.googleusercontent.com; " +
        "font-src 'self'; " +
        "connect-src 'self' https://happy-otter-123.convex.cloud wss://happy-otter-123.convex.cloud https://tweakcn.com; " +
        "frame-ancestors 'none'; form-action 'self'; base-uri 'self'; object-src 'none'",
    );
  });

  it("allows a local backend over plain WebSockets and eval in development", () => {
    const policy = contentSecurityPolicy({ nonce: "abc", convexUrl: "http://127.0.0.1:3210", dev: true });
    expect(policy).toContain("script-src 'self' 'nonce-abc' 'strict-dynamic' 'unsafe-eval';");
    expect(policy).toContain("connect-src 'self' http://127.0.0.1:3210 ws://127.0.0.1:3210 https://tweakcn.com;");
  });
});

describe("error monitoring", () => {
  it("allows reports to the Sentry DSN's host only when one is set", () => {
    const base = { nonce: "abc", convexUrl: "http://127.0.0.1:3210", dev: false };
    expect(
      contentSecurityPolicy({ ...base, sentryDsn: "https://key@o123.ingest.us.sentry.io/456" }),
    ).toContain("https://tweakcn.com https://o123.ingest.us.sentry.io;");
    expect(contentSecurityPolicy({ ...base, sentryDsn: "" })).toContain("https://tweakcn.com;");
    expect(contentSecurityPolicy({ ...base, sentryDsn: "not a url" })).toContain("https://tweakcn.com;");
  });
});

describe("createNonce", () => {
  it("returns 16 random bytes in base64, different each time", () => {
    const first = createNonce();
    expect(first).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    expect(createNonce()).not.toBe(first);
  });
});
