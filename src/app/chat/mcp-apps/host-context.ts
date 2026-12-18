import type {
  McpUiDisplayMode,
  McpUiHostContext,
  McpUiStyleVariableKey,
  McpUiHostCapabilities,
  McpUiStyles,
} from "@modelcontextprotocol/ext-apps/app-bridge";

/**
 * Host context r5d gives MCP App views (SEP-1865 "Host Context"): theme,
 * r5d's design tokens as the standardized CSS variables, locale, time zone,
 * platform and the container the view gets. Everything here is derived from
 * the page; nothing identifies the user or carries credentials.
 */

export const HOST_INFO = { name: "r5d", version: "1.0.0" } as const;

/** What r5d offers views. Model context updates are not advertised: r5d never adds view content to the model silently. */
export const HOST_CAPABILITIES: McpUiHostCapabilities = {
  openLinks: {},
  serverTools: {},
  serverResources: {},
  logging: {},
  message: { text: {} },
};

/** Display modes r5d offers. Which of them a view gets depends on what it declares (`viewDisplayModes`). */
export const HOST_DISPLAY_MODES: McpUiDisplayMode[] = ["inline", "fullscreen", "pip"];

export const INLINE_MAX_HEIGHT = 720;
export const PIP_SIZE = { width: 420, height: 300 } as const;
export const FRAME_HEADER_HEIGHT = 32;

export function currentTheme(root: HTMLElement = document.documentElement): "light" | "dark" {
  return root.classList.contains("dark") ? "dark" : "light";
}

/** r5d token (or literal) for each standardized variable r5d provides. */
const TOKEN_MAP: Partial<Record<McpUiStyleVariableKey, string>> = {
  "--color-background-primary": "var(--background)",
  "--color-background-secondary": "var(--card)",
  "--color-background-tertiary": "var(--muted)",
  "--color-background-inverse": "var(--foreground)",
  "--color-background-ghost": "transparent",
  "--color-background-info": "var(--secondary)",
  "--color-background-danger": "var(--destructive)",
  "--color-background-success": "var(--chart-3)",
  "--color-background-warning": "var(--chart-4)",
  "--color-background-disabled": "var(--muted)",
  "--color-text-primary": "var(--foreground)",
  "--color-text-secondary": "var(--muted-foreground)",
  "--color-text-tertiary": "var(--muted-foreground)",
  "--color-text-inverse": "var(--background)",
  "--color-text-info": "var(--primary)",
  "--color-text-danger": "var(--destructive)",
  "--color-text-success": "var(--chart-3)",
  "--color-text-warning": "var(--chart-4)",
  "--color-text-disabled": "var(--muted-foreground)",
  "--color-text-ghost": "var(--muted-foreground)",
  "--color-border-primary": "var(--border)",
  "--color-border-secondary": "var(--input)",
  "--color-border-tertiary": "var(--border)",
  "--color-border-inverse": "var(--foreground)",
  "--color-border-ghost": "transparent",
  "--color-border-info": "var(--primary)",
  "--color-border-danger": "var(--destructive)",
  "--color-border-success": "var(--chart-3)",
  "--color-border-warning": "var(--chart-4)",
  "--color-border-disabled": "var(--muted)",
  "--color-ring-primary": "var(--ring)",
  "--color-ring-secondary": "var(--muted-foreground)",
  "--color-ring-inverse": "var(--background)",
  "--color-ring-info": "var(--primary)",
  "--color-ring-danger": "var(--destructive)",
  "--color-ring-success": "var(--chart-3)",
  "--color-ring-warning": "var(--chart-4)",
  // Views cannot load r5d's font files (their CSP never reaches r5d), so the
  // stacks name r5d's fonts first and fall back to system fonts.
  "--font-sans": '"Inter Variable", "Inter", ui-sans-serif, system-ui, sans-serif',
  "--font-mono": '"Fira Code Variable", "Fira Code", ui-monospace, SFMono-Regular, Menlo, monospace',
  "--font-weight-normal": "400",
  "--font-weight-medium": "500",
  "--font-weight-semibold": "600",
  "--font-weight-bold": "700",
  "--font-text-xs-size": "0.75rem",
  "--font-text-sm-size": "0.875rem",
  "--font-text-md-size": "1rem",
  "--font-text-lg-size": "1.125rem",
  "--font-heading-xs-size": "0.875rem",
  "--font-heading-sm-size": "1rem",
  "--font-heading-md-size": "1.125rem",
  "--font-heading-lg-size": "1.25rem",
  "--font-heading-xl-size": "1.5rem",
  "--font-heading-2xl-size": "1.875rem",
  "--font-heading-3xl-size": "2.25rem",
  "--font-text-xs-line-height": "1rem",
  "--font-text-sm-line-height": "1.25rem",
  "--font-text-md-line-height": "1.5rem",
  "--font-text-lg-line-height": "1.75rem",
  "--font-heading-xs-line-height": "1.25rem",
  "--font-heading-sm-line-height": "1.5rem",
  "--font-heading-md-line-height": "1.75rem",
  "--font-heading-lg-line-height": "1.75rem",
  "--font-heading-xl-line-height": "2rem",
  "--font-heading-2xl-line-height": "2.25rem",
  "--font-heading-3xl-line-height": "2.5rem",
  "--border-radius-xs": "calc(var(--radius) - 6px)",
  "--border-radius-sm": "calc(var(--radius) - 4px)",
  "--border-radius-md": "calc(var(--radius) - 2px)",
  "--border-radius-lg": "var(--radius)",
  "--border-radius-xl": "calc(var(--radius) + 4px)",
  "--border-radius-full": "9999px",
  "--border-width-regular": "1px",
  "--shadow-hairline": "0 0 0 1px var(--border)",
  "--shadow-sm": "var(--shadow-sm)",
  "--shadow-md": "var(--shadow-md)",
  "--shadow-lg": "var(--shadow-lg)",
};

/**
 * Resolve `var(--token)` references against the page's computed custom
 * properties, so a view receives concrete values for the current theme.
 */
export function resolveTokenValue(value: string, lookup: (name: string) => string): string {
  return value.replace(/var\((--[a-z0-9-]+)\)/g, (_, name: string) => lookup(name).trim() || "initial");
}

export function hostStyleVariables(root: HTMLElement = document.documentElement): McpUiStyles {
  const computed = getComputedStyle(root);
  const lookup = (name: string) => computed.getPropertyValue(name);
  const variables: Partial<McpUiStyles> = {};
  for (const [key, value] of Object.entries(TOKEN_MAP) as Array<[McpUiStyleVariableKey, string]>) variables[key] = resolveTokenValue(value, lookup);
  return variables as McpUiStyles;
}

function media(query: string): boolean {
  return typeof matchMedia === "function" && matchMedia(query).matches;
}

export function hostPlatform(): "web" | "mobile" {
  return media("(pointer: coarse)") && media("(max-width: 767px)") ? "mobile" : "web";
}

export type ContainerDimensions = NonNullable<McpUiHostContext["containerDimensions"]>;

export function containerDimensionsFor(mode: McpUiDisplayMode, width: number): ContainerDimensions {
  const roundedWidth = Math.max(1, Math.round(width));
  if (mode === "fullscreen") return { width: Math.max(1, Math.round(window.innerWidth)), height: Math.max(1, Math.round(window.innerHeight - FRAME_HEADER_HEIGHT)) };
  if (mode === "pip") return { width: roundedWidth, height: PIP_SIZE.height - FRAME_HEADER_HEIGHT };
  return { width: roundedWidth, maxHeight: INLINE_MAX_HEIGHT };
}

export function buildHostContext(options: {
  tool: NonNullable<McpUiHostContext["toolInfo"]>["tool"];
  toolCallId: string;
  displayMode: McpUiDisplayMode;
  availableDisplayModes: McpUiDisplayMode[];
  containerDimensions: ContainerDimensions;
}): McpUiHostContext {
  return {
    toolInfo: { id: options.toolCallId, tool: options.tool },
    theme: currentTheme(),
    styles: { variables: hostStyleVariables() },
    displayMode: options.displayMode,
    availableDisplayModes: options.availableDisplayModes,
    containerDimensions: options.containerDimensions,
    locale: navigator.language,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    userAgent: HOST_INFO.name,
    platform: hostPlatform(),
    deviceCapabilities: { touch: media("(pointer: coarse)") || navigator.maxTouchPoints > 0, hover: media("(hover: hover)") },
  };
}

/**
 * Modes r5d may put a view in, by the view's `appCapabilities.availableDisplayModes`:
 * every mode r5d offers when the view declares no list (SEP-1865 binds a host
 * only to a list the view sets), otherwise the offered modes it lists, even
 * none. `inline` is always among them: every view starts there and can return.
 */
export function viewDisplayModes(declared: readonly string[] | undefined): McpUiDisplayMode[] {
  if (declared === undefined) return [...HOST_DISPLAY_MODES];
  return HOST_DISPLAY_MODES.filter((mode) => mode === "inline" || declared.includes(mode));
}
