import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { api, queryClient } from "@/api/client";
import { toast } from "@/components/ui/toast";
import {
  THEME_STORAGE_KEY,
  getThemeState,
  parseThemePreference,
  resetThemeToSystem,
  setThemePreference,
  startThemeSync,
  subscribeTheme,
  themePreferenceLabel,
  type ThemePreference,
  type ThemeState,
} from "@/platform-lib/theme";

const SETTINGS_QUERY_KEY = ["getSettings"] as const;
const SERVER_THEME_STATE: ThemeState = { preference: "system", systemTheme: "light", resolvedTheme: "light" };

type SettingsCache = { status: number; payload: { theme?: ThemePreference } };

/** Single-flight save coordination so rapid clicks never race or reorder on the server. */
let saveInFlight = false;
let queuedPreference: ThemePreference | null = null;
let lastConfirmedTheme: ThemePreference | null = null;

/** Subscribe to the active color mode preference, OS theme, and resolved light/dark theme. */
export function useThemeState(): ThemeState {
  return useSyncExternalStore(subscribeTheme, getThemeState, () => SERVER_THEME_STATE);
}

/**
 * Keeps the document's color mode aligned with the signed-in account's saved
 * preference, OS changes (when in `system` mode), and changes made in other tabs.
 */
export function useSyncAccountTheme({ enabled, signedOut }: { enabled: boolean; signedOut: boolean }): void {
  useEffect(() => {
    startThemeSync();
  }, []);

  const settingsQuery = api.getSettings.useQuery({
    queryKey: [...SETTINGS_QUERY_KEY],
    queryData: {},
    enabled,
  });

  const serverTheme = settingsQuery.data?.status === 200 ? (parseThemePreference(settingsQuery.data.payload.theme) ?? "system") : null;

  useEffect(() => {
    if (!enabled || !serverTheme) return;
    if (saveInFlight || queuedPreference !== null) return;
    lastConfirmedTheme = serverTheme;
    setThemePreference(serverTheme, { persist: true });
  }, [enabled, serverTheme]);

  useEffect(() => {
    if (!signedOut) return;
    lastConfirmedTheme = null;
    queuedPreference = null;
    resetThemeToSystem({ clearStorage: true });
  }, [signedOut]);

  // Keep the cached React Query settings aligned when another tab changes the theme.
  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;
    const onStorage = (event: StorageEvent) => {
      if (event.key !== THEME_STORAGE_KEY) return;
      const next = parseThemePreference(event.newValue);
      if (!next) return;
      queryClient.setQueryData<SettingsCache>(SETTINGS_QUERY_KEY, (data) =>
        data?.status === 200 ? { ...data, payload: { ...data.payload, theme: next } } : data,
      );
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [enabled]);
}

/**
 * Save a color mode choice for the signed-in account: applies immediately and
 * persists with a single-flight latest-wins queue so rapid toggles never race.
 */
export function useSaveThemePreference() {
  const { mutateAsync } = api.updateSettings.useMutation();
  const [saving, setSaving] = useState(false);

  const save = useCallback(
    async (next: ThemePreference) => {
      const current = getThemeState().preference;
      if (next === current && !saveInFlight && queuedPreference === null) return;

      const fallback = lastConfirmedTheme ?? current;
      setThemePreference(next, { persist: true });
      queryClient.setQueryData<SettingsCache>(SETTINGS_QUERY_KEY, (data) =>
        data?.status === 200 ? { ...data, payload: { ...data.payload, theme: next } } : data,
      );

      if (saveInFlight) {
        queuedPreference = next;
        return;
      }

      saveInFlight = true;
      setSaving(true);
      let target: ThemePreference | null = next;

      try {
        await queryClient.cancelQueries({ queryKey: SETTINGS_QUERY_KEY });
        if (queuedPreference !== null) {
          target = queuedPreference;
          queuedPreference = null;
        }
        while (target !== null) {
          const savingTarget = target;
          queuedPreference = null;
          try {
            const response = await mutateAsync({ body: { theme: savingTarget } });
            if (response.status !== 200) throw new Error("Failed to save color mode");
            const confirmed = parseThemePreference(response.payload.theme) ?? savingTarget;
            lastConfirmedTheme = confirmed;
            if (queuedPreference === null) {
              queryClient.setQueryData(SETTINGS_QUERY_KEY, response);
              setThemePreference(confirmed, { persist: true });
              toast(`Color mode set to ${themePreferenceLabel(confirmed)}`);
            }
          } catch {
            if (queuedPreference === null) {
              const rollbackTo = lastConfirmedTheme ?? fallback;
              setThemePreference(rollbackTo, { persist: true });
              queryClient.setQueryData<SettingsCache>(SETTINGS_QUERY_KEY, (data) =>
                data?.status === 200 ? { ...data, payload: { ...data.payload, theme: rollbackTo } } : data,
              );
              toast.error("Could not save color mode", "Please try again.");
            }
          }
          target = queuedPreference;
        }
      } finally {
        saveInFlight = false;
        setSaving(false);
        void queryClient.invalidateQueries({ queryKey: SETTINGS_QUERY_KEY });
      }
    },
    [mutateAsync],
  );

  return { save, isPending: saving };
}
