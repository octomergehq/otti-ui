/**
 * This computer in the setup inside the desktop app: its worker, browser and connector, which the app installs and runs,
 * as the steps show and start them. The page holds this for as long as it is open, so a start goes on, and is followed,
 * while the person is in another step. Null in a browser, and in an app that runs no clients.
 *
 * A client started here also starts with the app from then on: whoever sets their computer up means it to be there the
 * next day too.
 */
import { useEffect, useMemo, useState } from "react";
import { desktop, desktopErrorText, type DesktopPlatform, type LocalClientKind, type LocalClientStatus } from "@/app/desktop/bridge";
import { useComing } from "@/app/desktop/after-sign-in";
import { applyStatus, clientUnavailable, refreshAppSettings, workerIsRemote } from "@/app/desktop/clients";
import { useDesktopAccount, useDesktopAppSettings, useDesktopCapability, useDesktopInfo, useLocalClient } from "@/app/desktop/state";
import { connectProgress, latestRun, startBegan } from "./client-log";

/** Where a client is, as a step shows it. */
export type HerePhase =
  /** The app hasn't said yet. */
  | "reading"
  | "off"
  /** An app until 0.1.18 asks the person in its own dialog whether to install it. */
  | "asking"
  | "installing"
  | "starting"
  | "running"
  | "stopping"
  /** It didn't start, or ended by itself: `problem` says why. */
  | "failed";

export type ClientHere = {
  phase: HerePhase;
  status: LocalClientStatus | null;
  /** What it said since it was started last. */
  run: string;
  /** Why it doesn't run, in the app's or the client's own words. */
  problem: string | null;
  /** Whether this window started it. */
  startedHere: boolean;
  /** Whether it starts by itself within moments, as the person agreed to when they signed in. */
  coming: boolean;
  start: () => void;
  /** Stops it first, for what it only looks at when it starts. */
  restart: () => void;
};

export type SetupHere = {
  platform: DesktopPlatform;
  /** Whether the app's worker keeps the account's projects here, which a chat needs (`workerIsRemote`). */
  keepsProjects: boolean;
  /** Whether the app runs the agents' connector here. An app for Windows until 0.1.18 doesn't: the person starts it there, in
   * PowerShell. */
  connects: boolean;
  /** The name its agents connect under unless the person gives them another: the computer's own. */
  name: string;
  /** Whether the app's sign-in has Full access, which a worker here takes, and reading which agents are signed in. */
  fullAccess: boolean;
  /** Whether the app asks before it installs a client, as until 0.1.18. */
  asks: boolean;
  worker: ClientHere;
  browser: ClientHere;
  connect: ClientHere;
};

/** How often a client that is being started, or waits for the person, is asked what it says. */
const LOG_POLL_MS = 1_000;
/** And the agents while they run: their sign-in can end meanwhile, and only they say so. */
const RUNNING_LOG_POLL_MS = 5_000;

/** What the name of each client's package holds, whoever publishes it. */
const PACKAGE_WORD: Record<LocalClientKind, string> = { worker: "worker", remote: "worker", browser: "browser", connect: "connect" };

/** The clients this window started from the setup, kept across a reload: they start with the app once they are in. */
const STARTED_KEY = "r5d:onboarding:started-here";
function startedHere(): LocalClientKind[] {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(STARTED_KEY) ?? "[]");
    return Array.isArray(value) ? value.filter((kind): kind is LocalClientKind => kind === "worker" || kind === "browser" || kind === "connect") : [];
  } catch {
    return [];
  }
}
function keepStartedHere(kinds: LocalClientKind[]) {
  try {
    sessionStorage.setItem(STARTED_KEY, JSON.stringify(kinds));
  } catch {
    // Without storage it lasts as long as the page.
  }
}

/** `allowed`: nobody has to be asked about it (any more). Two that start together are installed one after the other, and
 * the second one says nothing until its turn comes. */
function phaseOf(status: LocalClientStatus | null, log: string | null, problem: string | null, allowed: boolean): HerePhase {
  switch (status?.state) {
    case undefined:
      return "reading";
    case "installing":
      return log === null || allowed || startBegan(log) ? "installing" : "asking";
    case "starting":
      return "starting";
    case "running":
    case "external":
      return "running";
    case "stopping":
      return "stopping";
    case "not-installed":
    case "stopped":
      return problem ? "failed" : "off";
    default:
      return "failed";
  }
}

function useClientHere(kind: LocalClientKind, capable: boolean): ClientHere {
  const status = useLocalClient(kind);
  const server = useDesktopAccount()?.baseUrl;
  const asks = useAsks();
  const consent = useDesktopAppSettings()?.clientConsent.some((entry) => entry.server === server && entry.packages.some((name) => name.includes(PACKAGE_WORD[kind]))) ?? false;
  const allowed = consent || !asks;
  const [log, setLog] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [started, setStarted] = useState(false);
  const comes = useComing(kind);
  const state = status?.state;
  const busy = pending || state === "installing" || state === "starting";
  const latest = useMemo(() => latestRun(log ?? ""), [log]);
  const waiting = kind === "connect" && connectProgress(latest).code !== null;
  const every = busy || waiting ? LOG_POLL_MS : kind === "connect" && state === "running" ? RUNNING_LOG_POLL_MS : null;

  // What it says, and whether it was allowed by now: while there is something to follow, and once whenever its state
  // changed.
  useEffect(() => {
    if (!capable || !desktop) return;
    const bridge = desktop;
    let current = true;
    const read = () => {
      void bridge
        .clientLog(kind)
        .then((text) => current && setLog(text))
        .catch(() => undefined);
      if (busy) refreshAppSettings();
    };
    read();
    const timer = every ? window.setInterval(read, every) : undefined;
    return () => {
      current = false;
      window.clearInterval(timer);
    };
  }, [kind, capable, busy, every, state]);

  // In: from now on it starts with the app. The browser once it ran: without Google Chrome it has nothing to start.
  const autoStart = status?.autoStart;
  useEffect(() => {
    if (!desktop || autoStart !== false || (state !== "running" && (state !== "starting" || kind === "browser")) || !startedHere().includes(kind)) return;
    keepStartedHere(startedHere().filter((started) => started !== kind));
    void desktop.setClientAutoStart(kind, true).then(applyStatus).catch(() => undefined);
  }, [kind, state, autoStart]);

  const run = async (restart: boolean) => {
    if (!desktop || pending) return;
    setPending(true);
    setStarted(true);
    setRefusal(null);
    keepStartedHere([...new Set([...startedHere(), kind])]);
    try {
      if (restart) applyStatus(await desktop.stopClient(kind));
      applyStatus(await desktop.startClient(kind));
    } catch (error) {
      setRefusal(desktopErrorText(error));
    } finally {
      setPending(false);
      refreshAppSettings();
    }
  };

  const problem = refusal ?? (busy || state === "running" || state === "external" ? null : (status?.lastError ?? null));
  // Until the app answered the click, it is about to ask, or stops the client first.
  const answering = pending && state !== "installing" && state !== "starting" && state !== "stopping";
  const coming = comes && !answering && !problem && (state === "not-installed" || state === "stopped");
  const phase = answering || coming ? (allowed ? "installing" : "asking") : phaseOf(status, log, problem, allowed);
  return { phase, status, run: latest, problem, startedHere: started, coming, start: () => void run(false), restart: () => void run(true) };
}

/** Whether the app asks before it installs a client, as until 0.1.18. */
const useAsks = (): boolean => !useDesktopCapability("start-at-sign-in");

export function useSetupHere(): SetupHere | null {
  const info = useDesktopInfo();
  const account = useDesktopAccount();
  const capable = useDesktopCapability("local-clients");
  const worker = useClientHere("worker", capable);
  const browser = useClientHere("browser", capable);
  const connect = useClientHere("connect", capable);
  const asks = useAsks();
  if (!info || !capable) return null;
  return {
    platform: info.platform,
    keepsProjects: !workerIsRemote(),
    connects: !clientUnavailable(connect.status),
    name: info.hostname.replace(/\.local\.?$/i, ""),
    fullAccess: account?.canRunWorker !== false,
    asks,
    worker,
    browser,
    connect,
  };
}
