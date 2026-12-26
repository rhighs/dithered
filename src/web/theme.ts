import * as Schema from "effect/Schema";
import { useCallback, useEffect, useState } from "react";
import { decodeOrNull } from "../core/decode.ts";
import { bestEffort } from "../core/safety.ts";

const ThemePreferenceSchema = Schema.Literals(["system", "light", "dark"]);

export type ThemePreference = typeof ThemePreferenceSchema.Type;

export type ResolvedTheme = "light" | "dark";

const THEME_KEY = "dithered:theme";

const LEGACY_THEME_KEY = "dither-avatar:theme";

const DARK_QUERY = "(prefers-color-scheme: dark)";

function readStoredPreference(): ThemePreference {
  const stored = bestEffort("theme storage may be blocked", () => {
    return localStorage.getItem(THEME_KEY) ?? localStorage.getItem(LEGACY_THEME_KEY);
  });

  return decodeOrNull(ThemePreferenceSchema, stored) ?? "system";
}

function resolveTheme(preference: ThemePreference): ResolvedTheme {
  if (preference !== "system") {
    return preference;
  }

  return window.matchMedia(DARK_QUERY).matches ? "dark" : "light";
}

function themeColorMedia(scheme: string | undefined, preference: ThemePreference): string {
  if (preference === "system") {
    return `(prefers-color-scheme: ${scheme})`;
  }

  return scheme === preference ? "all" : "not all";
}

function applyThemeColor(preference: ThemePreference): void {
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    meta.media = themeColorMedia(meta.dataset["scheme"], preference);
  }
}

export function useTheme(): {
  preference: ThemePreference;
  resolved: ResolvedTheme;
  setPreference: (next: ThemePreference) => void;
} {
  const [preference, setPreferenceState] = useState<ThemePreference>(readStoredPreference);
  const [resolved, setResolved] = useState<ResolvedTheme>(() =>
    resolveTheme(readStoredPreference()),
  );

  useEffect(() => {
    const root = document.documentElement;
    if (preference === "system") {
      delete root.dataset["theme"];
    } else {
      root.dataset["theme"] = preference;
    }

    applyThemeColor(preference);
    setResolved(resolveTheme(preference));

    if (preference !== "system") {
      return;
    }

    const media = window.matchMedia(DARK_QUERY);
    const onChange = (): void => setResolved(resolveTheme("system"));
    media.addEventListener("change", onChange);

    return () => media.removeEventListener("change", onChange);
  }, [preference]);

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next);
    bestEffort("theme storage may be blocked", () => {
      localStorage.setItem(THEME_KEY, next);
    });
  }, []);

  return { preference, resolved, setPreference };
}
