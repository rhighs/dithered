import { useCallback, useSyncExternalStore } from "react";
import type { Params } from "../core/params.ts";

export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const media = matchMedia(query);
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    },
    [query],
  );

  return useSyncExternalStore(subscribe, () => matchMedia(query).matches);
}

export const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

export function useScrollPreview({ animate, drive }: Params): boolean {
  const reduced = useMediaQuery(REDUCED_MOTION);
  return animate && drive === "scroll" && !reduced;
}
