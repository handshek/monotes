import { APP_BUILD, APP_VERSION, CONTACT_EMAIL } from "@/config/site";

export interface FeedbackContext {
  version: string;
  build: string;
  userAgent: string;
}

/**
 * A mailto: link for the feedback email, prefilled with what helps triage a
 * report: the app version, its build and the browser. It never includes note
 * text, titles or the page address, which holds the note id.
 */
export function feedbackMailto(
  context: FeedbackContext,
  to: string = CONTACT_EMAIL,
): string {
  const body = [
    "What happened, or what would you like Monotes to do?",
    "",
    "",
    "",
    "---",
    `Monotes ${context.version} (build ${context.build})`,
    `Browser: ${context.userAgent}`,
  ].join("\n");
  const query = `subject=${encodeURIComponent("Monotes feedback")}&body=${encodeURIComponent(body)}`;
  return `mailto:${to}?${query}`;
}

/** The feedback link for this browser. Call it only in the browser. */
export function currentFeedbackMailto(): string {
  return feedbackMailto({
    version: APP_VERSION,
    build: APP_BUILD,
    userAgent: navigator.userAgent,
  });
}
