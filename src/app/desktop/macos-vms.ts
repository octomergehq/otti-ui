/**
 * This Mac's macOS VMs inside the desktop app, on a Mac with Apple silicon: the app lists them, starts, stops and
 * deletes them, and sets one up in a window of its own, where the person starts the setup. An app that predates them
 * (or runs elsewhere) doesn't offer the capability, and nothing here shows.
 */
import { useEffect } from "react";
import { queryClient } from "@/api/client";
import { dismissToast, toast } from "@/components/ui/toast";
import { desktop, desktopErrorText, type MacosVm, type MacosVmAction, type MacosVms, type MacosVmSetupProgress } from "./bridge";
import { desktopState, setDesktopState, useDesktopCapability, useDesktopState } from "./state";

/** How often a page that shows the VMs asks for them. */
const POLL_MS = 4_000;

const capable = () => desktopState().info?.capabilities.includes("macos-vms") ?? false;

/** The VMs as the app last told them; null where it runs none, and until it answered. */
export function useMacosVms(): MacosVms | null {
  const offered = useDesktopCapability("macos-vms");
  const macosVms = useDesktopState((current) => current.macosVms);
  return offered ? macosVms : null;
}

/** Reads the VMs; the app also looks again, and an event follows what it finds. */
export function refreshMacosVms(): void {
  if (!desktop || !capable()) return;
  void desktop
    .macosVms()
    .then((macosVms) => setDesktopState({ macosVms }))
    .catch(() => undefined);
}

/** How many parts of the page show the VMs with why something failed. */
let following = 0;

/** Follows the VMs while a page shows them: at once, then every few seconds while the page can be seen. */
export function useFollowMacosVms(): void {
  const offered = useDesktopCapability("macos-vms");
  useEffect(() => {
    if (!offered) return;
    following += 1;
    const ask = () => {
      if (document.visibilityState === "visible") refreshMacosVms();
    };
    ask();
    const timer = window.setInterval(ask, POLL_MS);
    document.addEventListener("visibilitychange", ask);
    return () => {
      following -= 1;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", ask);
    };
  }, [offered]);
}

/** Whether the VM's window runs, or a command holds the VM. */
export function vmRuns(vm: MacosVm): boolean {
  return ["running", "starting", "stopping", "paused", "waiting for unlock", "busy"].includes(vm.state);
}

export type VmTone = "ok" | "info" | "warn" | "muted";

const ACTIVITY_LABELS: Record<MacosVmAction, string> = { start: "Starting…", stop: "Stopping…", delete: "Deleting…" };

/** What the VM is doing, in a word or two; a state this web app doesn't know as the app says it. */
export function vmStateLabel(vm: MacosVm): { label: string; tone: VmTone } {
  if (vm.activity) return { label: ACTIVITY_LABELS[vm.activity.action], tone: "info" };
  switch (vm.state) {
    case "running":
      return { label: "Running", tone: "ok" };
    case "starting":
      return { label: "Starting…", tone: "info" };
    case "stopping":
      return { label: "Shutting down…", tone: "info" };
    case "waiting for unlock":
      return { label: "Waiting for unlock", tone: "warn" };
    case "busy":
      return { label: "Busy", tone: "info" };
    case "paused":
    case "saved":
      return { label: "Paused", tone: "muted" };
    case "stopped":
      return { label: "Stopped", tone: "muted" };
    case "not moved":
      return { label: "Earlier version", tone: "warn" };
    default:
      return { label: vm.state.charAt(0).toUpperCase() + vm.state.slice(1), tone: "muted" };
  }
}

/** Whether Start and Stop can do something with it now. */
export const vmCanStart = (vm: MacosVm) => !vm.activity && (vm.state === "stopped" || vm.state === "saved");
export const vmCanStop = (vm: MacosVm) => !vm.activity && ["running", "paused", "waiting for unlock"].includes(vm.state);

/** The VM whose worker has `label`, on the connected server or made by hand; null for none. */
export function vmOfWorker(macosVms: MacosVms | null, label: string): MacosVm | null {
  return macosVms?.vms.find((vm) => vm.workerLabel === label) ?? null;
}

/** A setup's progress in one line: "Install macOS, 42%". */
export function setupLine(setup: MacosVmSetupProgress): string {
  if (setup.needsApproval) return "Waits for you to approve the VM's sign-in";
  return `${setup.step ?? "Starting"}${setup.fraction === null ? "" : `, ${Math.floor(setup.fraction * 100)}%`}`;
}

const TITLES: Record<MacosVmAction, string> = { start: "didn't start", stop: "didn't stop", delete: "wasn't deleted" };

/** The message that says why the last action on a VM failed: the next one takes it away. */
const failureToasts = new Map<string, number>();

/** Has the app do something with a VM; what follows arrives as events, and a failure stays on the VM until the next
 * thing the app does with it. Its worker comes or goes with it. */
async function act(name: string, action: MacosVmAction, call: (bridge: NonNullable<typeof desktop>) => Promise<MacosVms>): Promise<void> {
  if (!desktop) return;
  const earlier = failureToasts.get(name);
  if (earlier !== undefined) dismissToast(earlier);
  failureToasts.delete(name);
  const failed = (why: string) => failureToasts.set(name, toast.error(`${name} ${TITLES[action]}`, why));
  try {
    const macosVms = await call(desktop);
    setDesktopState({ macosVms });
    const problem = macosVms.vms.find((vm) => vm.name === name)?.error;
    // The section says it on the VM itself.
    if (problem && !following) failed(problem);
  } catch (error) {
    failed(desktopErrorText(error));
  } finally {
    void queryClient.invalidateQueries({ queryKey: ["getUserWorkers"] });
  }
}

export const startMacosVm = (name: string) => act(name, "start", (bridge) => bridge.startMacosVm(name));
export const stopMacosVm = (name: string) => act(name, "stop", (bridge) => bridge.stopMacosVm(name));
/** Turns it off, as pulling a plug does, once the person agrees in the app's own dialog. */
export const turnOffMacosVm = (name: string) => act(name, "stop", (bridge) => bridge.stopMacosVm(name, { turnOff: true }));
/** Asks in the app's own dialog how to delete it. */
export const deleteMacosVm = (name: string) => act(name, "delete", (bridge) => bridge.deleteMacosVm(name));

/** Shows the app's window that sets up a macOS VM: a new one, or `name`, one whose setup didn't finish. */
export async function openMacosVmSetup(name?: string): Promise<void> {
  if (!desktop) return;
  try {
    await desktop.openMacosVmSetup(name);
  } catch (error) {
    toast.error("Couldn't open the setup", desktopErrorText(error));
  }
}
