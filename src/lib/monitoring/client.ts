// A hand-built browser client keeps the lazy chunk small: no tracing, replay
// or feedback code, and only the integrations that catch and describe errors.
import {
  BrowserClient,
  breadcrumbsIntegration,
  browserApiErrorsIntegration,
  dedupeIntegration,
  defaultStackParser,
  getCurrentScope,
  globalHandlersIntegration,
  httpContextIntegration,
  linkedErrorsIntegration,
  makeFetchTransport,
} from "@sentry/browser";

import { monitoringOptions } from "./options";

export function startClientMonitoring(dsn: string): void {
  const client = new BrowserClient({
    ...monitoringOptions(dsn),
    transport: makeFetchTransport,
    stackParser: defaultStackParser,
    integrations: [
      breadcrumbsIntegration({ dom: false }),
      browserApiErrorsIntegration(),
      globalHandlersIntegration(),
      linkedErrorsIntegration(),
      dedupeIntegration(),
      httpContextIntegration(),
    ],
  });
  getCurrentScope().setClient(client);
  client.init();
}
