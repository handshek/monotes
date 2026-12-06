import { monitoringDsn } from "./options";

/** Logs a server error that was handled with a response, and reports it when monitoring is on. */
export function reportServerError(error: unknown, tags: Record<string, string>): void {
  console.error(`[${Object.values(tags).join(" ")}]`, error);
  if (!monitoringDsn()) return;
  void import("@sentry/nextjs").then((Sentry) => Sentry.captureException(error, { tags }));
}
