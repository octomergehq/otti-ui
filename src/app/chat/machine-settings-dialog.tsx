/**
 * A worker's or remote's settings, from the cog on its row in every worker
 * menu and in Settings → Workers: while it is disconnected, the command that
 * connects it again (worker-reconnect.tsx); what it is for, its command
 * slots, its access, and its danger zone: Disconnect while it is connected,
 * and Remove, connected or not. Its label stays as it is. Edits save as you
 * make them; anything that disconnects or removes something asks first.
 *
 * Access: the sign-in the machine uses and what else uses it. Lowering it
 * happens here, with what it changes shown first (a remote's levels come
 * from remote-access.ts); raising it takes a sign-in on the machine, whose
 * paired command is approved here. Disconnect signs the machine out, or only
 * takes away what this machine needs when its sign-in serves more; it can
 * come back with a new sign-in. Remove (worker-remove-dialog.tsx) takes it
 * off your account for good and cleans up: a connected worker stops and can
 * delete its files there, and its sign-in changes as Disconnect's does (one
 * that is offline may keep it). It replaced Forget, which this dialog no
 * longer offers. While a removal goes on, the danger zone shows how far it
 * got instead, and one that paused (the worker has changes it couldn't
 * publish) says so, each with a button that opens the removal's dialog. That
 * dialog sits beside this one, so that it stays open with what the removal
 * did once this one closes.
 *
 * The worker-only sections (reconnecting, description, command slots) are
 * here; the parts about the sign-in are the generic machine-settings ones
 * (components/machine-settings/), which the browser menu's settings share.
 */
import { useEffect, useState, type ReactNode } from "react";
import { Info, Loader2, Monitor, Server } from "lucide-react";
import { api, client } from "@/api/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ConnectDialogBody, ConnectDialogContent, ConnectDialogFooter } from "@/app/components/connect-machine/ConnectDialog";
import { WorkerDescriptionField } from "@/app/components/WorkerDescriptionField";
import { WorkerCommandSlotsField } from "@/app/components/WorkerCommandSlotsField";
import { DangerAction, DangerZoneActions, MachineSection, MachineSettingsHeader, type MachineTone } from "@/app/components/machine-settings/MachineSettingsFrame";
import { LowerAccessPanel, MachineAccessCard, RaiseAccess } from "@/app/components/machine-settings/MachineAccess";
import { MachineSignOutDialog } from "@/app/components/machine-settings/MachineSignOutDialog";
import { canKeepSignIn } from "@/app/components/machine-settings/SignInChoices";
import { useMachineSignIn } from "@/app/components/machine-settings/machine-sign-in";
import type { MachineUse } from "@ricsam/r5d-api/credential-uses";
import { levelsAbove, remoteAccessLevel, remoteAccessLevelOf } from "@/app/components/machine-settings/remote-access";
import { useGrantableScopes } from "@/app/components/CredentialAccessChoices";
import { hostInfoString, installCommandNames, shortVersion, signInCommand, systemText } from "@/app/settings/machines/client-info";
import { formatBytes } from "./worker-capacity-text";
import { notTakingWorkStatusText, promptWorkers } from "./worker-selection";
import { workerRowState, type WorkerRowState } from "./worker-row";
import { removalOngoing, removalPaused, WorkerRemoveDialog } from "./worker-remove-dialog";
import { WorkerReconnect } from "./worker-reconnect";

type UserWorker = Awaited<ReturnType<typeof client.getUserWorkers>>["payload"]["workers"][number];

const TONE: Record<WorkerRowState, MachineTone> = { ready: "ok", stale: "warn", stalled: "error", update: "error", starting: "muted", offline: "muted" };

/** "gpu-box.lan · Linux x64 · 16 CPUs · 64Gi memory · v0.0.196", as far as the machine reported it. */
function hostLine(worker: UserWorker): string {
  const cores = worker.load?.cpu?.cores;
  const memory = worker.load?.memory?.totalBytes;
  const version = worker.identity?.packageVersion ?? worker.runningWorkerVersion;
  return (
    [
      hostInfoString(worker.hostInfo, "hostname"),
      systemText(worker.hostInfo),
      cores ? `${cores} ${cores === 1 ? "CPU" : "CPUs"}` : null,
      memory ? `${formatBytes(memory)} memory` : null,
      version ? shortVersion(version) : null,
    ]
      .filter(Boolean)
      .join(" · ") || "Host details unavailable"
  );
}

function MachineSettingsBody({ label, from, onClose, onRemove }: { label: string; from: "menu" | "settings"; onClose: () => void; onRemove: () => void }) {
  const workersQuery = api.getUserWorkers.useQuery({ queryKey: ["getUserWorkers"], queryData: {}, refetchInterval: 3000 });
  const payload = workersQuery.data?.status === 200 ? workersQuery.data.payload : null;
  const worker = payload?.workers.find((candidate) => candidate.label === label) ?? null;
  const shown = promptWorkers(payload ?? undefined, workersQuery.dataUpdatedAt, Date.now(), { remotes: true }).find((candidate) => candidate.label === label) ?? null;
  const use: MachineUse = { kind: worker?.remote ? "remote" : "worker", label };
  // Read again every few seconds: a sign-in on the machine may raise its access while this is open.
  const signIn = useMachineSignIn(worker ? use : null, { refetchInterval: 5000 });
  const [lowering, setLowering] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  // The commands this environment's install gives the machine.
  const names = installCommandNames(payload);
  // The levels this server grants: a raise to one it doesn't (Remote with secrets before its migration) isn't offered.
  const offered = useGrantableScopes();

  if (!worker || !shown) {
    return (
      <>
        <ConnectDialogBody>
          <DialogTitle className="pr-7 text-[17px] font-semibold [overflow-wrap:anywhere]">{label}</DialogTitle>
          <DialogDescription className="flex items-center gap-2 text-[13px] [overflow-wrap:anywhere]">
            {payload ? (
              `${label} isn't one of your workers or remotes any more.`
            ) : workersQuery.error ? (
              "Could not load your workers."
            ) : (
              <>
                <Loader2 aria-hidden className="size-3.5 animate-spin" />
                Loading its settings…
              </>
            )}
          </DialogDescription>
        </ConnectDialogBody>
        <ConnectDialogFooter status={null}>
          <DialogClose asChild>
            <Button type="button">Done</Button>
          </DialogClose>
        </ConnectDialogFooter>
      </>
    );
  }

  const state = workerRowState(shown);
  const remote = !!worker.remote;
  const level = remote ? remoteAccessLevelOf(worker.remote?.access) : null;
  const LevelIcon = level?.badge ? level.icon : null;
  const subtitle =
    state === "offline" || state === "starting"
      ? [state === "starting" ? "Starting" : "Disconnected", shown.lastSeen].filter(Boolean).join(" · ")
      : state === "stale"
        ? ["Not responding", shown.lastSeen].filter(Boolean).join(" · ")
        : state === "stalled" && shown.notTakingWork
          ? notTakingWorkStatusText(shown.notTakingWork)
        : state === "update"
          ? `Update required · ${hostLine(worker)}`
          : hostLine(worker);
  // A remote's sign-in reaches a higher level by a sign-in on the machine: a device sign-in only, never an
  // API key or an enrollment, which never gain access.
  const current = signIn.signIn && remote ? remoteAccessLevel(signIn.signIn.scopes) : null;
  const raisable = signIn.signIn?.type === "device" && !signIn.signIn.workerLabel && current ? levelsAbove(current, offered) : [];
  const raise: ReactNode = raisable.length
    ? raisable.map((above) => (
        <RaiseAccess
          key={above.access}
          title={above.raiseLabel!}
          command={signInCommand("worker", names, above.signIn.remote, above.signIn.secrets)}
          pairingKind={{ client: "r5d-worker", ...above.signIn }}
        >
          Run this on {label} as the user it runs as (with its <code className="font-mono text-[11.5px]">--config</code>, if it started with one), then approve
          the sign-in “{signIn.signIn!.name}” here. It takes effect at once: {above.description}
        </RaiseAccess>
      ))
    : null;
  const live = shown.live;
  // Its removal: one that goes on, or one that ended in the last 10 minutes without removing it.
  const removal = worker.removal ?? null;
  const removing = removalOngoing(removal);
  const paused = removalPaused(removal);
  const failed = removal?.status === "failed" && !paused ? removal : null;
  return (
    <>
      <ConnectDialogBody className="gap-0">
        <MachineSettingsHeader
          icon={remote ? Server : Monitor}
          tone={TONE[state]}
          title={label}
          badge={
            remote ? (
              <>
                {LevelIcon ? <LevelIcon aria-hidden /> : null}
                {level?.kindLabel ?? "Remote"}
              </>
            ) : (
              "Worker"
            )
          }
          subtitle={subtitle}
        />
        {/* While it is disconnected, how to connect it again; not while it is being removed. */}
        {removing ? null : <WorkerReconnect worker={worker} state={state} use={use} signIn={signIn} />}
        <MachineSection className="mt-4">
          <WorkerDescriptionField label={label} description={worker.description ?? null} />
        </MachineSection>
        {worker.capacity ? (
          <MachineSection className="mt-4">
            <WorkerCommandSlotsField label={label} capacity={worker.capacity} connected={live} />
          </MachineSection>
        ) : null}
        <MachineSection label="Access" className="mt-4">
          {lowering && signIn.signIn ? (
            <LowerAccessPanel
              use={use}
              signIn={signIn.signIn}
              onCancel={() => setLowering(false)}
              onDone={() => {
                setLowering(false);
                void signIn.refetch();
              }}
            />
          ) : (
            <MachineAccessCard use={use} signIn={signIn.signIn} loading={signIn.loading} error={signIn.error} onLower={() => setLowering(true)} raise={raise} />
          )}
        </MachineSection>
        <div className="mt-5">
          <DangerZoneActions>
            {live && !removing ? (
              <DangerAction title={`Disconnect ${label}`} actionLabel="Disconnect…" disabled={signIn.loading} onAction={() => setDisconnecting(true)}>
                Signs it out: it disconnects at once, and can't reconnect until someone signs in on it again.
                {remote ? null : " Its chats wait for it or move to another worker."}
              </DangerAction>
            ) : null}
            {removing ? (
              <DangerAction title={`Removing ${label}`} actionLabel="Show progress" neutral onAction={onRemove}>
                <span role="status" className="flex min-w-0 items-start gap-1.5">
                  <Loader2 aria-hidden className="mt-0.5 size-3 shrink-0 animate-spin" />
                  <span className="min-w-0 [overflow-wrap:anywhere]">{removal.message}</span>
                </span>
              </DangerAction>
            ) : paused ? (
              <DangerAction title="Removal paused" actionLabel="Review" neutral onAction={onRemove}>
                {label} has changes it couldn&apos;t publish, so nothing changed. Review them to remove it anyway, or keep it as it is.
              </DangerAction>
            ) : (
              <DangerAction title={`Remove ${label}`} actionLabel="Remove…" onAction={onRemove}>
                {live
                  ? worker.filesDeletable
                    ? "Stops it for good, takes it off your lists and signs it out; it can delete its files there too."
                    : "Stops it for good, takes it off your lists and signs it out; its files stay on the machine."
                  : `Takes it off your lists and signs it out${canKeepSignIn(signIn.signIn, use) ? ", unless you keep its sign-in" : ""}; its files stay on the machine.`}{" "}
                Chats keep the history of what ran there.
                {failed ? (
                  <span role="status" className="mt-1 block text-destructive [overflow-wrap:anywhere]">
                    Its last removal failed: {failed.error?.message ?? failed.message}
                  </span>
                ) : null}
              </DangerAction>
            )}
          </DangerZoneActions>
        </div>
      </ConnectDialogBody>
      <ConnectDialogFooter
        status={
          from === "menu" ? (
            <p className="flex min-w-0 items-center gap-2 text-[13px] text-muted-foreground">
              <Info aria-hidden className="size-4 shrink-0" />
              The same settings are in Settings → Workers.
            </p>
          ) : null
        }
      >
        <DialogClose asChild>
          <Button type="button">Done</Button>
        </DialogClose>
      </ConnectDialogFooter>
      <MachineSignOutDialog
        use={use}
        action={disconnecting ? "disconnect" : null}
        signIn={signIn.signIn}
        onOpenChange={(open) => {
          if (!open) setDisconnecting(false);
        }}
        againHint={
          <>
            To use {label} again, sign in on it again: <b>Add worker or remote</b> in the worker menu shows how.
          </>
        }
        onDone={onClose}
      />
    </>
  );
}

/**
 * The dialog, open while `label` names a worker or remote. `from`: where it
 * opened, a worker menu (whose footer then says Settings → Workers has the
 * same settings) or Settings → Workers.
 */
export function MachineSettingsDialog({ label, onOpenChange, from = "menu" }: { label: string | null; onOpenChange: (open: boolean) => void; from?: "menu" | "settings" }) {
  // The last machine shown stays while the dialog closes.
  const [shown, setShown] = useState(label);
  useEffect(() => {
    if (label) setShown(label);
  }, [label]);
  // The machine whose removal's dialog is open: beside this dialog, so that it outlives it.
  const [removing, setRemoving] = useState<string | null>(null);
  return (
    <>
      <Dialog open={label !== null} onOpenChange={onOpenChange}>
        <ConnectDialogContent
          className="sm:max-w-[560px]"
          // Focus the dialog, not its first field: typing right away mustn't replace the machine's description.
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            (event.currentTarget as HTMLElement | null)?.focus();
          }}
        >
          {shown ? <MachineSettingsBody key={shown} label={shown} from={from} onClose={() => onOpenChange(false)} onRemove={() => setRemoving(shown)} /> : null}
        </ConnectDialogContent>
      </Dialog>
      <WorkerRemoveDialog
        label={removing}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        // A removed machine has no settings left: these close, and the removal's dialog says what it did.
        onRemoved={(removed) => {
          if (removed === label) onOpenChange(false);
        }}
      />
    </>
  );
}
