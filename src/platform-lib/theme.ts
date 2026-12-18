/**
 * Color mode state (`light`, `dark`, `system`): keeps `document.documentElement`'s
 * `.dark` class and `color-scheme` synchronized with the account's preference,
 * the browser's `prefers-color-scheme` media query, and other tabs via
 * `localStorage`.
 *
 * Kept dependency-free so `theme-init.ts` can run synchronously in `<head>`
 * before first paint without bundling React or Zod.
 */

export const THEME_STORAGE_KEY = "r5d:theme";

export type ThemePreference = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

export type ThemeState = {
  preference: ThemePreference;
  systemTheme: ResolvedTheme;
  resolvedTheme: ResolvedTheme;
};

const DARK_MEDIA_QUERY = "(prefers-color-scheme: dark)";

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === "light" || value === "dark" || value === "system";
}

export function parseThemePreference(value: unknown): ThemePreference | null {
  return isThemePreference(value) ? value : null;
}

export function themePreferenceLabel(preference: ThemePreference): string {
  switch (preference) {
    case "light":
      return "Light";
    case "dark":
      return "Dark";
    case "system":
      return "System";
  }
}

export function getSystemTheme(): ResolvedTheme {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return "light";
  return window.matchMedia(DARK_MEDIA_QUERY).matches ? "dark" : "light";
}

export function resolveTheme(preference: ThemePreference, systemTheme: ResolvedTheme = getSystemTheme()): ResolvedTheme {
  if (preference === "dark") return "dark";
  if (preference === "light") return "light";
  return systemTheme;
}

export function readStoredThemePreference(): ThemePreference {
  if (typeof localStorage === "undefined") return "system";
  try {
    return parseThemePreference(localStorage.getItem(THEME_STORAGE_KEY)) ?? "system";
  } catch {
    return "system";
  }
}

export function writeStoredThemePreference(preference: ThemePreference): void {
  if (typeof localStorage === "undefined") return;
  try {
    if (localStorage.getItem(THEME_STORAGE_KEY) !== preference) {
      localStorage.setItem(THEME_STORAGE_KEY, preference);
    }
  } catch {
    /* Storage may be unavailable. */
  }
}

export function clearStoredThemePreference(): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.removeItem(THEME_STORAGE_KEY);
  } catch {
    /* Storage may be unavailable. */
  }
}

export function applyThemeToDocument(
  preference: ThemePreference,
  root: HTMLElement | null = typeof document !== "undefined" ? document.documentElement : null,
  systemTheme: ResolvedTheme = getSystemTheme(),
): ResolvedTheme {
  const resolved = resolveTheme(preference, systemTheme);
  if (!root) return resolved;
  const wantDark = resolved === "dark";
  if (root.classList.contains("dark") !== wantDark) root.classList.toggle("dark", wantDark);
  if (root.style.colorScheme !== resolved) root.style.colorScheme = resolved;
  return resolved;
}

let state: ThemeState | null = null;
let listenersAttached = false;
const listeners = new Set<() => void>();

function initState(): ThemeState {
  if (state) return state;
  const preference = readStoredThemePreference();
  const systemTheme = getSystemTheme();
  state = { preference, systemTheme, resolvedTheme: resolveTheme(preference, systemTheme) };
  return state;
}

function updateState(nextPreference: ThemePreference, nextSystemTheme: ResolvedTheme): ThemeState {
  const current = initState();
  const nextResolved = resolveTheme(nextPreference, nextSystemTheme);
  if (
    current.preference === nextPreference &&
    current.systemTheme === nextSystemTheme &&
    current.resolvedTheme === nextResolved
  ) {
    applyThemeToDocument(nextPreference, undefined, nextSystemTheme);
    return current;
  }
  state = { preference: nextPreference, systemTheme: nextSystemTheme, resolvedTheme: nextResolved };
  applyThemeToDocument(nextPreference, undefined, nextSystemTheme);
  for (const listener of listeners) listener();
  return state;
}

/** Ensures OS color-scheme and cross-tab storage listeners are active and applies the current theme to the document. */
export function startThemeSync(): ThemeState {
  const current = initState();
  applyThemeToDocument(current.preference, undefined, current.systemTheme);
  if (listenersAttached || typeof window === "undefined") return current;
  listenersAttached = true;

  if (typeof window.matchMedia === "function") {
    const mediaQuery = window.matchMedia(DARK_MEDIA_QUERY);
    const onMediaChange = () => {
      const latest = initState();
      updateState(latest.preference, mediaQuery.matches ? "dark" : "light");
    };
    mediaQuery.addEventListener("change", onMediaChange);
  }

  window.addEventListener("storage", (event) => {
    if (event.key !== null && event.key !== THEME_STORAGE_KEY) return;
    const latest = initState();
    const nextPreference = parseThemePreference(event.newValue) ?? "system";
    updateState(nextPreference, latest.systemTheme);
  });

  return current;
}

export function getThemeState(): ThemeState {
  return initState();
}

export function subscribeTheme(listener: () => void): () => void {
  startThemeSync();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setThemePreference(preference: ThemePreference, options: { persist?: boolean } = {}): ThemeState {
  const { persist = true } = options;
  if (persist) writeStoredThemePreference(preference);
  const current = initState();
  return updateState(preference, current.systemTheme);
}

export function resetThemeToSystem(options: { clearStorage?: boolean } = {}): ThemeState {
  if (options.clearStorage) clearStoredThemePreference();
  const current = initState();
  return updateState("system", current.systemTheme);
}
