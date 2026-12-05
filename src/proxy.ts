import {
  convexAuthNextjsMiddleware as convexAuthNextjsProxy,
  createRouteMatcher,
} from "@convex-dev/auth/nextjs/server";
import { NextResponse, type NextRequest } from "next/server";
import { safeReturnPath, signInHref } from "@/lib/signin-redirect";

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
// Only protect settings/admin routes - allow anonymous access to notes
const isProtectedRoute = createRouteMatcher(["/admin"]);

export default convexAuthNextjsProxy(
  async (request, { convexAuth }) => {
    // Send signed-in people on to where sign-in would have taken them.
    if (isSignInPage(request) && (await convexAuth.isAuthenticated())) {
      return redirect(request, safeReturnPath(request.nextUrl.searchParams.get("redirectTo")) ?? "/");
    }
    // Only protect settings/admin routes - allow anonymous users to access notes
    if (isProtectedRoute(request) && !(await convexAuth.isAuthenticated())) {
      return redirect(request, signInHref(request.nextUrl.pathname + request.nextUrl.search));
    }
  },
  {
    cookieConfig: { maxAge: 60 * 60 * 24 * 30 },
  },
);

export const config = {
  // The following matcher runs middleware on all routes
  // except static assets.
  // The agent API under /api/agent authenticates with agent keys only, so it
  // is excluded and never receives or sets browser session cookies.
  matcher: ["/((?!.*\\..*|_next|api/agent/).*)", "/", "/api/((?!agent/).*)", "/trpc(.*)"],
};
