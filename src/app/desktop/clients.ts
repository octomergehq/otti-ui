/**
 * This computer's clients inside the desktop app: its worker, remote, browser and Octomerge Connect, which the
 * app installs at the server's release and runs. The app runs one worker of its own, and one remote, beside the worker or
 * without it. A worker started with otti-worker, on this computer or in its WSL, is a separate
 * worker that never keeps the app from starting its own; the lists mark it "this computer" while it runs here. The
 * worker's (or remote's) state is "external" only while another process holds its state folder.
 */
import { AGENT_HOST_CLIENT, CREDENTIAL_CLIENT_LABELS } from "@ricsam/r5d-api/credential-scopes";
import { toast } from "@/components/ui/toast";
import { desktop, desktopErrorText, type LocalClientKind, type LocalClientState, type LocalClientStatus } from "./bridge";
import { desktopState, setDesktopState } from "./state";

const NAMES: Record<LocalClientKind, string> = {
  worker: "Worker",
  remote: "Remote",
  browser: "Browser",
  connect: CREDENTIAL_CLIENT_LABELS[AGENT_HOST_CLIENT],
};

/** Whether the app runs a remote beside its worker, or without it: an app that has one does. */
export function runsRemote(): boolean {
  return desktopState().info?.capabilities.includes("local-remote") ?? false;
}

/** Whether the app's own worker is a remote, as in an app for Windows until 0.1.17: it runs agents' commands and holds no
 * workspace. */
export function workerIsRemote(): boolean {
  return desktopState().info?.platform === "win32" && !runsRemote();
}

/** Whether it is the app's worker or its remote: otti-worker, which runs agents' commands under a label. */
export const isWorkerClient = (kind: LocalClientKind): kind is "worker" | "remote" => kind === "worker" || kind === "remote";

/** The clients that run on this computer, in words: "worker, remote, browser and Octomerge Connect", or "worker, remote and
 * browser" in an app for Windows until 0.1.18, which doesn't run Octomerge Connect. */
export function clientsInWords(): string {
  const connect = desktopState().clients.find((client) => client.kind === "connect");
  const names = [...(workerIsRemote() ? ["remote"] : ["worker", ...(runsRemote() ? ["remote"] : [])]), "browser", ...(clientUnavailable(connect) ? [] : [NAMES.connect])];
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)!}`;
}

/** What a client of this computer is called, as the server's lists call it. */
export function clientName(kind: LocalClientKind): string {
  return kind === "worker" && workerIsRemote() ? "Remote" : NAMES[kind];
}

export function clientStateLabel(state: LocalClientState): string {
  switch (state) {
    case "unavailable":
      return "Unavailable";
    case "not-installed":
      return "Not installed";
    case "installing":
      return "Installing…";
    case "stopped":
      return "Stopped";
    case "starting":
      return "Starting…";
    case "running":
      return "Running";
    case "stopping":
      return "Stopping…";
    case "failed":
      return "Failed";
    case "external":
      return "Running outside the app";
  }
}

/** Whether it runs on this computer (started by the app or outside it). */
export function clientRuns(status: LocalClientStatus | null | undefined): boolean {
  return status?.state === "running" || status?.state === "external";
}

/** Whether another process, started outside the app, runs the app's worker (it holds the worker's state): the app
 * doesn't start a second copy. */
export function clientOutside(status: LocalClientStatus | null | undefined): boolean {
  return status?.state === "external";
}

export function clientBusy(status: LocalClientStatus | null | undefined): boolean {
  return status?.state === "starting" || status?.state === "stopping" || status?.state === "installing";
}

/** The browser found no Google Chrome to drive. The app reports that as "unavailable", but it lasts only until Chrome is
 * installed: it can be started again. */
export function chromeMissing(status: LocalClientStatus | null | undefined): boolean {
  return status?.kind === "browser" && !clientRuns(status) && !clientBusy(status) && /Google Chrome (?:could not be found|isn['’]t installed)|Install stable Google Chrome/i.test(status.lastError ?? "");
}

/** It can't run on this computer (the app says why in `lastError`, such as Octomerge Connect on Windows until 0.1.18): no
 * Start. */
export function clientUnavailable(status: LocalClientStatus | null | undefined): boolean {
  if (!status || chromeMissing(status)) return false;
  if (status.state === "unavailable") return true;
  return status.state === "failed" && /(doesn['’]t|does not|can['’]t|cannot) run on|isn['’]t available on|not supported on/i.test(status.lastError ?? "");
}

export function clientCanStart(status: LocalClientStatus | null | undefined): boolean {
  if (!status || clientUnavailable(status)) return false;
  return status.state === "stopped" || status.state === "failed" || status.state === "not-installed" || chromeMissing(status);
}

/** Why a start didn't go through, to show beside what was clicked; null when the person cancelled the dialog of an app
 * until 0.1.18. Apps up to 0.1.13 say something then too, since only their tray asks again. */
export function clientStartProblem(status: LocalClientStatus | null | undefined): string | null {
  if (!status || clientRuns(status) || clientBusy(status) || clientUnavailable(status)) return null;
  return chromeMissing(status) ? "Google Chrome isn't installed on this computer. Install it, then start the browser again." : status.lastError;
}

/** Why it is stopped when its account's settings shut it down or removed it (no failure: the person asked for it), in
 * words; null otherwise, and from apps that don't say (bridge 5 and older). The app then leaves it stopped, also when
 * the app starts, until it is started here again. */
export function clientStoppedNote(status: LocalClientStatus | null | undefined): string | null {
  if (status?.state !== "stopped") return null;
  if (status.stoppedFromAccount === "shutdown") return "Shut down from its settings. It stays stopped, also when the app starts, until you start it here.";
  if (status.stoppedFromAccount === "removal") return "Removed from your account in its settings. It stays stopped, also when the app starts, until you start it here: that adds it again.";
  return null;
}

/** What runs here, in words: "Worker studio-mac runs on this computer (started outside the app)"; null while it doesn't.
 * A browser's label is the server's ID for it, not a name: "Browser runs on this computer". */
export function clientRunningLine(status: LocalClientStatus | null | undefined): string | null {
  if (!status || !clientRuns(status)) return null;
  const name = clientName(status.kind);
  const label = isWorkerClient(status.kind) ? status.label : null;
  const who = label ? `${name} ${label}` : clientOutside(status) && status.kind !== "connect" ? `A ${name.toLowerCase()}` : name;
  return `${who} runs on this computer${clientOutside(status) ? " (started outside the app)" : ""}`;
}

/** The label of the worker (or browser) that runs on this computer, for marking it "this computer" in lists; null
 * while none runs or the app doesn't know its label. */
export function thisComputerLabel(status: LocalClientStatus | null | undefined): string | null {
  if (!status?.label) return null;
  return clientRuns(status) || status.state === "starting" ? status.label : null;
}

/** Every label lists mark "this computer": the app's worker's or browser's while it runs (`thisComputerLabel`), and
 * for the worker, the account's other workers the app found running on this computer or in its WSL. */
export function thisComputerLabels(status: LocalClientStatus | null | undefined): string[] {
  const own = thisComputerLabel(status);
  const others = status?.kind === "worker" && Array.isArray(status.otherWorkersHere) ? status.otherWorkersHere : [];
  const labels = others.map((worker) => worker?.label).filter((label): label is string => typeof label === "string" && label.length > 0);
  return [...new Set(own ? [own, ...labels] : labels)];
}

/** Takes the status that the app answered a call with. */
export function applyStatus(status: LocalClientStatus): void {
  setDesktopState({ clients: [...desktopState().clients.filter((client) => client.kind !== status.kind), status] });
}

/** Reads the clients again; the app also looks again for a worker started outside it (an event follows). */
export function refreshClients(): void {
  if (!desktop || !desktopState().info?.capabilities.includes("local-clients")) return;
  void desktop
    .clients()
    .then((clients) => setDesktopState({ clients }))
    .catch(() => undefined);
}

/** Reads the app's settings again (the servers allowed to run clients change with a permission). */
export function refreshAppSettings(): void {
  if (!desktop || !desktopState().info?.capabilities.includes("app-settings")) return;
  void desktop
    .appSettings()
    .then((appSettings) => setDesktopState({ appSettings }))
    .catch(() => undefined);
}

/** Starts the client, which the app installs first where it isn't yet. Call it from the person's click: that is what lets
 * a client in that never ran here (an app until 0.1.18 asks in a dialog of its own then). What follows arrives as
 * events. Resolves with the status the app answered. */
export async function startClient(kind: LocalClientKind): Promise<LocalClientStatus | null> {
  if (!desktop) return null;
  try {
    const status = await desktop.startClient(kind);
    applyStatus(status);
    const problem = clientStartProblem(status);
    if (problem) toast.error(`${clientName(kind)} didn't start`, problem);
    // Another process runs the app's worker already: the app doesn't start a second copy.
    else if (isWorkerClient(kind) && clientOutside(status)) toast.info(`${clientRunningLine(status)}.`, status.lastError ?? undefined);
    return status;
  } catch (error) {
    toast.error(`${clientName(kind)} couldn't start`, desktopErrorText(error));
    return null;
  } finally {
    refreshAppSettings();
  }
}

export async function stopClient(kind: LocalClientKind): Promise<void> {
  if (!desktop) return;
  try {
    applyStatus(await desktop.stopClient(kind));
  } catch (error) {
    toast.error(`${clientName(kind)} couldn't stop`, desktopErrorText(error));
  } finally {
    refreshAppSettings();
  }
}

/** Sets whether it starts with the app. Call it from the person's click, as `startClient`. */
export async function setClientAutoStart(kind: LocalClientKind, autoStart: boolean): Promise<void> {
  if (!desktop) return;
  try {
    applyStatus(await desktop.setClientAutoStart(kind, autoStart));
  } catch (error) {
    toast.error("Couldn't change it", desktopErrorText(error));
  } finally {
    refreshAppSettings();
  }
}

/** The client's latest output, or why it can't be read. */
export async function readClientLog(kind: LocalClientKind): Promise<string> {
  if (!desktop) return "";
  try {
    return (await desktop.clientLog(kind)) || "The log is empty.";
  } catch (error) {
    return desktopErrorText(error);
  }
}
