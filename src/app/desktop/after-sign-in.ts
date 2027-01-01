/**
 * What starts on this computer by itself once the person signed in to the desktop app: the coding agents that they
 * authorized in their browser along with the app, and this computer's worker, where they let their agents work on this
 * computer beside the sign-in's button (sign-in.tsx). The app starts both, and from then on they start with it. Until it
 * does, within moments, the pages offer no button for them (`useComing`).
 *
 * Apps until 0.1.18 don't know that choice, and leave the start of the agents to the page, so this starts them,
 * wherever in the app the person is by then (`startOnceCollected`). Such an app asks in a dialog of its own before it
 * installs anything. In a new account, which has no computer yet where its agents could work, it asks once for the agents,
 * this computer and its browser together, where it can.
 */
import { useSyncExternalStore } from "react";
import { AGENT_HOST_CLIENT } from "@ricsam/r5d-api/credential-scopes";
import { client } from "@/api/client";
import { workspaceWorkers } from "@/app/onboarding/onboarding-state";
import { desktop, type LocalClientKind, type LocalClientStatus, type OttiDesktopBridge, type SignInState } from "./bridge";
import { refreshAppSettings, refreshClients } from "./clients";
import { desktopState } from "./state";

/** How long the app may take to start them: it collects the agents' sign-in after its own, at most 12 s later. */
const STARTS_WITHIN_MS = 15_000;
const STARTED_CHECK_MS = 200;

/** Whether the app asked for the agents' sign-in with its latest one, and whether the person chose the worker with it. */
let agents = false;
let worker = false;

/** Signs the app in through the person's browser. `agentsWorkHere`: what they chose beside the button; null where nothing
 * asked them. Call it from their click, which is what lets the app install the worker. */
export function signInToApp(bridge: OttiDesktopBridge, agentsWorkHere: boolean | null): Promise<SignInState> {
  worker = agentsWorkHere === true;
  return agentsWorkHere === null ? bridge.signIn() : bridge.signIn({ agentsWorkHere });
}

/** Follows the app's sign-in; call it whenever that changes. */
export function followSignIn(signIn: SignInState): void {
  if (signIn.state === "waiting") agents = signIn.agents ?? asksForAgents(signIn.verificationUriComplete);
  if (signIn.state !== "approved") return;
  const kinds: LocalClientKind[] = [...(agents ? (["connect"] as const) : []), ...(worker && signIn.account.canRunWorker ? (["worker"] as const) : [])];
  agents = false;
  worker = false;
  if (kinds.length) void follow(kinds);
}

/** Whether the approval page's address names the agents' code: how an app before bridge 10 says it. */
function asksForAgents(page: string): boolean {
  try {
    return new URL(page).searchParams.has("agents");
  } catch {
    return false;
  }
}

/** What is about to start by itself. */
let coming: readonly LocalClientKind[] = [];
const watchers = new Set<() => void>();
function setComing(kinds: readonly LocalClientKind[]): void {
  if (coming.length === kinds.length) return;
  coming = kinds;
  for (const watcher of watchers) watcher();
}
const watch = (watcher: () => void) => {
  watchers.add(watcher);
  return () => void watchers.delete(watcher);
};

/** Whether the client starts by itself within moments, as the person agreed to when they signed in. A button for it would
 * be in the way. */
export const useComing = (kind: LocalClientKind): boolean => useSyncExternalStore(watch, () => coming.includes(kind));

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function follow(kinds: readonly LocalClientKind[]): Promise<void> {
  setComing(kinds);
  try {
    if (desktopState().info?.capabilities.includes("start-at-sign-in")) {
      const until = Date.now() + STARTS_WITHIN_MS;
      while (coming.length && Date.now() < until) {
        await pause(STARTED_CHECK_MS);
        setComing(coming.filter((kind) => !begun(kind)));
      }
    } else await startOnceCollected();
  } finally {
    setComing([]);
  }
}

/** Whether the client was started, or can't be, as far as the app said. */
function begun(kind: LocalClientKind): boolean {
  const state = desktopState().clients.find((status) => status.kind === kind)?.state;
  return state !== undefined && state !== "not-installed" && state !== "stopped";
}

/** An app until 0.1.18 collects the agents' sign-in right after its own, or at its next look a few seconds later. */
const LOOKS = 8;
const LOOK_EVERY_MS = 1_500;
/** The window has just changed from the sign-in to its first page: the person sees that before the app's question. */
const FIRST_LOOK_MS = 1_000;

/** Apps from 0.1.15 to 0.1.18, by the capability "start-together": starts the agents, the worker and, from 0.1.16 on, the
 * browser, after one question of the app's for all of them. */
type StartsTogether = { startTogether(): Promise<LocalClientStatus[]> };

/** Starts the agents in an app until 0.1.18, which doesn't say what was approved. Their sign-in in the account's list says
 * it: the app collected it, and nothing has used it yet. */
async function startOnceCollected(): Promise<void> {
  for (let look = 0; look < LOOKS; look++) {
    await pause(look ? LOOK_EVERY_MS : FIRST_LOOK_MS);
    const { account } = desktopState();
    // Less than Full access can't read the sign-ins: the person starts the agents then.
    if (account?.signedIn && !account.canRunWorker) return;
    // Started by the person or by the app meanwhile, or nothing this app runs.
    if (begun("connect") || !desktopState().clients.some((status) => status.kind === "connect")) return;
    if (!(await agentsApproved())) continue;
    try {
      if (await needsThisComputer()) {
        // The app says which it covers: an earlier one doesn't start the browser.
        const covered = (await (desktop as unknown as StartsTogether | null)?.startTogether()) ?? [];
        // Each waits for the same question; one that the person declines stays off.
        await Promise.all(covered.map(({ kind }) => desktop?.setClientAutoStart(kind, true)));
      } else {
        // This asks, and leaves them off where the person declines, now or at an earlier sign-in: a start would be
        // refused then, which reads like a failure.
        const started = await desktop?.setClientAutoStart("connect", true);
        if (started?.autoStart) await desktop?.startClient("connect");
      }
    } catch {
      // Its state says why, where the person can start it.
    }
    refreshClients();
    refreshAppSettings();
    return;
  }
}

/** Whether the account has no computer that keeps its projects, and the app can start this one along with the agents. */
async function needsThisComputer(): Promise<boolean> {
  const capabilities: readonly string[] = desktopState().info?.capabilities ?? [];
  if (!capabilities.includes("start-together")) return false;
  try {
    const { payload } = await client.getUserWorkers({});
    return !workspaceWorkers(payload).length;
  } catch {
    return false;
  }
}

/** Whether the account has a sign-in of this computer's agents that nothing has used yet. */
async function agentsApproved(): Promise<boolean> {
  const hostname = desktopState().info?.hostname;
  try {
    const { payload } = await client.authDeviceList({});
    return payload.devices.some((device) => device.deviceName === hostname && !device.lastUsedAt && device.clients.includes(AGENT_HOST_CLIENT));
  } catch {
    return false;
  }
}
