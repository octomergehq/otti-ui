/**
 * This Mac's macOS VMs, on a Mac with Apple silicon: one card each, with what the VM is doing, its worker and whether
 * that is connected, its macOS and what it takes; Start or Stop, and Delete… in its menu. A setup under way shows its
 * step and progress on its VM's card (or on one of its own until the VM is there), with the way to the app's setup
 * window, which goes on with a setup that didn't finish too. A VM that setup didn't make, or made for another server,
 * is listed as such. The person agrees to what matters in the app's own dialogs and window: installing otti-macos-vm,
 * deleting or turning off a VM, and starting a setup.
 */
import { useState, type ComponentProps, type ReactNode } from "react";
import { AppWindowMac, Loader2, Play, Power, Square, Trash2 } from "lucide-react";
import { api } from "@/api/client";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import { promptWorkers, type PromptWorker } from "@/app/chat/worker-selection";
import { LoadingState, RowMenu, SettingsSection, StatusBadge, TOUCH_BUTTON, type RowMenuItem, type StatusTone } from "@/app/settings/settings-ui";
import type { MacosVm, MacosVmAction, MacosVmSetupProgress } from "../bridge";
import {
  deleteMacosVm,
  openMacosVmSetup,
  setupLine,
  startMacosVm,
  stopMacosVm,
  turnOffMacosVm,
  useFollowMacosVms,
  useMacosVms,
  vmCanStart,
  vmCanStop,
  vmRuns,
  vmStateLabel,
} from "../macos-vms";
import { useDesktopCapability } from "../state";

export function MacosVmsSection() {
  return useDesktopCapability("macos-vms") ? <Vms /> : null;
}

function Vms() {
  useFollowMacosVms();
  const macosVms = useMacosVms();
  const workersQuery = api.getUserWorkers.useQuery({ queryKey: ["getUserWorkers"], queryData: {}, refetchInterval: 5_000 });
  const workers = workersQuery.data?.status === 200 ? promptWorkers(workersQuery.data.payload, workersQuery.dataUpdatedAt, Date.now(), { remotes: true }) : null;
  const setup = macosVms?.setup ?? null;
  const vms = macosVms?.vms ?? [];
  const nothing = !!macosVms?.ready && vms.length === 0 && !setup;
  // Setup makes one VM for a server: with that one here, there is nothing to set up.
  const offersSetup = !!macosVms?.ready && !setup && !vms.some((vm) => vm.setUp === "this-server");
  return (
    <SettingsSection
      id="macos-vms"
      title="macOS VMs"
      description="macOS virtual machines on this Mac, for your agents."
      docs={{ page: "get-started/desktop", anchor: "a-macos-vm-for-your-agents" }}
      actions={offersSetup && !nothing ? <SetUpButton variant="outline" /> : null}
    >
      {!macosVms?.ready && !setup ? <LoadingState label="Looking for macOS VMs on this Mac…" /> : null}
      {macosVms?.error ? <p className="break-words text-sm text-destructive">{macosVms.error}</p> : null}
      {nothing ? (
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-3 rounded-lg border border-dashed p-4">
          <VmIcon />
          <p className="min-w-0 flex-1 basis-60 text-sm text-muted-foreground">
            A macOS VM gives your agents a Mac of their own on this Mac: they build, test and use apps there with full access, away from your files. Setting one up takes about 20 minutes and 30 GB of disk.
          </p>
          <SetUpButton />
        </div>
      ) : null}
      {/* A setup whose VM isn't there yet: macOS is being downloaded or installed. */}
      {setup && !vms.some((vm) => vm.name === setup.vm) ? <VmCard name={setup.vm} vm={null} setup={setup} workers={workers} /> : null}
      {vms.map((vm) => (
        <VmCard key={vm.name} name={vm.name} vm={vm} setup={setup?.vm === vm.name ? setup : null} workers={workers} />
      ))}
    </SettingsSection>
  );
}

function SetUpButton({ variant = "default" }: { variant?: "default" | "outline" }) {
  return (
    <Button type="button" size="sm" variant={variant} className={TOUCH_BUTTON} onClick={() => void openMacosVmSetup()}>
      Set Up a macOS VM…
    </Button>
  );
}

function VmIcon() {
  return (
    <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground">
      <AppWindowMac className="size-4" />
    </span>
  );
}

/** Bytes as macOS counts a disk (thousands), and as it counts memory (1,024s). */
const diskText = (bytes: number) => (bytes >= 1e10 ? `${Math.round(bytes / 1e9)} GB` : bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.round(bytes / 1e6)} MB`);
const memoryText = (bytes: number) => `${Number((bytes / 1024 ** 3).toFixed(1))} GB`;

/** What the VM is made of: "macOS 27.3.1 · 4 CPUs · 8 GB memory · 31 GB on disk". */
function factsText(vm: MacosVm): string {
  return [
    vm.macOS ? `macOS ${vm.macOS}` : null,
    vm.cpuCount ? `${vm.cpuCount} CPU${vm.cpuCount === 1 ? "" : "s"}` : null,
    vm.memoryBytes ? `${memoryText(vm.memoryBytes)} memory` : null,
    vm.diskUsedBytes ? `${diskText(vm.diskUsedBytes)} on disk` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

const SETUP_BADGES: Record<MacosVmSetupProgress["state"], { label: string; tone: StatusTone }> = {
  running: { label: "Setting up", tone: "info" },
  failed: { label: "Setup failed", tone: "error" },
  stopped: { label: "Setup stopped", tone: "warn" },
};

function VmCard({ name, vm, setup, workers }: { name: string; vm: MacosVm | null; setup: MacosVmSetupProgress | null; workers: PromptWorker[] | null }) {
  // A click shows at once, until the app says what it does.
  const [pending, setPending] = useState<MacosVmAction | null>(null);
  const run = async (doing: MacosVmAction, action: () => Promise<void>) => {
    setPending(doing);
    try {
      await action();
    } finally {
      setPending(null);
    }
  };
  const badge = setup ? SETUP_BADGES[setup.state] : vm ? vmStateLabel(vm) : null;
  const setupRuns = setup?.state === "running";
  const goesOn = !!vm?.unfinished || (!!setup && !setupRuns);
  const doing = vm?.activity?.action ?? pending;
  const busy = doing !== null;

  let action: ReactNode = null;
  if (setupRuns)
    action = (
      <Button type="button" size="sm" variant={setup.needsApproval ? "default" : "outline"} className={TOUCH_BUTTON} onClick={() => void openMacosVmSetup()}>
        Show setup
      </Button>
    );
  else if (goesOn)
    action = (
      <Button type="button" size="sm" className={TOUCH_BUTTON} disabled={busy} onClick={() => void openMacosVmSetup(vm?.unfinished ? name : undefined)}>
        Continue setup…
      </Button>
    );
  else if (vm && vm.state !== "not moved" && vm.activity?.action !== "delete")
    action =
      doing === "stop" || (doing !== "start" && vmRuns(vm)) ? (
        <ActionButton variant="outline" busy={busy} disabled={!busy && !vmCanStop(vm)} onClick={() => void run("stop", () => stopMacosVm(name))}>
          {doing === "stop" ? <Loader2 aria-hidden className="animate-spin" /> : <Square aria-hidden />}
          Stop
        </ActionButton>
      ) : (
        <ActionButton busy={busy} disabled={!busy && !vmCanStart(vm)} onClick={() => void run("start", () => startMacosVm(name))}>
          {doing === "start" ? <Loader2 aria-hidden className="animate-spin" /> : <Play aria-hidden />}
          Start
        </ActionButton>
      );

  const items: RowMenuItem[] =
    vm && !setupRuns && vm.state !== "not moved"
      ? [
          ...(goesOn && vmRuns(vm) ? [{ label: "Stop", icon: Square, disabled: busy || !vmCanStop(vm), onSelect: () => void run("stop", () => stopMacosVm(name)) }] : []),
          { label: "Delete…", icon: Trash2, destructive: true, disabled: busy, onSelect: () => void run("delete", () => deleteMacosVm(name)) },
        ]
      : [];

  const facts = vm ? factsText(vm) : "";
  return (
    <section aria-label={name} className="min-w-0 overflow-hidden rounded-lg border bg-card">
      <div className="flex min-w-0 flex-wrap items-start gap-3 p-4">
        <VmIcon />
        <div className="min-w-0 flex-1 basis-52 space-y-0.5">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h3 className="min-w-0 break-words text-sm font-semibold">{name}</h3>
            {badge ? (
              <StatusBadge tone={badge.tone} title={vm?.state === "saved" && !setup ? "Its window was closed. Start resumes macOS where it was." : undefined}>
                {badge.label}
              </StatusBadge>
            ) : null}
          </div>
          {facts ? <p className="break-words text-sm text-muted-foreground">{facts}</p> : null}
          {vm ? <WorkerLine vm={vm} workers={workers} /> : setup && !setup.thisServer ? <p className="text-sm text-muted-foreground">For another server.</p> : null}
          {vm?.activity?.message ? (
            <p role="status" className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
              {vm.activity.action === "delete" ? <Loader2 aria-hidden className="size-3.5 shrink-0 animate-spin" /> : null}
              <span className="min-w-0 break-words">{vm.activity.message}</span>
            </p>
          ) : null}
        </div>
        {action || items.length ? (
          <div className="flex shrink-0 items-center gap-1">
            {action}
            <RowMenu label={`Actions for ${name}`} items={items} className="md:size-8" />
          </div>
        ) : null}
      </div>
      {setup ? <SetupPart setup={setup} /> : null}
      {vm?.error ? (
        <Notice tone="error">
          <span className="min-w-0 flex-1 basis-60 break-words">{vm.error}</span>
          {vm.canTurnOff ? (
            <Button type="button" size="sm" variant="outline" className={cn(TOUCH_BUTTON, "text-foreground")} disabled={busy} onClick={() => void run("stop", () => turnOffMacosVm(name))}>
              <Power aria-hidden />
              Turn Off…
            </Button>
          ) : null}
        </Notice>
      ) : vm?.unfinished && !setup ? (
        <Notice>Its setup didn't finish. Continue setup goes on where it stopped.</Notice>
      ) : vm?.state === "waiting for unlock" ? (
        <Notice>It resumes once this Mac is unlocked: macOS can't read the VM's saved state before.</Notice>
      ) : vm?.state === "not moved" ? (
        <Notice>An earlier version of otti-macos-vm runs it. Close its window, and it is listed here like the others.</Notice>
      ) : null}
    </section>
  );
}

/** Start or Stop. While the app works it is marked as waiting rather than disabled, so that it keeps the keyboard's
 * focus, and as the one becomes the other. */
function ActionButton({ busy, onClick, ...props }: Omit<ComponentProps<typeof Button>, "type" | "size" | "className"> & { busy: boolean }) {
  return (
    <Button
      type="button"
      size="sm"
      aria-disabled={busy || undefined}
      onClick={busy ? undefined : onClick}
      className={cn(TOUCH_BUTTON, "select-none aria-disabled:cursor-default aria-disabled:opacity-50")}
      {...props}
    />
  );
}

/** Whose the VM is: its worker on the connected server and whether that is connected, or that it is another server's. */
function WorkerLine({ vm, workers }: { vm: MacosVm; workers: PromptWorker[] | null }) {
  if (vm.setUp === "another-server") return <p className="text-sm text-muted-foreground">Set up for another server.</p>;
  const byHand = vm.setUp === "by-hand" ? "Made by hand, not by Otti Desktop's setup." : null;
  if (!vm.workerLabel) return byHand ? <p className="text-sm text-muted-foreground">{byHand}</p> : null;
  const worker = workers?.find((item) => item.label === vm.workerLabel) ?? null;
  // While macOS doesn't run in the VM, a connected worker of that name is another machine's, or the server hasn't seen
  // it go yet.
  const runs = vm.state === "running" || vm.state === "stopping" || vm.state === "busy";
  const connected = runs && worker?.live === true;
  const words = connected
    ? worker.liveness === "stale"
      ? "not responding"
      : "connected"
    : !workers || (!runs && worker?.live)
      ? null
      : worker
        ? "not connected"
        : // Its setup signs it in; one made by hand may serve another server.
          vm.unfinished || vm.setUp === "by-hand"
          ? null
          : "not in your account";
  return (
    <>
      <p className="flex min-w-0 items-start gap-1.5 text-sm text-muted-foreground">
        <span aria-hidden className={cn("mt-1.5 size-2 shrink-0 rounded-full", !connected ? "bg-muted-foreground/45" : worker.liveness === "stale" ? "bg-amber-500" : "bg-emerald-500")} />
        <span className="min-w-0">
          Worker <span className="break-all font-medium text-foreground">{vm.workerLabel}</span>
          {words ? ` · ${words}` : null}
        </span>
      </p>
      {byHand ? <p className="text-sm text-muted-foreground">{byHand}</p> : null}
    </>
  );
}

/** A setup's step and how far it is, or why it ended. */
function SetupPart({ setup }: { setup: MacosVmSetupProgress }) {
  if (setup.state !== "running")
    return (
      <Notice tone={setup.state === "failed" ? "error" : "muted"}>
        <span className="min-w-0 whitespace-pre-line break-words">
          {setup.state === "failed" && setup.step ? <span className="font-medium">{setup.step}: </span> : null}
          {setup.message ?? "Setup ended before it was done."}
        </span>
      </Notice>
    );
  // The bar is the step's, as its percentage beside it is; a step that can't tell how far it is only turns.
  return (
    <div className="space-y-2 border-t px-4 py-3">
      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <p role="status" className={cn("flex min-w-0 items-center gap-2 font-medium", setup.needsApproval && "text-amber-700 dark:text-amber-300")}>
          {setup.fraction === null && !setup.needsApproval ? <Loader2 aria-hidden className="size-3.5 shrink-0 animate-spin text-muted-foreground" /> : null}
          <span className="min-w-0 break-words">{setupLine(setup)}</span>
        </p>
        <p className="shrink-0 text-xs tabular-nums text-muted-foreground">
          Step {Math.min(setup.stepsDone + 1, setup.stepsTotal)} of {setup.stepsTotal}
        </p>
      </div>
      {setup.fraction === null ? null : <Progress aria-label={setup.step ?? `Setup of ${setup.vm}`} className="h-1.5" value={Math.floor(setup.fraction * 100)} />}
      {setup.message && !setup.needsApproval ? <p className="break-words text-xs text-muted-foreground">{setup.message}</p> : null}
    </div>
  );
}

/** Something about the VM to know or act on, under its card's head. */
function Notice({ tone = "muted", children }: { tone?: "muted" | "error"; children: ReactNode }) {
  return (
    <div
      className={cn(
        "flex min-w-0 select-text flex-wrap items-center gap-x-3 gap-y-2 border-t px-4 py-2.5 text-sm",
        tone === "error" ? "bg-destructive/10 text-destructive" : "bg-muted/40 text-muted-foreground",
      )}
    >
      {children}
    </div>
  );
}
