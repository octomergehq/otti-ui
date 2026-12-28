/**
 * One browser as the composer's browser menu lists it (BrowserSelector) and
 * as "Connect a browser" previews the browser it connected: a status dot, the
 * browser by its machine's host name, and one line under it: the platform,
 * Chrome (or that a newer one is out, which it can't take by itself) and
 * "default" while it is connected, else why it can't be used now
 * (not responding, reconnecting, disconnected, update required).
 *
 * `actions` sit at the row's end, outside anything that selects: Use, and the
 * browser's settings cog (worker-row.tsx `MachineSettingsButton`, which shows
 * while the row is hovered or focused: the row is its `group/row`). A green
 * dot means ready; words are for what is not.
 *
 * Every view of the account's browsers (this menu, its dialogs, Settings →
 * Browser) reads them with `browserPolling` and judges each read at
 * `machineReadNow`, so they agree with each other and with what browser
 * tools see.
 */
import { Fragment, type ReactNode } from "react";
import { chromeUpdate, chromeUpdateSteps } from "@ricsam/r5d-api/chrome-update";
import { type client } from "@/api/client";
import { cn } from "@/lib/utils";
import { hostInfoString } from "@/app/settings/machines/client-info";
import { KeptAwakeMark } from "@/app/components/KeepAwakeField";
import { browserReconnecting, lastSeenText, observedLiveness, type ResourceLiveness } from "../../../shared/external-freshness";

export type BrowserSummary = Awaited<ReturnType<typeof client.getUserBrowsers>>["payload"]["browsers"][number];

/** How often a hidden page reads its browsers: a background tab, or a minimized window that nothing keeps visible, still follows them; a page shown again reads at once. */
const HIDDEN_BROWSER_POLL_MS = 30_000;

/**
 * How a view of the account's browsers reads them: every `everyMs`
 * while the page shows, every 30 s while it is hidden, and at once when it
 * mounts or is enabled (a menu opening), when the page shows again and when it
 * comes back online, whatever the cached read's age. A view that read only
 * while it showed kept a read from before it was hidden.
 */
export function browserPolling(everyMs: number) {
  return {
    staleTime: 0,
    refetchInterval: () => (typeof document !== "undefined" && document.visibilityState === "hidden" ? Math.max(everyMs, HIDDEN_BROWSER_POLL_MS) : everyMs),
    refetchIntervalInBackground: true,
    refetchOnMount: "always" as const,
    refetchOnWindowFocus: "always" as const,
    refetchOnReconnect: "always" as const,
  };
}

/** A browser by its machine's host name, as Settings names it; its label without one. */
export const browserName = (browser: { hostInfo: Record<string, unknown> | null; label: string | null }) =>
  hostInfoString(browser.hostInfo, "hostname") ?? browser.label ?? "Browser";

type NamedBrowser = { id: string | null; hostInfo: Record<string, unknown> | null; label: string | null };

/**
 * Names that tell the listed browsers apart: the host name, and with it the
 * label where two browsers share a host (several browsers on one machine,
 * each with its own `--root`). For texts (toasts, dialogs); rows show the
 * host as the name and `sharedHostLabel`'s label under it, where a long name
 * would truncate before the label.
 */
export function browserDisplayNames(browsers: ReadonlyArray<NamedBrowser | null | undefined>): (browser: NamedBrowser) => string {
  const labelOf = sharedHostLabel(browsers);
  return (browser) => {
    const label = labelOf(browser);
    return label ? `${browserName(browser)} (${label})` : browserName(browser);
  };
}

/** A browser's label where another listed browser shares its host name; null where its host name alone tells it apart. */
export function sharedHostLabel(browsers: ReadonlyArray<NamedBrowser | null | undefined>): (browser: NamedBrowser) => string | null {
  const hosts = new Map<string, Set<string>>();
  for (const browser of browsers) {
    if (!browser?.id) continue;
    const name = browserName(browser);
    hosts.set(name, (hosts.get(name) ?? new Set()).add(browser.id));
  }
  return (browser) => {
    const name = browserName(browser);
    return browser.label && browser.label !== name && (hosts.get(name)?.size ?? 0) > 1 ? browser.label : null;
  };
}

const PLATFORMS: Record<string, string> = { darwin: "macOS", linux: "Linux", win32: "Windows" };

/** "macOS arm64". */
export function platformText(hostInfo: Record<string, unknown> | null): string | null {
  const platform = hostInfoString(hostInfo, "platform");
  return [platform ? (PLATFORMS[platform] ?? platform) : null, hostInfoString(hostInfo, "arch")].filter(Boolean).join(" ") || null;
}

/** "Chrome 142": the major version Chrome reports. */
export function chromeText(browser: { identity?: { chromiumVersion?: string | null } | null; hostInfo: Record<string, unknown> | null }): string | null {
  const version = browser.identity?.chromiumVersion ?? hostInfoString(browser.hostInfo, "chromiumVersion");
  return version ? `Chrome ${version.split(".")[0]}` : null;
}

/** "macOS arm64 · Chrome 142", then `more`: what a connected browser is, in a line; null when nothing is known. While a
 * newer Chrome is out that it can't take by itself (on Linux), the line starts with that, so a narrow menu doesn't cut it
 * off: what to do shows on hover, and in the browser's settings. */
export function browserDetails(browser: Parameters<typeof chromeText>[0], ...more: ReactNode[]): ReactNode {
  const update = chromeUpdate(browser), platform = platformText(browser.hostInfo);
  const known = update
    ? [
        <span className="text-amber-700 dark:text-amber-400" title={`Chrome ${update.newest} is out, with security fixes. ${chromeUpdateSteps(update)}`}>
          Chrome update available
        </span>,
        platform,
      ]
    : [platform, chromeText(browser)];
  const parts = [...known, ...more].filter(Boolean);
  return parts.length
    ? parts.map((part, index) => (
        <Fragment key={index}>
          {index ? " · " : null}
          {part}
        </Fragment>
      ))
    : null;
}

/** Where a browser stands for the menu: `ready` and `stale` (not responding) can be used; `starting` (connected, its Chrome not up yet: a client reports its Chrome's version once it is), `update` (below the declared minimum), `reconnecting` (its lease ended less than a minute ago, as in an update restart) and `offline` cannot. */
export type BrowserRowState = "ready" | "starting" | "stale" | "reconnecting" | "update" | "offline";

export function browserRowState(
  browser: { compatibility?: { state: string } | null; identity?: { chromiumVersion?: string | null } | null; hostInfo: Record<string, unknown> | null } & Parameters<typeof observedLiveness>[0],
  now: number,
): BrowserRowState {
  const liveness: ResourceLiveness = observedLiveness(browser, now);
  if (liveness === "disconnected") return browserReconnecting(browser, now) ? "reconnecting" : "offline";
  if (browser.compatibility?.state === "update_required") return "update";
  if (liveness === "stale") return "stale";
  return chromeText(browser) ? "ready" : "starting";
}

export const BROWSER_DOT: Record<BrowserRowState | "none", string> = {
  ready: "bg-emerald-500",
  starting: "bg-transparent ring-[1.5px] ring-inset ring-muted-foreground/60",
  stale: "bg-amber-500",
  reconnecting: "bg-amber-500 animate-pulse",
  update: "bg-destructive",
  offline: "bg-muted-foreground/45",
  none: "",
};

const STATE_ORDER: Record<BrowserRowState, number> = { ready: 0, stale: 1, starting: 2, update: 3, reconnecting: 4, offline: 5 };

/** The menu's order: the browsers that can be used, then not responding, update required, reconnecting and disconnected; by name within each. */
export function compareBrowserRows(now: number) {
  return (left: BrowserSummary, right: BrowserSummary) =>
    STATE_ORDER[browserRowState(left, now)] - STATE_ORDER[browserRowState(right, now)] || browserName(left).localeCompare(browserName(right));
}

/** The line under the name; `label` first where another browser shares the host. */
function statusLine(browser: BrowserSummary, state: BrowserRowState, now: number, label: string | null): ReactNode {
  const seen = lastSeenText(browser.heartbeatAt, now);
  const lead = label ? <span className="font-mono">{label} · </span> : null;
  if (state === "offline")
    return (
      <>
        {lead}Disconnected{seen ? ` · ${seen}` : ""}
      </>
    );
  if (state === "stale")
    return (
      <>
        {lead}
        <span className="text-amber-700 dark:text-amber-400">Not responding · {seen ?? "last seen unknown"}</span>
      </>
    );
  if (state === "reconnecting")
    return (
      <>
        {lead}
        <span className="text-amber-700 dark:text-amber-400">Reconnecting · {seen ?? "last seen unknown"}</span>
      </>
    );
  if (state === "starting") return <>{lead}Starting its Chrome…</>;
  const details = browserDetails(browser, browser.default ? "default" : null);
  if (state === "update")
    return (
      <>
        {lead}
        <span className="text-destructive">
          {details}
          {details ? " · " : null}update required
        </span>
      </>
    );
  return (
    <>
      {lead}
      {details}
      {browser.compatibility?.state === "behind" ? <span className="text-amber-700 dark:text-amber-400">{details ? " · " : ""}update available</span> : null}
    </>
  );
}

/** `label`: shown first under the name where another listed browser shares the host (`sharedHostLabel`). `labelNote`: a
 * few muted words after the name, such as "· this computer". */
export function BrowserRow({
  browser,
  now,
  label = null,
  actions,
  className,
  labelNote,
}: {
  browser: BrowserSummary;
  now: number;
  label?: string | null;
  actions?: ReactNode;
  className?: string;
  labelNote?: ReactNode;
}) {
  const state = browserRowState(browser, now);
  const name = browserName(browser);
  return (
    <div className={cn("group/row relative flex min-w-0 items-center gap-2.5 rounded-md px-2.5 py-1.5", className)}>
      <span aria-hidden className={cn("size-2 shrink-0 rounded-full", BROWSER_DOT[state])} />
      <div className={cn("min-w-0 flex-1", state === "offline" && "opacity-60")}>
        <div className="flex min-w-0 items-center gap-1 text-xs font-medium">
          <span className="min-w-0 truncate" title={browser.label !== name ? `${name} (${browser.label})` : name}>
            {name}
          </span>
          {labelNote ? <span className="shrink-0 font-normal text-muted-foreground">{labelNote}</span> : null}
          {browser.keepAwake?.awakeSince ? <KeptAwakeMark /> : null}
        </div>
        <div className="truncate text-[11px] leading-[14px] text-muted-foreground">{statusLine(browser, state, now, label)}</div>
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-1">{actions}</div> : null}
    </div>
  );
}
