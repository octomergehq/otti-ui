import { applyThemeToDocument, readStoredThemePreference } from "./theme";

// Runs synchronously before first paint to prevent a flash of the wrong color mode.
applyThemeToDocument(readStoredThemePreference());
