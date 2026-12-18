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
