/*
 * When the app's chrome takes its phone shape: one bar at the bottom of the screen, under the thumb, instead of the
 * top bar, and on a note the hover actions and the status line too. A touch screen that can't hover, narrow (a phone
 * upright) or short (a phone turned sideways). A tablet, and any screen with a mouse whatever its size, keeps the
 * desktop chrome.
 *
 * globals.css repeats this query under "== Phone ==": CSS can't import it, and the layout must switch before
 * hydration so a phone never draws the desktop chrome first. Change both together.
 */
import { useMediaQuery } from "@/hooks/use-media-query";

export const PHONE_CHROME_QUERY =
  "(hover: none) and (pointer: coarse) and (max-width: 767px), (hover: none) and (pointer: coarse) and (max-height: 499px)";

/* Whether the app's chrome is in its phone shape. False on the server and during hydration. */
export function usePhoneChrome() {
  return useMediaQuery(PHONE_CHROME_QUERY);
}
