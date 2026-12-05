import {
  convexAuthNextjsMiddleware as convexAuthNextjsProxy,
  createRouteMatcher,
  nextjsMiddlewareRedirect,
} from "@convex-dev/auth/nextjs/server";

const isSignInPage = createRouteMatcher(["/signin"]);

// Every page is open to signed-out visitors; the proxy keeps the auth session
// fresh and sends signed-in people away from the sign-in page.
export default convexAuthNextjsProxy(
  async (request, { convexAuth }) => {
    if (isSignInPage(request) && (await convexAuth.isAuthenticated())) {
      return nextjsMiddlewareRedirect(request, "/");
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
  matcher: ["/((?!.*\\..*|_next|api/agent/).*)", "/", "/api/((?!agent/).*)"],
};
