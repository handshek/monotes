import {
  convexAuthNextjsMiddleware as convexAuthNextjsProxy,
  createRouteMatcher,
  nextjsMiddlewareRedirect,
} from "@convex-dev/auth/nextjs/server";
import { NextResponse, type NextRequest } from "next/server";
import { contentSecurityPolicy, createNonce } from "@/lib/security-headers";

const isSignInPage = createRouteMatcher(["/signin"]);
// Only protect settings/admin routes - allow anonymous access to notes
const isProtectedRoute = createRouteMatcher(["/admin"]);

export default convexAuthNextjsProxy(
  async (request, { convexAuth }) => {
    // Redirect authenticated users away from sign-in page
    if (isSignInPage(request) && (await convexAuth.isAuthenticated())) {
      return nextjsMiddlewareRedirect(request, "/");
    }
    // Only protect settings/admin routes - allow anonymous users to access notes
    if (isProtectedRoute(request) && !(await convexAuth.isAuthenticated())) {
      return nextjsMiddlewareRedirect(request, "/signin");
    }
    return withContentSecurityPolicy(request);
  },
  {
    cookieConfig: { maxAge: 60 * 60 * 24 * 30 },
  },
);

// Next.js reads the nonce from the request's policy header and puts it on
// its own scripts; the root layout reads x-nonce for the theme script.
function withContentSecurityPolicy(request: NextRequest) {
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
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  return response;
}

export const config = {
  // The following matcher runs middleware on all routes
  // except static assets.
  // The agent API under /api/agent authenticates with agent keys only, so it
  // is excluded and never receives or sets browser session cookies.
  matcher: ["/((?!.*\\..*|_next|api/agent/).*)", "/", "/api/((?!agent/).*)", "/trpc(.*)"],
};
