/*
 * The agent API's HTTP actions answer only requests that carry a secret
 * shared with the Monotes app's proxy, so the public convex.site address
 * can't be used to skip the limits applied in front of that proxy. The same
 * value is set as MONOTES_AGENT_PROXY_SECRET on the app's host and on the
 * Convex deployment.
 */

export const AGENT_PROXY_SECRET_HEADER = "X-Monotes-Proxy-Secret";
const MIN_SECRET_LENGTH = 32;

/* A secret too short to resist guessing counts as unset. */
export function configuredProxySecret(value: string | undefined): string | null {
  return value && value.length >= MIN_SECRET_LENGTH ? value : null;
}

async function digest(value: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
}

/* Compares fixed-length digests in constant time, so timing reveals neither the secret nor its length. */
export async function proxySecretMatches(expected: string, received: string | null): Promise<boolean> {
  if (received === null) return false;
  const [a, b] = await Promise.all([digest(expected), digest(received)]);
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a[i] ^ b[i];
  return difference === 0;
}
