import { useCallback, useEffect, useState } from "react";
import {
  clampSidebarWidth,
  DEFAULT_SIDEBAR_WIDTH,
  getSidebarMaxWidth,
  MAX_SIDEBAR_WIDTH,
  parseSidebarWidth,
  SIDEBAR_WIDTH_STORAGE_KEY,
} from "./sidebar-width";

function readSidebarWidth(): number {
  try {
    return parseSidebarWidth(localStorage.getItem(SIDEBAR_WIDTH_STORAGE_KEY));
  } catch {
    return DEFAULT_SIDEBAR_WIDTH;
  }
}

function readMaxWidth(): number {
  return typeof window === "undefined" ? MAX_SIDEBAR_WIDTH : getSidebarMaxWidth(document.documentElement.clientWidth);
}

const SIDEBAR_HIDDEN_STORAGE_KEY = "r5d:sidebar-hidden";

function readSidebarShown(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_HIDDEN_STORAGE_KEY) === null;
  } catch {
    return true;
  }
}

/** Whether the sidebar shows beside the page on a wide window, or is hidden to its column of icons, and the change
 * between them. The device remembers it, as it does the width. */
export function useSidebarShown() {
  const [shown, setShown] = useState(readSidebarShown);
  const toggle = useCallback(() => {
    setShown((previous) => {
      try {
        if (previous) localStorage.setItem(SIDEBAR_HIDDEN_STORAGE_KEY, "1");
        else localStorage.removeItem(SIDEBAR_HIDDEN_STORAGE_KEY);
      } catch {
        // Storage may be unavailable.
      }
      return !previous;
    });
  }, []);
  return [shown, toggle] as const;
}

// Keep the preference separate from its viewport-constrained size: shrinking a
// window (or visiting mobile) must not overwrite the user's desktop choice.
export function useSidebarWidth() {
  const [preferredWidth, setPreferredWidth] = useState(readSidebarWidth);
  const [maxWidth, setMaxWidth] = useState(readMaxWidth);

  useEffect(() => {
    const updateMaxWidth = () => setMaxWidth(readMaxWidth());
    updateMaxWidth();
    window.addEventListener("resize", updateMaxWidth);
    return () => window.removeEventListener("resize", updateMaxWidth);
  }, []);

  const setWidth = useCallback((width: number) => {
    const nextWidth = clampSidebarWidth(width, readMaxWidth());
    setPreferredWidth(nextWidth);
    try {
      localStorage.setItem(SIDEBAR_WIDTH_STORAGE_KEY, String(nextWidth));
    } catch {
      // Still allow resizing when browser storage is disabled or full.
    }
  }, []);

  return { width: clampSidebarWidth(preferredWidth, maxWidth), maxWidth, setWidth };
}
