export const SIDEBAR_WIDTH_STORAGE_KEY = "r5d:sidebar-width";
export const DEFAULT_SIDEBAR_WIDTH = 288;
export const MIN_SIDEBAR_WIDTH = 240;
export const MAX_SIDEBAR_WIDTH = 480;
const MIN_MAIN_CONTENT_WIDTH = 480;

export function getSidebarMaxWidth(viewportWidth: number): number {
  return Math.max(MIN_SIDEBAR_WIDTH, Math.min(MAX_SIDEBAR_WIDTH, viewportWidth - MIN_MAIN_CONTENT_WIDTH));
}

export function clampSidebarWidth(width: number, maxWidth = MAX_SIDEBAR_WIDTH): number {
  return Math.round(Math.max(MIN_SIDEBAR_WIDTH, Math.min(maxWidth, Number.isFinite(width) ? width : DEFAULT_SIDEBAR_WIDTH)));
}

export function parseSidebarWidth(stored: string | null): number {
  const width = Number(stored);
  return stored?.trim() && Number.isFinite(width) && width > 0 ? clampSidebarWidth(width) : DEFAULT_SIDEBAR_WIDTH;
}
