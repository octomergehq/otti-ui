/**
 * The coding agents that a person authorized together with the desktop app: the page that authorizes the app signs in
 * this computer's agents too (the approval page of an earlier app names them, ticked). The app keeps their sign-in for
 * the connector and leaves the start to the page, so this starts it, wherever in the app the person is by then: what
 * they authorized happens without another click. The app still asks before it installs anything here, and from then on
 * the connector starts with the app.
 *
 * A new account has no computer yet where its agents could work. Then this computer is started for that too, with its
 * browser, and the app asks once for all of them (`startTogether`; an app without it is asked for the connector alone,
 * and the setup's next steps ask for the rest).
 *
 * The page isn't told what was approved. Their sign-in in the account's list says it: the app collected it, and nothing
 * has used it yet.
 */
import { useSyncExternalStore } from "react";
import { AGENT_HOST_CLIENT } from "@ricsam/r5d-api/credential-scopes";
import { client } from "@/api/client";
import { workspaceWorkers } from "@/app/onboarding/onboarding-state";
import { desktop, type SignInState } from "./bridge";
import { refreshAppSettings, refreshClients } from "./clients";
import { desktopState } from "./state";

/** The app collects the agents' sign-in right after its own, or at its next look a few seconds later. */
const LOOKS = 8;
const LOOK_EVERY_MS = 1_500;
/** The window has just changed from the sign-in to its first page: the person sees that before the app's question. */
const FIRST_LOOK_MS = 1_000;

/** Whether the app asked for the agents' sign-in with its latest one: apps before 0.1.15 don't. */
let asked = false;

/** Follows the app's sign-in; call it whenever that changes. */
export function followAgentsApproval(signIn: SignInState): void {
  if (signIn.state === "waiting") asked = signIn.agents ?? asksForAgents(signIn.verificationUriComplete);
  else {
    const approved = asked && signIn.state === "approved";
    asked = false;
    if (approved) void startApprovedAgents();
  }
}

/** Whether the approval page's address names the agents' code: how an app before bridge 10 says it. */
function asksForAgents(page: string): boolean {
  try {
    return new URL(page).searchParams.has("agents");
  } catch {
    return false;
  }
}

/** Whether the agents that were just authorized are about to be started here. */
let coming = false;
const watchers = new Set<() => void>();
function setComing(value: boolean): void {
  if (coming === value) return;
  coming = value;
  for (const watcher of watchers) watcher();
}
const watch = (watcher: () => void) => {
  watchers.add(watcher);
  return () => void watchers.delete(watcher);
};

/** Whether the agents that were just authorized start by themselves within moments. A button for it would be in the way,
 * and would have the app ask about them alone. */
export const useAgentsComing = (): boolean => useSyncExternalStore(watch, () => coming);

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function startApprovedAgents(): Promise<void> {
  setComing(true);
  try {
    await startOnceCollected();
  } finally {
    setComing(false);
  }
}

async function startOnceCollected(): Promise<void> {
  for (let look = 0; look < LOOKS; look++) {
    await pause(look ? LOOK_EVERY_MS : FIRST_LOOK_MS);
    const { account, clients } = desktopState();
    // Less than Full access can't read the sign-ins: the person starts the agents then.
    if (account?.signedIn && !account.canRunWorker) return;
    // Started by the person or by the app meanwhile, or nothing this app runs.
    const state = clients.find((status) => status.kind === "connect")?.state;
    if (state !== "not-installed" && state !== "stopped") return;
    if (!(await agentsApproved())) continue;
    try {
      if (await needsThisComputer()) {
        // The app says which it covers: an earlier one doesn't start the browser.
        const covered = (await desktop?.startTogether()) ?? [];
        // Each waits for the same question; one that the person declines stays off.
        await Promise.all(covered.map(({ kind }) => desktop?.setClientAutoStart(kind, true)));
      } else {
        // This asks, and leaves them off where the person declines, now or at an earlier sign-in: a start would be
        // refused then, which reads like a failure.
        const agents = await desktop?.setClientAutoStart("connect", true);
        if (agents?.autoStart) await desktop?.startClient("connect");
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
  if (!desktopState().info?.capabilities.includes("start-together")) return false;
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
