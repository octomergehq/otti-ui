/**
 * What the desktop app has told the web app: who is signed in, this computer's clients, whether it
 * is kept awake, the app's settings and its updates, read once when the web app starts, and this Mac's macOS VMs, read while
 * something shows them (macos-vms.ts). Kept current by the app's events. Empty in a browser.
 */
import { useSyncExternalStore } from "react";
import { desktop, type AppSettings, type DesktopEvent, type DesktopInfo, type KeepAwake, type LocalClientKind, type LocalClientStatus, type MacosVms, type ServerAccount, type SignInState, type UpdateStatus } from "./bridge";

export type DesktopState = {
  info: DesktopInfo | null;
  /** The connected server and who is signed in there; null until the app answered. */
  account: ServerAccount | null;
  signIn: SignInState;
  clients: LocalClientStatus[];
  /** Since when each of them doesn't run (nor starts or stops), as far as this page saw it; absent while it does. */
  quietSince: Partial<Record<LocalClientKind, number>>;
  /** Whether this computer is kept awake while agents work on it; null for one that doesn't go to sleep by itself. */
  keepAwake: KeepAwake | null;
  /** This Mac's macOS VMs; null until something asked for them, and where the app runs none. */
  macosVms: MacosVms | null;
  appSettings: AppSettings | null;
  update: UpdateStatus | null;
};

let state: DesktopState = { info: null, account: null, signIn: { state: "idle" }, clients: [], quietSince: {}, keepAwake: null, macosVms: null, appSettings: null, update: null };
const listeners = new Set<() => void>();
const eventListeners = new Set<(event: DesktopEvent) => void>();
/** The latest request to show something (navigate, command) that came before the page listened: given to the first
 * listener, so a chat opened from a notification while the page loads still opens. */
let pendingRequest: DesktopEvent | null = null;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function desktopState(): DesktopState {
  return state;
}

const QUIET_STATES: ReadonlySet<string> = new Set(["not-installed", "stopped", "failed", "unavailable"]);

export function setDesktopState(patch: Partial<Omit<DesktopState, "quietSince">>) {
  const quiet = patch.clients?.filter((client) => QUIET_STATES.has(client.state));
  state = { ...state, ...patch, ...(quiet ? { quietSince: Object.fromEntries(quiet.map(({ kind }) => [kind, state.quietSince[kind] ?? Date.now()])) } : {}) };
  for (const listener of listeners) listener();
}

/** A part of the desktop state; re-renders when that part changes. `select` must return a part of the
 * state as it is (not a new object). */
export function useDesktopState<T>(select: (current: DesktopState) => T): T {
  return useSyncExternalStore(
    subscribe,
    () => select(state),
    () => select(state),
  );
}

export const useDesktopInfo = () => useDesktopState((current) => current.info);
export const useDesktopAccount = () => useDesktopState((current) => current.account);
export const useDesktopSignIn = () => useDesktopState((current) => current.signIn);
export const useDesktopClients = () => useDesktopState((current) => current.clients);
export const useDesktopAppSettings = () => useDesktopState((current) => current.appSettings);
export const useDesktopUpdate = () => useDesktopState((current) => current.update);

/** This computer's client of `kind`, as the app runs it (null in a browser, or before the app answered). */
export function useLocalClient(kind: LocalClientKind): LocalClientStatus | null {
  const clients = useDesktopClients();
  return clients.find((client) => client.kind === kind) ?? null;
}

/** Whether the app offers `capability` (false in a browser, and until the app answered). */
export function useDesktopCapability(capability: DesktopInfo["capabilities"][number]): boolean {
  const info = useDesktopInfo();
  return info?.capabilities.includes(capability) ?? false;
}

/** Listens to the app's events (navigate, command, …) for as long as the returned function isn't called. */
export function onDesktopEvent(listener: (event: DesktopEvent) => void): () => void {
  eventListeners.add(listener);
  if (pendingRequest) {
    const request = pendingRequest;
    pendingRequest = null;
    queueMicrotask(() => eventListeners.has(listener) && listener(request));
  }
  return () => {
    eventListeners.delete(listener);
  };
}

/** The account as the app knows it now. A sign-in that ended elsewhere (its device was revoked, the account deleted)
 * takes the app's approval along, which the app itself keeps: the page then offers to sign in again, rather than wait for
 * that approval to open the chats. */
function setAccount(account: ServerAccount) {
  const ended = state.signIn.state === "approved" && !!state.account?.signedIn && !account.signedIn && !account.problem;
  setDesktopState({ account, ...(ended ? { signIn: { state: "idle" } } : {}) });
}

function applyEvent(event: DesktopEvent) {
  if (event.type === "account") setAccount(event.account);
  else if (event.type === "sign-in") setDesktopState({ signIn: event.signIn, ...(event.signIn.state === "approved" ? { account: event.signIn.account } : {}) });
  else if (event.type === "clients") setDesktopState({ clients: event.clients });
  else if (event.type === "keep-awake") setDesktopState({ keepAwake: event.keepAwake });
  else if (event.type === "macos-vms") setDesktopState({ macosVms: event.macosVms });
  else if (event.type === "update") setDesktopState({ update: event.update });
  else if (event.type === "app-settings") setDesktopState({ appSettings: event.settings });
  if ((event.type === "navigate" || event.type === "command") && eventListeners.size === 0) {
    pendingRequest = event;
    return;
  }
  for (const listener of eventListeners) {
    try {
      listener(event);
    } catch (error) {
      console.error("A desktop event listener failed", error);
    }
  }
}

let started: Promise<void> | null = null;

/** Reads what the app knows and follows its events; once, and only inside the desktop app. Resolves
 * once the account is known. */
export function startDesktopState(): Promise<void> {
  if (!desktop) return Promise.resolve();
  if (started) return started;
  const bridge = desktop;
  bridge.on(applyEvent);
  started = (async () => {
    const [info, account] = await Promise.all([bridge.info().catch(() => null), bridge.account().catch(() => null)]);
    setDesktopState({ info, account: account ?? state.account });
    const capable = (capability: DesktopInfo["capabilities"][number]) => info?.capabilities.includes(capability) ?? false;
    // The rest isn't needed to show the first page.
    void (async () => {
      const [clients, keepAwake, appSettings, update] = await Promise.all([
        capable("local-clients") ? bridge.clients().catch(() => null) : Promise.resolve(null),
        capable("keep-awake") ? bridge.keepAwake().catch(() => null) : Promise.resolve(null),
        capable("app-settings") ? bridge.appSettings().catch(() => null) : Promise.resolve(null),
        capable("updates") ? bridge.updateStatus().catch(() => null) : Promise.resolve(null),
      ]);
      setDesktopState({ ...(clients ? { clients } : {}), ...(keepAwake ? { keepAwake } : {}), ...(appSettings ? { appSettings } : {}), ...(update ? { update } : {}) });
    })();
  })();
  return started;
}

/** Reads the account again (the app checks the sign-in itself; this asks for what it knows now). */
export async function refreshDesktopAccount(): Promise<ServerAccount | null> {
  if (!desktop) return null;
  try {
    const account = await desktop.account();
    setAccount(account);
    return account;
  } catch {
    return state.account;
  }
}
