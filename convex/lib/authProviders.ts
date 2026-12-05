import Google from "@auth/core/providers/google";
import { Password } from "@convex-dev/auth/providers/Password";

/**
 * The sign-in methods a Convex deployment offers.
 *
 * Every deployment offers Google. Preview deployments (one per pull request,
 * created by Vercel preview builds) can't use Google: each has its own
 * `.convex.site` callback host, and Google accepts only the redirect URIs listed
 * in advance. So a preview also offers password sign-in for throwaway test
 * accounts.
 *
 * `MONOTES_PREVIEW_SIGNIN=true` turns it on. It lives only in the Convex
 * project's default environment variables for preview deployments, never on
 * production.
 */
export function authProviders(env: Record<string, string | undefined>) {
  return env.MONOTES_PREVIEW_SIGNIN === "true" ? [Google, Password] : [Google];
}
