/**
 * `/settings/browser`: the account's browsers, one row each titled by
 * its host, the account's default browser marked Default (each chat
 * chooses its own in its composer; chats that haven't use the
 * default); the install, sign-in and
 * start commands, the sign-in paired with the page so its code appears
 * under it, to approve in place; port forwards when there are any, each
 * naming its browser; and one browser's sessions and open tabs, the
 * default browser's until another is chosen above them; its tabs are read only
 * while shown. The page reads the browsers every 5 s, also while it is hidden,
 * and judges each read as the composer's browser menu does (browser-row.tsx
 * `browserPolling`, `machineReadNow`).
 *
 * The address says which browser's sessions and tabs show (`?browser=<id>`,
 * the default's without it) and which section to scroll to, once what the page
 * shows has been read: the composer's browser menu links its counts to
 * `#open-tabs` (which shows the tabs at once), `#browser-sessions` and
 * `#port-forwards` (shown then even without a forward), naming the chat's
 * browser when it isn't the default.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useLocation } from "@richie-router/react";
import { Loader2, Settings, Square } from "lucide-react";
import { chromeUpdate } from "@ricsam/r5d-api/chrome-update";
import { api, queryClient, type client } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { addressWith, replaceAddress } from "@/app/replace-address";
import { browserReconnecting, machineReadNow, observedLiveness, type ResourceLiveness } from "../../../../shared/external-freshness";
import { browserPolling } from "@/app/chat/browser-row";
import {
  CompactList,
  CopyCommand,
  DocsLink,
  EmptyState,
  ErrorState,
  formatDateTime,
  formatRelativeTime,
  ListRow,
  LoadingState,
  MoreDetails,
  ResponsiveSheet,
  SettingsPage,
  SettingsSection,
  StatusBadge,
  TOUCH_BUTTON,
  useConfirm,
} from "../settings-ui";
import {
  automaticUpdateMessage,
  BunPathNote,
  ChromeUpdateNote,
  ClientNamesDetail,
  ClientUpdateRequired,
  CliVersion,
  ConnectionText,
  DetailRow,
  formatHostInfo,
  hostInfoString,
  installCommandNames,
  LastUpdateLine,
  livenessTone,
  RefreshButton,
  RenameHint,
  runsFromNpx,
  signInCommand,
  systemText,
  versionSummary,
} from "../machines/client-info";
import { BROWSER_TABS_QUERY_KEY, BrowserTabs } from "../machines/BrowserTabs";
import { BROWSER_SESSIONS_QUERY_KEY, BrowserSessions } from "../machines/BrowserSessions";
import { BrowserSettingsDialog } from "@/app/chat/browser-settings-dialog";
import { KeptAwakeMark } from "@/app/components/KeepAwakeField";
import { THIS_COMPUTER_NOTE, useThisComputer } from "@/app/desktop/menus/this-computer";
import { PairedCommandsDisclosure, pairedCommand, PairedSignInApproval, useDevicePairing } from "@/app/components/PairedSignIn";

type BrowserSummary = Awaited<ReturnType<typeof client.getUserBrowsers>>["payload"]["browsers"][number];
type ActiveBrowser = Awaited<ReturnType<typeof client.getUserBrowser>>["payload"];
type PortForward = ActiveBrowser["portForwards"][number];

const LIVENESS_LABEL: Record<ResourceLiveness, string> = { connected: "Live", stale: "Not responding", disconnected: "Disconnected" };

/** A browser by its host; the label is its secondary text. */
const browserTitle = (browser: BrowserSummary) => hostInfoString(browser.hostInfo, "hostname") ?? browser.label;

function chromeVersion(browser: BrowserSummary): string | null {
  return browser.identity?.chromiumVersion ?? hostInfoString(browser.hostInfo, "chromiumVersion");
}

/** What a row and its sheet show of one browser: the default one adds what `getUserBrowser` knows. */
function describeBrowser(browser: BrowserSummary, active: ActiveBrowser | null, now: number) {
  const isActive = browser.default && active?.id === browser.id;
  const liveness = observedLiveness(browser, now);
  // A browser whose lease ended moments ago is reconnecting, as the composer's browser menu says.
  const reconnecting = liveness === "disconnected" && browserReconnecting(browser, now);
  const updateRequired = browser.compatibility?.state === "update_required" ? browser.compatibility : null;
  const version = isActive ? active.runningVersion : (browser.identity?.packageVersion ?? hostInfoString(browser.hostInfo, "version"));
  const updateAvailable = isActive ? active.updateAvailable : browser.compatibility?.state === "behind";
  const autoUpdate = isActive ? active.autoUpdate : browser.identity?.updatePolicy ?? null;
  return {
    liveness,
    reconnecting,
    updateRequired,
    updateAvailable,
    // One that is away may have been updated since.
    chromeUpdate: liveness === "disconnected" ? null : chromeUpdate(browser),
    version,
    versionLine: versionSummary({ version, target: active?.targetVersion, updateAvailable: updateAvailable || !!updateRequired, unknown: "Version unknown" }),
    autoUpdate,
    lastUpdate: isActive ? (active.lastUpdate ?? browser.lastUpdate) : browser.lastUpdate,
  };
}

function BrowserBadges({ browser, view, thisComputer = false }: { browser: BrowserSummary; view: ReturnType<typeof describeBrowser>; thisComputer?: boolean }) {
  return (
    <>
      {/* Inside the desktop app: the browser the app runs on this computer. */}
      {thisComputer ? <span className="shrink-0 text-sm text-muted-foreground">{THIS_COMPUTER_NOTE}</span> : null}
      <StatusBadge tone={view.reconnecting ? "warn" : livenessTone(view.liveness)}>{view.reconnecting ? "Reconnecting" : LIVENESS_LABEL[view.liveness]}</StatusBadge>
      {browser.default ? <StatusBadge tone="info" title="New chats, and chats that haven't chosen a browser, use this one">Default</StatusBadge> : null}
      {view.updateRequired ? <StatusBadge tone="error">Update required</StatusBadge> : view.updateAvailable ? <StatusBadge tone="warn">Update available</StatusBadge> : null}
      {view.chromeUpdate ? <StatusBadge tone="warn">Chrome update available</StatusBadge> : null}
      {browser.keepAwake?.awakeSince ? <KeptAwakeMark /> : null}
    </>
  );
}

/** What updates a browser that is not updating itself: the install of the
 * current otti-browser, then a start of it. It installs the way the browser
 * reports its command was installed: npm's for npm, else Bun's, which
 * also moves one npx started to the installed copy, and one installed
 * before the front doors to otti-browser (`switchesToFrontDoor`), as its
 * text says. */
function updateCommand(browser: BrowserSummary, own: ActiveBrowser | null) {
  if (!own) return null;
  return { npx: runsFromNpx(browser), switching: !!own.switchesToFrontDoor, command: browser.identity?.launch?.installer === "npm" ? own.npmInstallCommand : own.installCommand };
}

/** A browser's command in its texts, from its own
 * view (`own`, `GET /user/browser` for it): otti-browser whenever the release
 * has the front doors, also for one installed before them, which its
 * instructions move over. */
function browserCommand(own: ActiveBrowser | null): string {
  return own?.commandNames?.browser ?? installCommandNames(own).browser;
}

function BrowserDetailsSheet({
  browser,
  active,
  now,
  open,
  onOpenChange,
  footer,
}: {
  browser: BrowserSummary;
  active: ActiveBrowser | null;
  now: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  footer: ReactNode;
}) {
  const view = describeBrowser(browser, active, now);
  const chrome = chromeVersion(browser);
  const isActive = browser.default && active?.id === browser.id;
  const title = browserTitle(browser);
  // Another browser's own view, read while its sheet is open: its update and
  // its commands are those of its install, never the
  // default browser's.
  const ownQuery = api.getUserBrowser.useQuery({
    queryKey: ["getUserBrowser", browser.id],
    queryData: { query: { browserId: browser.id } },
    enabled: open && !isActive,
  });
  const own = isActive ? active : ownQuery.data?.status === 200 && ownQuery.data.payload.id === browser.id ? ownQuery.data.payload : null;
  const update = updateCommand(browser, own);
  const command = browserCommand(own);
  return (
    <ResponsiveSheet open={open} onOpenChange={onOpenChange} title={title} description={title !== browser.label ? browser.label : undefined} wide footer={footer}>
      <div className="min-w-0 space-y-5">
        <dl className="divide-y">
          <DetailRow term="Status">
            <span className="flex flex-wrap items-center gap-2">
              <BrowserBadges browser={browser} view={view} />
              <span className="text-muted-foreground">
                <ConnectionText liveness={view.liveness} lastSeenAt={browser.heartbeatAt} now={now} />
              </span>
            </span>
          </DetailRow>
          <DetailRow term="Host">{formatHostInfo(browser.hostInfo)}</DetailRow>
          {browser.identity?.names ? (
            <DetailRow term="State">
              <span className="font-mono text-xs [overflow-wrap:anywhere]">{browser.identity.names.stateDirectory}</span>
            </DetailRow>
          ) : null}
          {chrome ? (
            <DetailRow term="Google Chrome">
              {chrome}
              {view.chromeUpdate ? <ChromeUpdateNote update={view.chromeUpdate} className="mt-0.5" /> : null}
            </DetailRow>
          ) : null}
          <DetailRow term="Version">
            <span className="flex min-w-0 text-sm">
              <CliVersion name={command} version={view.version ?? "unknown"} target={isActive && active.updateAvailable ? active.targetVersion : null} />
            </span>
            <RenameHint hint={own?.renameHint ?? null} />
          </DetailRow>
          {browser.identity?.names ? (
            <DetailRow term="Paths">
              <ClientNamesDetail names={browser.identity.names} kind="browser" platform={hostInfoString(browser.hostInfo, "platform") ?? browser.identity.platform} />
            </DetailRow>
          ) : null}
          {browser.heartbeatAt && view.liveness !== "connected" ? <DetailRow term="Last seen">{formatDateTime(browser.heartbeatAt)}</DetailRow> : null}
        </dl>
        {view.updateRequired ? (
          <ClientUpdateRequired kind="browser" compatibility={view.updateRequired} installCommand={update?.command} npx={update?.npx} switching={update?.switching} />
        ) : null}
        {!view.updateRequired && isActive && active.updateAvailable && !active.autoUpdate?.enabled ? (
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">
              {update?.npx
                ? "This browser runs from npx. To update it, install the current release with this command, then stop the browser and start the installed one."
                : update?.switching
                  ? "This browser runs an earlier install. To update it, install the current one on its computer with this command, then stop the browser and start the new one."
                  : "To update, install the current release on its computer, then restart the browser."}
            </p>
            <CopyCommand command={update?.command ?? active.installCommand} label="install command" />
          </div>
        ) : null}
        <div className="space-y-1 text-xs text-muted-foreground">
          {runsFromNpx(browser) ? <p>Started with npx{browser.identity?.launch?.registry ? ` from ${browser.identity.launch.registry}` : ""}</p> : null}
          {view.autoUpdate?.enabled ? <p>{automaticUpdateMessage(view.autoUpdate.state, "browser")}</p> : view.autoUpdate ? <p>Automatic updates off</p> : null}
          <LastUpdateLine update={view.lastUpdate} now={now} />
        </div>
      </div>
    </ResponsiveSheet>
  );
}

function BrowserRow({
  browser,
  active,
  now,
  pendingId,
  onUse,
  onSettings,
  thisComputer = false,
}: {
  browser: BrowserSummary;
  active: ActiveBrowser | null;
  now: number;
  pendingId: string | null;
  onUse: (browser: BrowserSummary, liveness: ResourceLiveness) => void;
  /** Its settings (access, Disconnect, Forget): browser-settings-dialog.tsx. */
  onSettings: () => void;
  /** Inside the desktop app: the browser the app runs on this computer. */
  thisComputer?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const view = describeBrowser(browser, active, now);
  const title = browserTitle(browser);
  const details = [browser.label !== title ? browser.label : null, systemText(browser.hostInfo), chromeVersion(browser) ? `Chrome ${chromeVersion(browser)}` : null].filter(Boolean);
  const pending = pendingId === browser.id;
  const update = updateCommand(browser, active);
  const useButton = (inSheet: boolean) =>
    browser.default ? null : (
      <Button
        type="button"
        variant="outline"
        size="sm"
        className={TOUCH_BUTTON}
        disabled={pendingId !== null}
        aria-label={inSheet ? undefined : `Make ${title} (${browser.label}) the default browser`}
        onClick={() => onUse(browser, view.liveness)}
      >
        {pending ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
        Make default
      </Button>
    );
  return (
    <>
      <ListRow
        title={title}
        openLabel={`Details of ${title} (${browser.label})`}
        onOpen={() => setOpen(true)}
        badges={<BrowserBadges browser={browser} view={view} thisComputer={thisComputer} />}
        subtitle={
          <>
            <span className="block truncate">{details.join(" · ") || formatHostInfo(browser.hostInfo)}</span>
            <span className="block truncate">
              {/* Connection first: on a phone the line truncates, and the badges repeat the version's tail. */}
              <ConnectionText liveness={view.liveness} lastSeenAt={browser.heartbeatAt} now={now} /> · {view.versionLine}
            </span>
          </>
        }
        trailing={
          <>
            {useButton(false)}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-9 text-muted-foreground hover:text-foreground"
              aria-label={`Settings of ${title} (${browser.label})`}
              title={`Settings of ${title}`}
              onClick={onSettings}
            >
              <Settings aria-hidden className="size-4" />
            </Button>
          </>
        }
      >
        {/* The server refuses this browser new actions: say so where it is listed. */}
        {view.updateRequired && browser.default ? (
          <ClientUpdateRequired kind="browser" compatibility={view.updateRequired} installCommand={update?.command} npx={update?.npx} switching={update?.switching} />
        ) : null}
      </ListRow>
      <BrowserDetailsSheet browser={browser} active={active} now={now} open={open} onOpenChange={setOpen} footer={useButton(true)} />
    </>
  );
}

/** Install otti-browser, sign in and start it: the install pins the
 * release this environment expects and names its npm registry; later starts
 * need only the start command. The sign-in is paired with this page:
 * its code appears under it. These are a new browser's commands (`connect`),
 * whatever the browsers already connected run. The
 * commands are the same in a Mac's or Linux's terminal and in Windows'
 * PowerShell. */
function InstallCommands({ browser }: { browser: ActiveBrowser }) {
  const pairing = useDevicePairing({ client: "r5d-browser" });
  const connect = browser.connect ?? null;
  // The commands the install gives the computer.
  const names = installCommandNames(connect);
  const steps = [
    { title: "Install", command: connect?.installCommand ?? null, label: "install command", loading: "Loading this environment's version…" },
    { title: "Sign in on this computer", command: pairedCommand(signInCommand("browser", names), pairing), label: "sign-in command", loading: "Pairing the sign-in command with this page…" },
    { title: "Start it; it opens its own Chrome profile", command: connect?.startCommand ?? null, label: "start command", loading: "Loading the start command…" },
  ];
  return (
    <div className="min-w-0 space-y-3">
      {steps.map((step, index) => (
        <div key={step.label} className="min-w-0 space-y-1.5">
          <p className="text-sm font-medium text-foreground">
            {index + 1}. {step.title}
          </p>
          {step.command ? <CopyCommand command={step.command} label={step.label} /> : <LoadingState label={step.loading} />}
          {index === 0 ? <BunPathNote command={names.browser} windows /> : null}
          {index === 1 ? <PairedSignInApproval pairing={pairing} className="pt-1" /> : null}
        </div>
      ))}
      <p className="text-xs text-muted-foreground">
        Needs Google Chrome, Bun 1.4+ and Node.js 18+ with npm, on a Mac, a Windows PC (in PowerShell) or Linux. Leave step 3 running while agents work: it updates itself, and starting it again later
        needs only that command. On a computer that is signed in already, step 2 adds Browser access to that sign-in. Step 2 works once, for 15 minutes, and needs
        step 1.
      </p>
      <p className="text-sm">
        <DocsLink page="get-started/browser-container">Run it on a Linux server</DocsLink>
      </p>
    </div>
  );
}

function PortForwards({ forwards, browserNames }: { forwards: PortForward[]; browserNames: ReadonlyMap<string, string> | null }) {
  const stop = api.stopUserBrowserPortForward.useMutation();
  const stoppingId = stop.isPending ? (stop.variables?.params?.forwardId ?? null) : null;
  const handleStop = async (forward: PortForward) => {
    try {
      await stop.mutateAsync({ params: { forwardId: forward.forwardId }, body: {} });
      toast(`Stopped the forward of localhost:${forward.browserPort}`);
    } catch (error) {
      toast.error("Could not stop the port forward", apiErrorMessage(error, "Failed to stop browser port forward."));
    } finally {
      await queryClient.invalidateQueries({ queryKey: ["getUserBrowser"] });
    }
  };
  return (
    <SettingsSection id="port-forwards" title="Port forwards" description="Loopback TCP listeners agents created in your browsers.">
      <CompactList
        items={forwards}
        label="Port forwards"
        getKey={(forward) => forward.forwardId}
        empty={<EmptyState>No port forwards now.</EmptyState>}
        renderItem={(forward) => (
          <ListRow
            title={
              <span className="font-mono text-xs">
                localhost:{forward.browserPort} → {forward.workerLabel}:{forward.workerHost}:{forward.workerPort}
              </span>
            }
            badges={<StatusBadge tone={forward.availability === "ready" ? "ok" : "muted"}>{forward.availability.replaceAll("_", " ")}</StatusBadge>}
            subtitle={
              <>
                {/* With several browsers, which one listens. */}
                {browserNames ? `In ${browserNames.get(forward.browserId) ?? forward.browserLabel} · ` : ""}
                {forward.activeConnections} active connection{forward.activeConnections === 1 ? "" : "s"} ·{" "}
                <span title={formatDateTime(forward.createdAt)}>Started {formatRelativeTime(forward.createdAt) ?? formatDateTime(forward.createdAt)}</span>
                {forward.createdBySessionId ? ` · Chat ${forward.createdBySessionId.slice(0, 8)}` : ""}
              </>
            }
            trailing={
              <Button
                type="button"
                variant="outline"
                size="sm"
                className={`${TOUCH_BUTTON} text-destructive hover:text-destructive`}
                disabled={stoppingId === forward.forwardId}
                aria-label={`Stop the forward of localhost:${forward.browserPort}`}
                onClick={() => void handleStop(forward)}
              >
                {stoppingId === forward.forwardId ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <Square aria-hidden className="size-4" />}
                Stop
              </Button>
            }
          >
            {forward.lastError ? (
              <p className="-mt-1 line-clamp-2 text-xs text-destructive" title={forward.lastError.error}>
                Last error {formatRelativeTime(forward.lastError.at) ?? formatDateTime(forward.lastError.at)}: {forward.lastError.error}
              </p>
            ) : null}
          </ListRow>
        )}
      />
    </SettingsSection>
  );
}

/** Which browser's sessions and tabs the page shows, when the account has several: the default one until another is chosen. */
function ShownBrowserPicker({ browsers, value, onChange }: { browsers: BrowserSummary[]; value: string; onChange: (browserId: string) => void }) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
      <label htmlFor={id} className="text-muted-foreground">
        Sessions and tabs of
      </label>
      <select
        id={id}
        className="h-11 min-w-0 max-w-full rounded-md border bg-background px-3 text-sm md:h-9"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {browsers.map((browser) => (
          <option key={browser.id} value={browser.id}>
            {browserTitle(browser)}
            {browserTitle(browser) !== browser.label ? ` (${browser.label})` : ""}
            {browser.default ? " · default" : ""}
          </option>
        ))}
      </select>
    </div>
  );
}

/**
 * Scrolls once to the section the address names (`section`, its id) when the page has `settled`: when what it shows
 * has been read, so the page is as long as it gets and the section can come to the top (or, near the page's end, all
 * of it into view). Once per address, so a browser chosen afterwards, whose lists are read anew, doesn't scroll the
 * page again. What changes above the section later doesn't move it: browsers anchor scrolling to what is in view.
 */
function useSectionFromAddress(section: string, settled: boolean) {
  const scrolledTo = useRef<string | null>(null);
  useEffect(() => {
    if (!section || !settled || scrolledTo.current === section) return;
    const frame = window.requestAnimationFrame(() => {
      const element = document.getElementById(section);
      if (!element) return;
      scrolledTo.current = section;
      element.scrollIntoView({ block: "start" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [section, settled]);
}

export function BrowserPage() {
  const browsersQuery = api.getUserBrowsers.useQuery({ queryKey: ["getUserBrowsers"], queryData: {}, ...browserPolling(5000) });
  const browserQuery = api.getUserBrowser.useQuery({ queryKey: ["getUserBrowser"], queryData: {}, ...browserPolling(5000) });
  const activate = api.setDefaultUserBrowser.useMutation();
  const { confirm, dialog } = useConfirm();
  // Inside the desktop app: the label of the browser the app runs on this computer, to mark its row.
  const thisComputerLabel = useThisComputer("browser").label;

  const browsersPayload = browsersQuery.data?.status === 200 ? browsersQuery.data.payload : null;
  // The default browser first: a long list shows it without Show all.
  const browsers = [...(browsersPayload?.browsers ?? [])].sort((first, second) => Number(second.default) - Number(first.default));
  const active = browserQuery.data?.status === 200 ? browserQuery.data.payload : null;
  const loading = browsersQuery.isLoading || browserQuery.isLoading;
  // Ages use the estimated server clock, at most 10 s past the list's read unless a read since failed.
  const now = machineReadNow(browsersPayload?.serverTime, browsersQuery);
  const anyConnected = browsers.some((browser) => observedLiveness(browser, now) !== "disconnected");
  const pendingId = activate.isPending ? (activate.variables?.params?.browserId ?? null) : null;
  const { searchStr, hash } = useLocation();
  // The section the address names (#open-tabs, #browser-sessions, #port-forwards: the composer's browser menu links them).
  const section = hash.replace(/^#/, "");
  // The browser whose sessions and tabs show: the one the address names, while the account has it, else the default;
  // none until the list says whether it has it.
  const chosenId = useMemo(() => new URLSearchParams(searchStr).get("browser"), [searchStr]);
  const choose = (browserId: string) => replaceAddress(addressWith({ browser: browserId === active?.id ? null : browserId }));
  // The browser whose settings are open (its row's cog).
  const [settingsFor, setSettingsFor] = useState<string | null>(null);
  const shownId = chosenId && browsersQuery.isLoading ? null : ((chosenId && browsers.some((browser) => browser.id === chosenId) ? chosenId : null) ?? active?.id ?? null);
  const shownQuery = api.getUserBrowser.useQuery({
    queryKey: ["getUserBrowser", shownId],
    queryData: { query: shownId ? { browserId: shownId } : {} },
    enabled: !!shownId && shownId !== active?.id,
    ...browserPolling(5000),
  });
  const shown = shownId === active?.id ? active : shownQuery.data?.status === 200 ? shownQuery.data.payload : null;
  const shownName = shown?.id ? (hostInfoString(shown.hostInfo, "hostname") ?? shown.label ?? "this browser") : null;
  // Forwards name their browser once there is more than one.
  const browserNames = browsers.length > 1 ? new Map(browsers.map((browser) => [browser.id, browserTitle(browser)])) : null;
  // Shown when there are forwards, and when the address asks for them (the composer's count, 0 included).
  const forwards = active?.portForwards ?? [];
  const showForwards = !!active && (forwards.length > 0 || section === "port-forwards");
  // Which browser's sessions and tabs lists have been read: the page has settled once the shown browser's sessions
  // have, and its tabs where the address shows them at once (#open-tabs); a collapsed tab list reads nothing.
  const [listsRead, setListsRead] = useState<{ sessions: string | null; tabs: string | null }>({ sessions: null, tabs: null });
  const sessionsShown = useCallback(() => setListsRead((read) => (read.sessions === shownId ? read : { ...read, sessions: shownId })), [shownId]);
  const tabsShown = useCallback(() => setListsRead((read) => (read.tabs === shownId ? read : { ...read, tabs: shownId })), [shownId]);
  const settled =
    !loading && (!shownId || (shown?.id === shownId && listsRead.sessions === shownId && (section !== "open-tabs" || listsRead.tabs === shownId)));
  useSectionFromAddress(section, settled);

  const handleActivate = async (browser: BrowserSummary, liveness: ResourceLiveness) => {
    const title = browserTitle(browser);
    // Selecting a browser before starting it can be intended, so ask rather than refuse.
    if (liveness !== "connected") {
      const confirmed = await confirm({
        title: `Make ${title} the default browser?`,
        description: (
          <>
            <p>
              This browser is {liveness === "stale" ? "not responding" : browserReconnecting(browser, now) ? "reconnecting" : "disconnected"}. New chats, and chats that
              haven't chosen a browser, can't use it until it reconnects, so their browser actions fail until {browser.label} is back.
            </p>
            <p>Chats that chose their own browser keep it, and actions already started stay on the browser they started on.</p>
          </>
        ),
        confirmLabel: "Make default",
      });
      if (!confirmed) return;
    }
    try {
      await activate.mutateAsync({ params: { browserId: browser.id }, body: {} });
      toast(`${title} is the default browser`, { description: "New chats, and chats that haven't chosen a browser, use it." });
    } catch (error) {
      toast.error(apiErrorMessage(error, "Could not confirm the default browser."), "Refresh to check the default browser before retrying.");
    } finally {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["getUserBrowsers"] }),
        queryClient.invalidateQueries({ queryKey: ["getUserBrowser"] }),
      ]);
    }
  };

  const refresh = () =>
    Promise.all([
      browsersQuery.refetch(),
      // The default browser's view, and the shown one's when it is another.
      queryClient.refetchQueries({ queryKey: ["getUserBrowser"], type: "active" }),
      // Only an open tab list reads tabs; a collapsed one stays unread.
      queryClient.refetchQueries({ queryKey: [...BROWSER_TABS_QUERY_KEY], type: "active" }),
      queryClient.refetchQueries({ queryKey: [...BROWSER_SESSIONS_QUERY_KEY], type: "active" }),
    ]);

  // A function, so that behind "Connect another browser" the commands (and
  // their pairing) are made only once it is opened.
  const commands = active ? () => <InstallCommands browser={active} /> : null;

  return (
    <SettingsPage
      title="Browser"
      description="A dedicated Chrome profile you can sign in to, where agents control tabs without moving your pointer."
      docs={{ page: "get-started/browser" }}
    >
      {dialog}
      <BrowserSettingsDialog
        browserId={settingsFor}
        from="settings"
        onOpenChange={(next) => {
          if (!next) setSettingsFor(null);
        }}
      />
      <SettingsSection
        id="browsers"
        title="Browsers"
        description="Each chat uses its own browser, chosen with the browser icon in its composer. New chats, and chats that haven't chosen one, use the default."
        docs={{ page: "get-started/browser", anchor: "multiple-browsers" }}
        actions={<RefreshButton label="Refresh browsers" onRefresh={refresh} />}
      >
        {browsersQuery.error ? <ErrorState message={apiErrorMessage(browsersQuery.error, "Failed to load browsers")} onRetry={() => void browsersQuery.refetch()} /> : null}
        {browserQuery.error ? <ErrorState message={apiErrorMessage(browserQuery.error, "Failed to load browser status")} onRetry={() => void browserQuery.refetch()} /> : null}
        {loading ? (
          <LoadingState label="Loading browsers…" />
        ) : browsersPayload ? (
          <CompactList
            items={browsers}
            label="Browsers"
            getKey={(browser) => browser.id}
            search={{ placeholder: "Search browsers", text: (browser) => `${browserTitle(browser)} ${browser.label} ${formatHostInfo(browser.hostInfo)}` }}
            renderItem={(browser) => (
              <BrowserRow
                browser={browser}
                active={active}
                now={now}
                pendingId={pendingId}
                onUse={(target, liveness) => void handleActivate(target, liveness)}
                onSettings={() => setSettingsFor(browser.id)}
                thisComputer={thisComputerLabel !== null && browser.label === thisComputerLabel}
              />
            )}
            empty={<EmptyState>No browser has connected yet.</EmptyState>}
          />
        ) : null}
        {browsers.length ? (
          <MoreDetails summary="When a browser disconnects">
            <p>
              There is no automatic failover: a chat keeps its browser until it reconnects, or until you switch the chat to another browser in its composer.
              Actions already started stay on the browser they started on.
            </p>
          </MoreDetails>
        ) : null}
        {/* Once a browser is connected, the commands are for another one. */}
        {!loading && commands && anyConnected ? <PairedCommandsDisclosure summary="Connect another browser">{commands}</PairedCommandsDisclosure> : null}
      </SettingsSection>

      {!loading && commands && !anyConnected ? (
        <SettingsSection id="install-browser" title="Install and start" description="On the computer whose Chrome agents should use, run:">
          {commands()}
        </SettingsSection>
      ) : null}

      {showForwards ? <PortForwards forwards={forwards} browserNames={browserNames} /> : null}

      {shownId && browsers.length > 1 ? <ShownBrowserPicker browsers={browsers} value={shownId} onChange={choose} /> : null}

      {shown?.id ? (
        <BrowserSessions key={`sessions:${shown.id}`} browserId={shown.id} browserName={browsers.length > 1 ? shownName : null} onShown={sessionsShown} />
      ) : null}

      {shown?.id ? (
        <BrowserTabs
          key={`tabs:${shown.id}`}
          browserId={shown.id}
          browserName={browsers.length > 1 ? shownName : null}
          count={shown.tabCount}
          defaultExpanded={section === "open-tabs"}
          onShown={tabsShown}
        />
      ) : null}
    </SettingsPage>
  );
}
