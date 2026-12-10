import { useEffect, type RefObject } from "react";

/*
 * How much of the layout viewport's bottom the on-screen keyboard covers, written to the element as --keyboard-inset.
 *
 * Chrome on Android shrinks the layout viewport above the keyboard (the viewport's interactive-widget=resizes-content),
 * so there the inset stays 0 and a bar stuck to the bottom already sits on the keyboard. Safari on iOS ignores that
 * setting and lays the keyboard over the page; there the visual viewport shrinks instead, and the inset is the part of
 * the layout viewport under the keyboard, so the bar can move up by it.
 */
export function useKeyboardInset(ref: RefObject<HTMLElement | null>, active: boolean) {
  useEffect(() => {
    const element = ref.current;
    const viewport = window.visualViewport;
    if (!active || !element || !viewport) return;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        // A pinch zoom shrinks the visual viewport too; only a keyboard does it at scale 1.
        const covered = viewport.scale > 1.01 ? 0 : window.innerHeight - viewport.height - viewport.offsetTop;
        const inset = Math.max(0, Math.round(covered));
        element.style.setProperty("--keyboard-inset", `${inset}px`);
      });
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      cancelAnimationFrame(frame);
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      element.style.removeProperty("--keyboard-inset");
    };
  }, [ref, active]);
}
