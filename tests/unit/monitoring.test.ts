import type { ErrorEvent } from "@sentry/browser";
import { afterEach, describe, expect, it, vi } from "vitest";

import { monitoringDsn, monitoringOptions, scrubBreadcrumb, scrubEvent } from "../../src/lib/monitoring/options";
import { reportServerError } from "../../src/lib/monitoring/report";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("monitoring switch", () => {
  it("is off without a DSN, and reporting loads no SDK", async () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "");
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    expect(monitoringDsn()).toBeUndefined();
    reportServerError(new Error("boom"), { area: "test" });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("collects no user, header, cookie, body, query or variable data and scrubs every event", () => {
    const options = monitoringOptions("https://key@example.invalid/1");
    expect(options.dataCollection).toMatchObject({
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      stackFrameVariables: false,
    });
    expect(options.beforeSend).toBe(scrubEvent);
    expect(options.beforeBreadcrumb).toBe(scrubBreadcrumb);
  });
});

describe("scrubEvent", () => {
  it("drops the request body, headers, cookies, query string and user", () => {
    const event = scrubEvent({
      type: undefined,
      user: { email: "alice@test.local", ip_address: "1.2.3.4" },
      request: {
        url: "https://monotes.app/api/agent/v1/notes?q=secret+plan#frag",
        method: "PATCH",
        data: "{\"text\":\"my private note\"}",
        headers: { Authorization: "Bearer mna_key" },
        cookies: { session: "abc" },
        query_string: "q=secret+plan",
      },
    } as ErrorEvent);
    expect(event.user).toBeUndefined();
    expect(event.request).toEqual({ url: "https://monotes.app/api/agent/v1/notes", method: "PATCH" });
  });

  it("scrubs breadcrumbs already on the event", () => {
    const event = scrubEvent({
      type: undefined,
      breadcrumbs: [
        { category: "ui.input", message: "textarea.cm-content" },
        { category: "fetch", data: { url: "https://x.convex.site/agent/v1/notes?q=plan", method: "GET" } },
      ],
    } as ErrorEvent);
    expect(event.breadcrumbs).toEqual([{ category: "fetch", data: { url: "https://x.convex.site/agent/v1/notes", method: "GET" } }]);
  });
});

describe("scrubBreadcrumb", () => {
  it("discards input, click and console breadcrumbs", () => {
    expect(scrubBreadcrumb({ category: "ui.input", message: "div.cm-content" })).toBeNull();
    expect(scrubBreadcrumb({ category: "ui.click", message: "button[aria-label=\"Options for Taxes 2026\"]" })).toBeNull();
    expect(scrubBreadcrumb({ category: "console", message: "pairing code ABCD-1234" })).toBeNull();
  });

  it("cuts query strings from navigation and request URLs", () => {
    expect(scrubBreadcrumb({ category: "navigation", data: { from: "/abc?code=XYZ", to: "/signin?email=a%40b.c" } })).toEqual({
      category: "navigation",
      data: { from: "/abc", to: "/signin" },
    });
    expect(
      scrubBreadcrumb({ category: "http", data: { url: "https://x.convex.site/agent/v1/notes", "http.query": "?q=plan", method: "GET" } }),
    ).toEqual({ category: "http", data: { url: "https://x.convex.site/agent/v1/notes", method: "GET" } });
  });
});
