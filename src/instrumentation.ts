import type { Instrumentation } from "next";

import { monitoringDsn, monitoringOptions } from "@/lib/monitoring/options";

export async function register() {
  const dsn = monitoringDsn();
  if (!dsn) return;
  const Sentry = await import("@sentry/nextjs");
  Sentry.init(monitoringOptions(dsn));
}

export const onRequestError: Instrumentation.onRequestError = async (...args) => {
  if (!monitoringDsn()) return;
  const Sentry = await import("@sentry/nextjs");
  Sentry.captureRequestError(...args);
};
