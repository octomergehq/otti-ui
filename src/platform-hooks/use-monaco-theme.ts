import { useThemeState } from "./use-theme";

export function useMonacoTheme(enabled = true): "vs-dark" | "light" {
  const { resolvedTheme } = useThemeState();
  if (!enabled) return "vs-dark";
  return resolvedTheme === "dark" ? "vs-dark" : "light";
}
