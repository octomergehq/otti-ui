/**
 * Pierre's diffs (@pierre/diffs) and trees (@pierre/trees) in the app's look. Both draw into a shadow root, which
 * the page's CSS doesn't reach: what they take from the app goes in through CSS custom properties on their host
 * elements, which do cross into it (the app's own, `--background` and the rest, inherit too).
 *
 * - The colour mode is the app's (`useThemeState`), which the reader may set apart from the system's: a diff takes it
 *   as its `themeType`, a tree as its host's `color-scheme`, so neither follows `prefers-color-scheme` by itself.
 * - Code is highlighted by GitHub's light and dark themes, as the app's other highlighted code is
 *   (src/lib/syntax-highlight.ts), on the app's own background, in its code font (Fira Code).
 * - Pierre colors diffs with Highlights, its WebAssembly highlighter, in the diff workers, whose scripts' policy allows
 *   WebAssembly (./highlight-pool.ts). The page's policy refuses it: on the page, Pierre uses Shiki's JavaScript regex
 *   engine (`shiki-js`), for a diff's plain rows and where the workers can't run.
 * - Files have Pierre's icons, its complete set in colour (`TREE_ICONS`): in its trees, and beside them where a file is
 *   named (`FileTypeIcon`, ./file-icon.tsx).
 */
import type { CSSProperties } from "react";
import type { FileTreeIconConfig } from "@pierre/trees";
import { useThemeState } from "@/platform-hooks/use-theme";

export type CodeThemeType = "light" | "dark";

/** Shiki's themes for the code in diffs. */
export const CODE_THEMES = { light: "github-light-default", dark: "github-dark-default" } as const;

/** Files' icons: Pierre's complete set, each kind in its colour. The trees take it, and so does `FileTypeIcon`, so a file
 * has the same icon wherever it is named. */
export const TREE_ICONS = { set: "complete", colored: true } as const satisfies FileTreeIconConfig;

export const CODE_FONT = 'var(--font-mono, "Fira Code Variable", "Fira Code", ui-monospace, SFMono-Regular, Menlo, monospace)';
export const TEXT_FONT = 'var(--font-sans, "Inter Variable", "Inter", ui-sans-serif, system-ui, sans-serif)';

/** The app's colour mode, which diffs and trees take instead of the system's. */
export function useCodeThemeType(): CodeThemeType {
  return useThemeState().resolvedTheme;
}

/**
 * The app's change colours (the Git page's: emerald for added, amber for modified, red for deleted, sky for renamed,
 * orange for unmerged), darker on light for their contrast as text. Diffs' own line colours come from their theme.
 */
export const CHANGE_COLORS: Record<CodeThemeType, { added: string; modified: string; deleted: string; renamed: string; unmerged: string; typeChanged: string }> = {
  light: { added: "#047857", modified: "#b45309", deleted: "#b91c1c", renamed: "#0369a1", unmerged: "#c2410c", typeChanged: "#6d28d9" },
  dark: { added: "#34d399", modified: "#fbbf24", deleted: "#f87171", renamed: "#38bdf8", unmerged: "#fb923c", typeChanged: "#a78bfa" },
};

/**
 * A diff's host style: the code font at `fontSize`/`lineHeight` (px) on `background` (the page's by default), the
 * headers and separators in the text font.
 */
export function diffHostStyle({
  fontSize = 12,
  lineHeight = 18,
  background = "var(--background)",
}: { fontSize?: number; lineHeight?: number; background?: string } = {}): CSSProperties {
  return {
    "--diffs-font-family": CODE_FONT,
    "--diffs-header-font-family": TEXT_FONT,
    "--diffs-font-size": `${fontSize}px`,
    "--diffs-line-height": `${lineHeight}px`,
    "--diffs-tab-size": "2",
    // Both: the colour mode in force picks one (`light-dark()`), and either is the page's now.
    "--diffs-light-bg": background,
    "--diffs-dark-bg": background,
  } as CSSProperties;
}

/**
 * A tree's host style in the app's colour mode (`themeType`): the text font at the app's list size, rows on
 * `background` (none of their own by default), the chosen row as the app's lists mark theirs (muted), the app's focus
 * ring and the app's change colours (`--change-*` too, for row decorations).
 */
export function treeHostStyle(themeType: CodeThemeType, { background = "transparent" }: { background?: string } = {}): CSSProperties {
  const colors = CHANGE_COLORS[themeType];
  return {
    // The tree's own `light-dark()` colours follow it, as the app's do.
    colorScheme: themeType,
    "--trees-font-family-override": TEXT_FONT,
    "--trees-font-size-override": "13px",
    "--trees-padding-inline-override": "4px",
    "--trees-bg-override": background,
    "--trees-fg-override": "var(--foreground)",
    "--trees-fg-muted-override": "var(--muted-foreground)",
    "--trees-bg-muted-override": "color-mix(in oklab, var(--muted) 70%, transparent)",
    "--trees-selected-bg-override": "var(--muted)",
    "--trees-selected-fg-override": "var(--foreground)",
    "--trees-selected-focused-border-color-override": "var(--ring)",
    "--trees-focus-ring-color-override": "var(--ring)",
    "--trees-border-color-override": "var(--border)",
    "--trees-indent-guide-bg-override": "var(--border)",
    "--trees-search-bg-override": "var(--background)",
    "--trees-search-fg-override": "var(--foreground)",
    "--trees-input-bg-override": "var(--background)",
    "--trees-scrollbar-thumb-override": "color-mix(in oklab, var(--muted-foreground) 35%, transparent)",
    "--trees-status-added-override": colors.added,
    "--trees-status-modified-override": colors.modified,
    "--trees-status-deleted-override": colors.deleted,
    "--trees-status-renamed-override": colors.renamed,
    "--trees-status-untracked-override": colors.added,
    "--trees-status-ignored-override": "var(--muted-foreground)",
    "--change-added": colors.added,
    "--change-modified": colors.modified,
    "--change-deleted": colors.deleted,
    "--change-renamed": colors.renamed,
    "--change-unmerged": colors.unmerged,
    "--change-type-changed": colors.typeChanged,
  } as CSSProperties;
}

/** A tree's rows at the app's heights: 24 px under a pointer, 36 px under a finger. */
export function treeDensity(): "compact" | "relaxed" {
  return typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches ? "relaxed" : "compact";
}
