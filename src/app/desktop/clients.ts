/**
 * This computer's clients inside the desktop app: its worker, browser and Otti Connect, which the app
 * installs at the server's release and runs. The app runs one worker of its own. A worker started with
 * otti-worker, on this computer or in its WSL, is a separate worker that never keeps the app from starting
 * its own; the lists mark it "this computer" while it runs here. The worker's state is "external" only while
 * another process holds the app's worker's state.
 */
import { toast } from "@/components/ui/toast";
import { desktop, desktopErrorText, type LocalClientKind, type LocalClientState, type LocalClientStatus } from "./bridge";
import { desktopState, setDesktopState } from "./state";

export const CLIENT_NAMES: Record<LocalClientKind, string> = {
  worker: "Worker",
  browser: "Browser",
  connect: "Otti Connect",
};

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

/** It can't run on this computer (the app says why in `lastError`, such as Otti Connect on Windows): no Start. */
export function clientUnavailable(status: LocalClientStatus | null | undefined): boolean {
  if (!status) return false;
  if (status.state === "unavailable") return true;
  return status.state === "failed" && /(doesn['’]t|does not|can['’]t|cannot) run on|isn['’]t available on|not supported on/i.test(status.lastError ?? "");
}

export function clientCanStart(status: LocalClientStatus | null | undefined): boolean {
  if (!status || clientUnavailable(status)) return false;
  return status.state === "stopped" || status.state === "failed" || status.state === "not-installed";
}

/** Why a start didn't go through (a cancelled permission, a failure), to show beside what was clicked. */
export function clientStartProblem(status: LocalClientStatus | null | undefined): string | null {
  if (!status || clientRuns(status) || clientBusy(status) || clientUnavailable(status)) return null;
  return status.lastError;
}

/** Why it is stopped when its account's settings shut it down or removed it (no failure: the person asked for it), in
 * words; null otherwise, and from apps that don't say (bridge 5 and older). The app then leaves it stopped, also when
 * the app starts, until it is started here again. */
export function clientStoppedNote(status: LocalClientStatus | null | undefined): string | null {
  if (status?.state !== "stopped") return null;
  if (status.stoppedFromAccount === "shutdown") return "Shut down from its settings. It stays stopped, also when Otti Desktop starts, until you start it here.";
  if (status.stoppedFromAccount === "removal") return "Removed from your account in its settings. It stays stopped, also when Otti Desktop starts, until you start it here: that adds it again.";
  return null;
}

/** What runs here, in words: "Worker studio-mac runs on this computer (started outside the app)"; null while it doesn't.
 * A browser's label is the server's ID for it, not a name: "Browser runs on this computer". */
export function clientRunningLine(status: LocalClientStatus | null | undefined): string | null {
  if (!status || !clientRuns(status)) return null;
  const name = CLIENT_NAMES[status.kind];
  const label = status.kind === "worker" ? status.label : null;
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

function applyStatus(status: LocalClientStatus) {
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

/** Starts the client. The app asks the person in its own dialog the first time a server starts one here; what
 * follows arrives as events. Resolves with the status the app answered. */
export async function startClient(kind: LocalClientKind): Promise<LocalClientStatus | null> {
  if (!desktop) return null;
  try {
    const status = await desktop.startClient(kind);
    applyStatus(status);
    const problem = clientStartProblem(status);
    if (problem) toast.error(`${CLIENT_NAMES[kind]} didn't start`, problem);
    // Another process runs the app's worker already: the app doesn't start a second copy.
    else if (kind === "worker" && clientOutside(status)) toast.info(`${clientRunningLine(status)}.`, status.lastError ?? undefined);
    else if (kind === "connect" && !clientUnavailable(status) && desktopState().info?.platform !== "win32")
      toast.info("Otti Connect is starting", "It signs in with a code it prints in its log: Settings → This computer → Otti Connect → Log.");
    return status;
  } catch (error) {
    toast.error(`${CLIENT_NAMES[kind]} couldn't start`, desktopErrorText(error));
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
    toast.error(`${CLIENT_NAMES[kind]} couldn't stop`, desktopErrorText(error));
  } finally {
    refreshAppSettings();
  }
}

export async function setClientAutoStart(kind: LocalClientKind, autoStart: boolean): Promise<void> {
  if (!desktop) return;
  try {
    applyStatus(await desktop.setClientAutoStart(kind, autoStart));
  } catch (error) {
    toast.error("Couldn't change it", desktopErrorText(error));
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
