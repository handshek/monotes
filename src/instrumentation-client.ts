// The DSN is inlined at build time. Without it this branch is removed and the
// SDK never ships; with it the SDK loads in its own chunk after startup.
const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
if (dsn) {
  void import("@/lib/monitoring/client").then(({ startClientMonitoring }) => startClientMonitoring(dsn));
}
