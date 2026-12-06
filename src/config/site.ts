/*
 * Site-wide settings that a person, not the code, decides.
 *
 * CONTACT_EMAIL is a placeholder until the owner picks a real address. Replace
 * the bracketed text with that address; every feedback link uses it.
 */
export const CONTACT_EMAIL = "[contact email]";

/** The app version and the commit it was built from, inlined by next.config.ts. */
export const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION || "unknown";
export const APP_BUILD = process.env.NEXT_PUBLIC_APP_BUILD || "unknown";
