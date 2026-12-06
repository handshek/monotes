/**
 * Where to send someone after they sign in. The sign-in page carries the
 * place they came from as `?redirectTo=`, which anyone can write into a link,
 * so only a path on this site is kept: never another origin, and never the
 * sign-in page itself.
 */
const BASE = "http://monotes.invalid";

export function safeReturnPath(value: unknown): string | null {
  if (typeof value !== "string") return null;
  // A single leading slash means a path here; "//host" means another site.
  if (!value.startsWith("/") || value.startsWith("//")) return null;
  // Browsers read "\" as "/" and drop tabs and newlines, so "/\host" or
  // "/\t/host" would also reach another site.
  if (/[\\\u0000-\u001f\u007f]/.test(value)) return null;
  let url: URL;
  try {
    url = new URL(value, BASE);
  } catch {
    return null;
  }
  // "/.//host" normalises to "//host".
  if (url.origin !== BASE || url.pathname.startsWith("//")) return null;
  if (/^\/signin(\/|$)/.test(url.pathname)) return null;
  // Convex Auth adds ?code= to the return address after an OAuth sign-in.
  url.searchParams.delete("code");
  return url.pathname + url.search;
}

/** The sign-in page's address, remembering `returnTo` when it is safe. */
export function signInHref(returnTo?: string | null): string {
  const path = safeReturnPath(returnTo);
  return path && path !== "/" ? `/signin?redirectTo=${encodeURIComponent(path)}` : "/signin";
}
