/*
 * PROTOTYPE, throw away. Two independent choices for the note's chrome, tried on the real note page:
 *
 *   ?hud=column|pill|bar        where the status HUD sits (status only, always visible)
 *   ?actions=icons|hover|keys   how the note's actions are reached
 *
 * The address sets a choice and the browser remembers it, so it survives opening another note. `off` for either, or
 * neither ever set, keeps today's bar.
 */
import { useEffect } from "react";
import { useStoredString, writeStoredString } from "@/hooks/use-stored-string";

export const HUD_VARIANTS = [
  { key: "column", name: "Column" },
  { key: "pill", name: "Pill" },
  { key: "bar", name: "Bar" },
] as const;
export const ACTIONS_VARIANTS = [
  { key: "icons", name: "Icons" },
  { key: "hover", name: "Hover" },
  { key: "keys", name: "Keys only" },
] as const;

export type HudVariant = (typeof HUD_VARIANTS)[number]["key"];
export type ActionsVariant = (typeof ACTIONS_VARIANTS)[number]["key"];

const HUD_KEY = "monotes-prototype-hud";
const ACTIONS_KEY = "monotes-prototype-actions";

const isHud = (value: unknown): value is HudVariant => HUD_VARIANTS.some((variant) => variant.key === value);
const isActions = (value: unknown): value is ActionsVariant => ACTIONS_VARIANTS.some((variant) => variant.key === value);

/* The chosen chrome, or null for today's bar. Choosing one side alone takes the first variant of the other. */
export function usePrototypeChrome(): { hud: HudVariant; actions: ActionsVariant } | null {
  const hud = useStoredString(HUD_KEY);
  const actions = useStoredString(ACTIONS_KEY);
  if (!isHud(hud) && !isActions(actions)) return null;
  return { hud: isHud(hud) ? hud : "column", actions: isActions(actions) ? actions : "icons" };
}

/* Remembers a choice and writes it into the address, so the address can be shared. Null turns the prototype off. */
export function choosePrototypeChrome(choice: { hud: HudVariant; actions: ActionsVariant } | null) {
  writeStoredString(HUD_KEY, choice?.hud ?? null);
  writeStoredString(ACTIONS_KEY, choice?.actions ?? null);
  const url = new URL(window.location.href);
  for (const [name, value] of [["hud", choice?.hud], ["actions", choice?.actions]] as const) {
    if (value) url.searchParams.set(name, value);
    else url.searchParams.delete(name);
  }
  window.history.replaceState(window.history.state, "", url);
}

/* Reads ?hud= and ?actions= once when a note page opens. */
export function usePrototypeParams() {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const hud = params.get("hud");
    const actions = params.get("actions");
    if (hud === "off" || actions === "off") {
      writeStoredString(HUD_KEY, null);
      writeStoredString(ACTIONS_KEY, null);
      return;
    }
    if (isHud(hud)) writeStoredString(HUD_KEY, hud);
    if (isActions(actions)) writeStoredString(ACTIONS_KEY, actions);
  }, []);
}
