import { useCallback, useEffect, useState } from "react";


export type ThemePreference = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";

const KEY = "dithered:theme";
const OLD_KEY = "dither-avatar:theme";
const QUERY = "(prefers-color-scheme: dark)";

function read(): ThemePreference {
  let preference: ThemePreference = "system";
  bestEffort("theme: storage can be blocked; fall back to the system", () => {
    const stored = localStorage.getItem(KEY) ?? localStorage.getItem(OLD_KEY);
    if (stored === "light" || stored === "dark" || stored === "system") preference = stored;
  });
  return preference;
}

function resolve(preference: ThemePreference): ResolvedTheme {
  if (preference !== "system") return preference;
  return window.matchMedia(QUERY).matches ? "dark" : "light";
}

/**
 * The colour theme.
 *
 * `system` leaves the root unstamped so the stylesheet follows the operating
 * system through `prefers-color-scheme`; an explicit choice stamps
 * `data-theme`, which wins in both directions. index.html applies the stored
 * choice before first paint so a dark shell never flashes white.
 */
export function useTheme(): {
  preference: ThemePreference;
  resolved: ResolvedTheme;
  setPreference: (next: ThemePreference) => void;
} {
  const [preference, setPreferenceState] = useState<ThemePreference>(read);
  const [resolved, setResolved] = useState<ResolvedTheme>(() => resolve(read()));

  useEffect(() => {
    const root = document.documentElement;
    if (preference === "system") delete root.dataset.theme;
    else root.dataset.theme = preference;
    setResolved(resolve(preference));

    if (preference !== "system") return;
    const media = window.matchMedia(QUERY);
    const onChange = (): void => setResolved(resolve("system"));
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [preference]);

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next);
    bestEffort("theme: unsaved, the choice still applies for this session", () => localStorage.setItem(KEY, next));
  }, []);

  return { preference, resolved, setPreference };
}

/** Run `fn`, logging rather than throwing: storage can be blocked. */
function bestEffort(reason: string, fn: () => void): void {
  try {
    fn();
  } catch (error) {
    console.debug(reason, error);
  }
}
