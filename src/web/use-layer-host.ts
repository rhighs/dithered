import { useSyncExternalStore } from "react";

function subscribe(onChange: () => void): () => void {
  document.addEventListener("toggle", onChange, true);
  return () => document.removeEventListener("toggle", onChange, true);
}

export function useLayerHost(): Element | null {
  return useSyncExternalStore(
    subscribe,
    () =>
      document.querySelector("dialog:modal") ??
      document.querySelector(":is(nav, aside):popover-open"),
  );
}
