import {
  convexAuthNextjsMiddleware as convexAuthNextjsProxy,
  createRouteMatcher,
} from "@convex-dev/auth/nextjs/server";
import { NextResponse, type NextRequest } from "next/server";
import { contentSecurityPolicy, createNonce } from "@/lib/security-headers";
import { RETURNING_COOKIE } from "@/lib/returning-visitor";
import { safeReturnPath } from "@/lib/signin-redirect";

// Replaces the whole path and query: Convex Auth's nextjsMiddlewareRedirect
// keeps the request's query, which would carry ?redirectTo= along. `path` is
// always a path on this site: a literal, or a value safeReturnPath kept.
function redirect(request: NextRequest, path: string) {
  const url = request.nextUrl.clone();
  const target = new URL(path, url);
  url.pathname = target.pathname;
  url.search = target.search;
  return NextResponse.redirect(url);
}

const isSignInPage = createRouteMatcher(["/signin"]);
const isHome = createRouteMatcher(["/"]);
// public/sw.js fetches the offline copy of `/` without cookies and with this header, so it gets the
// note list a returning visitor opens rather than the landing page.
const OFFLINE_SHELL_HEADER = "x-monotes-offline-shell";

// Every page is open to signed-out visitors; the proxy keeps the auth session
// fresh and sends signed-in people away from the sign-in page.
export default convexAuthNextjsProxy(
  async (request, { convexAuth }) => {
    // Send signed-in people on to where sign-in would have taken them.
    if (isSignInPage(request) && (await convexAuth.isAuthenticated())) {
      return redirect(request, safeReturnPath(request.nextUrl.searchParams.get("redirectTo")) ?? "/");
    }
    // A browser that has never used the app and isn't signed in gets the
    // landing page at `/`; everyone else gets their notes.
    if (
      isHome(request) &&
      !request.cookies.has(RETURNING_COOKIE) &&
      !request.headers.has(OFFLINE_SHELL_HEADER) &&
      !(await convexAuth.getToken())
    ) {
      return withContentSecurityPolicy(request, new URL("/about", request.url));
    }
    return withContentSecurityPolicy(request);
  },
  {
    cookieConfig: { maxAge: 60 * 60 * 24 * 30 },
  },
);

// Next.js reads the nonce from the request's policy header and puts it on
// its own scripts; the root layout reads x-nonce for the theme script.
// With rewriteTo, the response serves that page in place of the requested one.
function withContentSecurityPolicy(request: NextRequest, rewriteTo?: URL) {
  const nonce = createNonce();
  const policy = contentSecurityPolicy({
    nonce,
    convexUrl: process.env.NEXT_PUBLIC_CONVEX_URL!,
    sentryDsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
    dev: process.env.NODE_ENV === "development",
  });
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", policy);
  const response = rewriteTo
    ? NextResponse.rewrite(rewriteTo, { request: { headers } })
    : NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  return response;
}

export const config = {
  // The following matcher runs middleware on all routes
  // except static assets.
  // The agent API under /api/agent authenticates with agent keys only, so it
  // is excluded and never receives or sets browser session cookies.
  matcher: ["/((?!.*\\..*|_next|api/agent/).*)", "/", "/api/((?!agent/).*)"],
};
