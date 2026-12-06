import { useMediaQuery } from "./use-media-query";

export function useBreakpoint(breakpoint: number) {
  return useMediaQuery(`(max-width: ${breakpoint - 1}px)`);
}
