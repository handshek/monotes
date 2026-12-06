"use client";

import { useEffect, useState, type RefObject } from "react";

/*
 * Milliseconds since a looping illustration started, advanced only while it is
 * on screen and the tab is visible, in `step` ms ticks so React redraws at most
 * 1000 / step times a second. People who ask for reduced motion keep `still`,
 * which is also what the server renders.
 */
export function useLoopClock(target: RefObject<HTMLElement | null>, still: number, step = 50) {
  const [time, setTime] = useState(still);

  useEffect(() => {
    const element = target.current;
    if (!element || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let frame = 0;
    let start = 0;
    let elapsed = 0;
    let shown = -1;
    let visible = false;

    const tick = (now: number) => {
      if (!start) start = now - elapsed;
      elapsed = now - start;
      const next = Math.floor(elapsed / step) * step;
      if (next !== shown) {
        shown = next;
        setTime(next);
      }
      frame = requestAnimationFrame(tick);
    };
    const play = () => {
      if (frame || !visible || document.hidden) return;
      start = 0;
      frame = requestAnimationFrame(tick);
    };
    const pause = () => {
      cancelAnimationFrame(frame);
      frame = 0;
    };

    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) play();
      else pause();
    });
    observer.observe(element);
    const onVisibility = () => (document.hidden ? pause() : play());
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      pause();
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [target, step]);

  return time;
}
