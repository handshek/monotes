/*
 * Error monitoring settings shared by the browser and the server. Monitoring
 * runs only when NEXT_PUBLIC_SENTRY_DSN is set at build time; otherwise
 * nothing loads and nothing leaves the machine.
 *
 * Events must never carry note text, titles, agent keys, pairing codes or
 * emails. The SDK is told to collect no user, header, cookie, body, query or
 * local-variable data, and every event is scrubbed again before it leaves:
 * request bodies, headers, cookies and users are dropped, query
 * strings and fragments are cut from every URL, and input, click and console
 * breadcrumbs are discarded because they can echo what the user typed or the
 * label of the row they clicked.
 */
import type { Breadcrumb, BrowserOptions, ErrorEvent } from "@sentry/browser";

export function monitoringDsn(): string | undefined {
  return process.env.NEXT_PUBLIC_SENTRY_DSN || undefined;
}

export function stripQuery(url: string): string {
  const end = url.search(/[?#]/);
  return end === -1 ? url : url.slice(0, end);
}

const URL_KEYS = ["url", "from", "to"] as const;
const DROPPED_DATA_KEYS = ["http.query", "http.fragment", "body", "input"];

export function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb | null {
  const category = breadcrumb.category ?? "";
  if (category === "console" || category.startsWith("ui.")) return null;
  if (!breadcrumb.data) return breadcrumb;
  const data = { ...breadcrumb.data };
  for (const key of URL_KEYS) {
    if (typeof data[key] === "string") data[key] = stripQuery(data[key]);
  }
  for (const key of DROPPED_DATA_KEYS) delete data[key];
  return { ...breadcrumb, data };
}

export function scrubEvent(event: ErrorEvent): ErrorEvent {
  const scrubbed: ErrorEvent = { ...event };
  delete scrubbed.user;
  delete scrubbed.server_name;
  if (scrubbed.request) {
    const { url, method } = scrubbed.request;
    scrubbed.request = { method, ...(url ? { url: stripQuery(url) } : {}) };
  }
  if (scrubbed.breadcrumbs) {
    scrubbed.breadcrumbs = scrubbed.breadcrumbs.flatMap((breadcrumb) => scrubBreadcrumb(breadcrumb) ?? []);
  }
  return scrubbed;
}

export function monitoringOptions(dsn: string) {
  return {
    dsn,
    environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT || "production",
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      graphQL: { document: false, variables: false },
      genAI: { inputs: false, outputs: false },
      mcp: { inputs: false, outputs: false },
      databaseQueryData: false,
      queues: false,
      stackFrameVariables: false,
    },
    maxBreadcrumbs: 30,
    beforeSend: scrubEvent,
    beforeBreadcrumb: scrubBreadcrumb,
  } satisfies BrowserOptions;
}
