type PolicyInput = {
  nonce: string;
  /** NEXT_PUBLIC_CONVEX_URL: the browser opens HTTPS and WebSocket connections to it. */
  convexUrl: string;
  /** NEXT_PUBLIC_SENTRY_DSN, when error monitoring is on: the browser sends error reports to its host. */
  sentryDsn?: string;
  dev: boolean;
};

/** The origin a Sentry DSN reports to, or nothing for an empty or malformed DSN. */
function sentryOrigin(dsn: string | undefined): string[] {
  if (!dsn) return [];
  try {
    return [new URL(dsn).origin];
  } catch {
    return [];
  }
}

/** The page policy. Scripts need the request's nonce; styles allow inline because React renders style attributes and CodeMirror injects style elements. */
export function contentSecurityPolicy({ nonce, convexUrl, sentryDsn, dev }: PolicyInput): string {
  const convex = new URL(convexUrl);
  const convexSocket = `${convex.protocol === "https:" ? "wss:" : "ws:"}//${convex.host}`;
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    // Next.js's development runtime evaluates code for React's debugging tools.
    "script-src": ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'", ...(dev ? ["'unsafe-eval'"] : [])],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "https://lh3.googleusercontent.com"],
    "font-src": ["'self'"],
    "connect-src": ["'self'", convex.origin, convexSocket, "https://tweakcn.com", ...sentryOrigin(sentryDsn)],
    "frame-ancestors": ["'none'"],
    "form-action": ["'self'"],
    "base-uri": ["'self'"],
    "object-src": ["'none'"],
  };
  return Object.entries(directives)
    .map(([name, sources]) => `${name} ${sources.join(" ")}`)
    .join("; ");
}

export function createNonce(): string {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
}

/** Headers for every response. Pages also get the policy above from the proxy. HSTS is left to the host: Vercel sends a two-year Strict-Transport-Security header on every domain. */
export const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), browsing-topics=()" },
];

/** The agent API returns JSON only and skips the proxy, so it gets a policy that allows nothing. */
export const agentApiPolicy = "default-src 'none'; frame-ancestors 'none'";
