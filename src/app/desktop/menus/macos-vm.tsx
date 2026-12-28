/**
 * This Mac's macOS VMs in the worker menu, inside the desktop app on a Mac with Apple silicon: Start on the row of a
 * worker whose VM here doesn't run, what the VM does until its worker connects, and below the list one line to set up
 * a VM while this Mac has none, or how far a setup is. Both open the app's own window, where the person starts the
 * setup. Everything else about the VMs is in Settings → This computer.
 *
 * Outside the desktop app the hook returns nothing and the parts aren't rendered (their callers check `inDesktop`).
 */
import { useEffect } from "react";
import { AppWindowMac, Loader2, Play } from "lucide-react";
import { MACHINE_ROW_ACTION } from "@/app/chat/worker-row";
import type { PromptWorker } from "@/app/chat/worker-selection";
import { cn } from "@/lib/utils";
import type { MacosVm, MacosVms } from "../bridge";
import { openMacosVmSetup, refreshMacosVms, setupLine, startMacosVm, useMacosVms, vmCanStart, vmOfWorker, vmRuns } from "../macos-vms";
import { useDesktopCapability } from "../state";

/** What a worker's row says after its label when the worker runs in a VM on this Mac. */
export const MACOS_VM_NOTE = "· macOS VM here";

/** The VMs for the worker menu, read as it opens and followed by the app's events; null where the app runs none. */
export function useMenuMacosVms(open: boolean): MacosVms | null {
  const offered = useDesktopCapability("macos-vms");
  useEffect(() => {
    if (offered && open) refreshMacosVms();
  }, [offered, open]);
  return useMacosVms();
}

/** Whether the worker answers: one that went off with its VM stops responding before the server calls it gone. */
const answers = (worker: PromptWorker) => worker.live && worker.liveness !== "stale";

/** The VM of a worker's row; null when the worker runs elsewhere: one that answers isn't the worker of a VM here that
 * doesn't run, though it has its name. */
export function rowVm(macosVms: MacosVms | null, worker: PromptWorker): MacosVm | null {
  const vm = worker.remote ? null : vmOfWorker(macosVms, worker.label);
  return vm && answers(worker) && !vmRuns(vm) ? null : vm;
}

const ROW_STATES: Record<string, string> = {
  starting: "Its VM is starting…",
  running: "Its VM runs · not connected yet",
  "waiting for unlock": "Its VM resumes once this Mac is unlocked",
  stopping: "Its VM is shutting down…",
};

/** What a row says instead of "Disconnected" while its VM here does something about it; null otherwise. */
export function rowVmStatus(vm: MacosVm | null, worker: PromptWorker): string | null {
  if (!vm || worker.live) return null;
  if (vm.activity) return vm.activity.message ?? { start: "Starting its VM…", stop: "Shutting its VM down…", delete: "Deleting its VM…" }[vm.activity.action];
  return ROW_STATES[vm.state] ?? vm.error;
}

/** Start for the row of a worker whose VM doesn't run, for a row's `actions`, before the cog. It never selects the row,
 * and always shows: it is what the row is for then. While the VM starts it keeps the keyboard's focus, and does nothing. */
export function StartVmButton({ vm }: { vm: MacosVm }) {
  const name = `Start the macOS VM ${vm.name}`;
  const starting = vm.activity?.action === "start";
  const can = vmCanStart(vm);
  return (
    <button
      type="button"
      aria-label={name}
      title={name}
      aria-disabled={!can || undefined}
      onClick={can ? () => void startMacosVm(vm.name) : undefined}
      className={cn(MACHINE_ROW_ACTION, "z-10 opacity-100")}
    >
      {starting ? <Loader2 aria-hidden className="size-3.5 animate-spin" /> : <Play aria-hidden className="size-3.5" />}
    </button>
  );
}

/** Whether the row offers its VM's Start (or shows it starting). */
export function offersVmStart(vm: MacosVm | null, worker: PromptWorker): vm is MacosVm {
  return !!vm && !answers(worker) && !vm.unfinished && (vmCanStart(vm) || vm.activity?.action === "start");
}

/** The menu's line about VMs, between its list and its footer: set one up while this Mac has none, how far a setup is,
 * or go on with one that didn't finish. Nothing otherwise. */
export function MacosVmMenuLine({ macosVms, onNavigate }: { macosVms: MacosVms | null; onNavigate: () => void }) {
  if (!macosVms || (!macosVms.ready && !macosVms.setup)) return null;
  const setup = macosVms.setup;
  const unfinished = macosVms.vms.find((vm) => vm.unfinished);
  const running = setup?.state === "running";
  const line = running
    ? { title: `Setting up ${setup.vm}`, detail: setupLine(setup) }
    : setup || unfinished
      ? { title: `Continue setting up ${setup?.vm ?? unfinished!.name}…`, detail: setup?.state === "failed" && setup.step ? `It failed at “${setup.step}”` : "Its setup didn't finish" }
      : macosVms.vms.length === 0
        ? { title: "Set up a macOS VM…", detail: "A Mac of their own for your agents, on this Mac" }
        : null;
  if (!line) return null;
  return (
    <section aria-label="macOS VM" className="-mx-1 mt-1 border-t px-1 pt-1">
      <button
        type="button"
        onClick={() => {
          onNavigate();
          void openMacosVmSetup(setup ? undefined : unfinished?.name);
        }}
        className="flex w-full min-w-0 items-start gap-2 rounded-md px-2.5 py-[7px] text-left outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50"
      >
        {running ? (
          <Loader2 aria-hidden className="mt-px size-3.5 shrink-0 animate-spin text-muted-foreground" />
        ) : (
          <AppWindowMac aria-hidden className="mt-px size-3.5 shrink-0 text-muted-foreground" />
        )}
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="text-xs font-medium leading-4 [overflow-wrap:anywhere]">{line.title}</span>
          <span className="break-words text-[11px] leading-[14px] text-muted-foreground">{line.detail}</span>
        </span>
      </button>
    </section>
  );
}
