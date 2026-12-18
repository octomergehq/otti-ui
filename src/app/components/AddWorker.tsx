/**
 * "Add a worker or remote": how the web app walks
 * someone through connecting a machine, wherever it does. The worker menus
 * open it as a dialog from their footer and empty state (worker-selector.tsx),
 * and so does Settings → Workers; the onboarding's Worker step shows the same
 * flow in a panel of its page (`AddWorkerPanel`), for a worker only. The
 * commands to run on the machine, one step at a time, and the machine once it
 * connects:
 *
 * 1. Install the CLIs: the pinned install `getUserWorkers` names.
 * 2. Sign in: the `auth` command paired with this flow; the sign-in it
 *    starts appears here, approved by picking the code the terminal shows
 *    (PairedSignIn.tsx: the same decision and the same access as `/auth`).
 * 3. Start: `start` for the name chosen here, unique to the account.
 *
 * Step 1 counts as done once a sign-in of the command arrives (running it
 * needs the installed CLI), step 2 once it is approved, which moves focus on
 * to step 3, and step 3 once the machine connects: a worker or remote with
 * that name that wasn't connected as the round began (or went away since), or
 * one with a name the account didn't have, such as a machine enrolled with a
 * token. The flow then says so, shows the machine as the worker menu will,
 * asks what it is for (its description, which agents read when they
 * choose a worker) and, where a menu that picks a worker opened it, offers to
 * use it there. A remote holds no workspace, so where the menu picks a
 * conversation's worker it gets Done.
 *
 * A machine nobody signs in on connects with a one-time enrollment token
 * instead: the dialog leads to Settings → Workers' Enrollment tokens
 * (in a new tab, or further down the page when Settings opened it), and the
 * panel makes one in place.
 *
 * Built from the generic connect-machine pieces, which "Connect a browser"
 * shares; everything about workers is here.
 */
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ArrowDown, KeyRound, Monitor, Server, TriangleAlert } from "lucide-react";
import type { CommandNames } from "@ricsam/r5d-api/command-names";
import { api, type client } from "@/api/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { TooltipProvider } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { useDevicePairing, pairingProgress } from "@/app/components/PairedSignIn";
import { useGrantableScopes } from "@/app/components/CredentialAccessChoices";
import {
  ChoiceCards,
  ConnectDialogBody,
  ConnectDialogContent,
  ConnectDialogFooter,
  ConnectDialogHeader,
  ConnectedCard,
  ConnectedPreview,
  ConnectPanel,
  ConnectStatus,
  useConnectFrame,
  type ConnectChoice,
} from "@/app/components/connect-machine/ConnectDialog";
import { CommandBlock, CommandStep, CommandSteps, DoneSteps, StepNote } from "@/app/components/connect-machine/CommandSteps";
import { ButtonChip, ChipRow, LinkChip, RequirementChips } from "@/app/components/connect-machine/Chips";
import { PairedCommand } from "@/app/components/connect-machine/PairedCommand";
import { WorkerDescriptionField } from "@/app/components/WorkerDescriptionField";
import { WorkerAgentPromptCard } from "@/app/components/WorkerAgentPromptCard";
import { remoteAccessLevelOf } from "@/app/components/machine-settings/remote-access";
import { hostInfoString, installCommandNames, shortVersion, signInCommand, systemName, workerCommandNames, workerStartCommand } from "@/app/settings/machines/client-info";
import { labelProblem, WorkerEnrollment } from "@/app/settings/machines/WorkerEnrollment";
import { formatBytes, runningAgentsOn, type SlotKind } from "@/app/chat/worker-capacity-text";
import { promptWorkers, workerSelectable } from "@/app/chat/worker-selection";
import { WorkerRow } from "@/app/chat/worker-row";
import { estimatedServerNow, formatAge, observedLiveness } from "../../../shared/external-freshness";
import { WORKER_REQUIREMENTS } from "../../../shared/client-requirements";

type Access = "full" | "remote";
export type UserWorker = Awaited<ReturnType<typeof client.getUserWorkers>>["payload"]["workers"][number];

const ACCESS_CHOICES: ReadonlyArray<ConnectChoice<Access>> = [
  { value: "full", icon: Monitor, title: "Worker", description: "Holds your workspace; agents run here with your secrets. For machines you trust." },
  { value: "remote", icon: Server, title: "Remote", description: "Runs agents' commands and file tools only: no workspace, none of your secrets." },
];
/** The same where the server grants Remote with secrets: the switch under them gives them. */
const ACCESS_CHOICES_WITH_SECRETS: ReadonlyArray<ConnectChoice<Access>> = ACCESS_CHOICES.map((choice) =>
  choice.value === "remote" ? { ...choice, description: "Runs agents' commands and file tools only: no workspace, and your secrets only if you give them below." } : choice,
);

/** The name suggested for the user's everyday Mac: the first name's possessive and "macbook", such as `sams-macbook`. */
function suggestedMachineName(name: string | null | undefined): string {
  const first = String(name ?? "").trim().split(/\s+/)[0]!.toLowerCase().replace(/[^a-z0-9]/g, "");
  return first ? `${first}s-macbook` : "my-macbook";
}

/** `base`, or `base-2`, `base-3`… when a machine of the account has it already. */
function freeLabel(base: string, taken: readonly string[]): string {
  const used = new Set(taken);
  if (!used.has(base)) return base;
  for (let n = 2; n < 100; n += 1) if (!used.has(`${base}-${n}`)) return `${base}-${n}`;
  return `${base}-${Date.now() % 1000}`;
}

/** "Worker · macOS · arm64 · 12 CPUs · 36Gi memory". */
function machineSummary(worker: UserWorker): string {
  // The kind as the menus' badge and the settings' header say it (remote-access.ts).
  const kind = worker.remote ? (remoteAccessLevelOf(worker.remote.access)?.kindLabel ?? "Remote") : "Worker";
  const cores = worker.load?.cpu?.cores;
  const memory = worker.load?.memory?.totalBytes;
  return [
    kind,
    systemName(hostInfoString(worker.hostInfo, "platform")),
    hostInfoString(worker.hostInfo, "arch"),
    cores ? `${cores} ${cores === 1 ? "CPU" : "CPUs"}` : null,
    memory ? `${formatBytes(memory)} memory` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** What the machine's sign-in may do, as the connected state sums it up. */
function accessText(worker: UserWorker): string {
  if (!worker.remote) return "Full access";
  return worker.remote.access === "restricted" ? "Remote access" : worker.remote.access === "secrets" ? "Remote with secrets" : "Full access (a trusted remote)";
}

/** The Remote choice's switch: off by default; on, the sign-in asks for Remote with secrets (`--secrets`). */
function SecretsSwitch({ checked, onCheckedChange }: { checked: boolean; onCheckedChange: (checked: boolean) => void }) {
  const id = useId();
  return (
    <div className={cn("flex min-w-0 items-start gap-3 rounded-lg border px-3.5 py-3", checked ? "border-amber-500/50 bg-amber-500/[0.06]" : "bg-card")}>
      <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} aria-describedby={`${id}-description`} className="mt-0.5" />
      <div className="min-w-0 space-y-1">
        <label htmlFor={id} className="flex items-center gap-1.5 text-[13.5px] font-semibold">
          <KeyRound aria-hidden className="size-3.5 text-muted-foreground" />
          Give it your secrets
        </label>
        <p id={`${id}-description`} className="text-[12.5px] leading-[1.45] text-muted-foreground">
          Agents&apos; commands there get your environment variables and secret files, your projects&apos; variables and git access. Never your account:{" "}
          <code className="font-mono text-[12px]">otti</code> doesn&apos;t work there.
        </p>
        {checked ? (
          <p className="flex items-start gap-1.5 text-[12.5px] leading-[1.45] text-amber-800 dark:text-amber-300">
            <TriangleAlert aria-hidden className="mt-0.5 size-3.5 shrink-0" />
            They are written to that machine. Turn this on only for a machine you trust with them.
          </p>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Where "Use an enrollment token" leads: Settings → Workers' Enrollment
 * tokens in a new tab (`settings`), further down the page that opened the
 * dialog, which has them (`page`: Settings → Workers), or the tokens made in
 * place (`inline`: the onboarding's panel).
 */
type EnrollmentWay = { kind: "settings" } | { kind: "page"; show: () => void } | { kind: "inline" };

/** "Headless server? Use an enrollment token", the way the flow's host offers it; `workerOnly` where the flow connects a worker only. */
function HeadlessServer({
  way,
  workerOnly,
  installCommand,
  names,
  existingWorkers,
}: {
  way: EnrollmentWay;
  workerOnly: boolean;
  installCommand: string | null;
  names: CommandNames;
  existingWorkers: ReadonlyArray<{ label: string; remote: boolean }>;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  // The tokens mount when first shown (they read the account's open tokens), and stay while the flow is open.
  const [shown, setShown] = useState(false);
  if (way.kind === "settings")
    return (
      <ChipRow lead="Headless server?">
        <LinkChip href={`${APP_ROUTE_PATHS.settingsWorkers}#enrollment`} icon={KeyRound} external>
          Use an enrollment token
        </LinkChip>
      </ChipRow>
    );
  if (way.kind === "page")
    return (
      <ChipRow lead="Headless server?">
        <ButtonChip icon={KeyRound} trailing={ArrowDown} onClick={way.show}>
          Use an enrollment token
        </ButtonChip>
      </ChipRow>
    );
  return (
    <div className="min-w-0 space-y-3">
      <ChipRow lead="Headless server?">
        <ButtonChip
          icon={KeyRound}
          expanded={open}
          controls={id}
          onClick={() => {
            setOpen(!open);
            setShown(true);
          }}
        >
          Use an enrollment token
        </ButtonChip>
      </ChipRow>
      <div id={id} hidden={!open} className="min-w-0 space-y-3 rounded-lg border bg-muted/30 p-3 sm:p-4">
        {shown ? (
          <>
            <p className="text-xs leading-normal text-muted-foreground">
              For a server or container you start by script: a token for its label connects it with no sign-in there. It works once, within an hour, and is
              shown only once. A worker enrolled with it shows here once it connects.
            </p>
            <WorkerEnrollment compact workerOnly={workerOnly} installCommand={installCommand} names={names} existingWorkers={existingWorkers} />
          </>
        ) : null}
      </div>
    </div>
  );
}

/** What the flow's host decides about the machine it connects. */
export type AddWorkerOptions = {
  /** Picks the connected machine where the flow was opened ("Use in this chat", `useLabel`); without it, the flow ends with Done. */
  onUse?: (label: string) => void;
  useLabel?: string;
  /** Whether `onUse` takes a remote, as the Shell page's menu does. */
  remotesSelectable?: boolean;
  /** What the connected machine's preview shows, as the menu that opened the flow does. */
  slots?: SlotKind;
  /** More about the connected machine, in its card: the onboarding shows what the product found there. */
  connectedDetails?: (worker: UserWorker, now: number) => ReactNode;
};

/** Worker or Remote, where the flow offers both; its access stays from round to round. */
type AccessChoice = { access: Access; onChange: (access: Access) => void };

/**
 * One round of the flow, from the commands to the connected machine; "Add
 * another" starts the next round. Without `choice`, the round connects a
 * worker, and its frame (a dialog or a panel, ConnectDialog.tsx) decides
 * whether it has a header and a Close.
 */
function AddWorkerFlow({
  choice,
  enrollment,
  onAddAnother,
  options,
}: {
  choice: AccessChoice | null;
  enrollment: EnrollmentWay;
  onAddAnother: () => void;
  options: AddWorkerOptions;
}) {
  const { onUse, useLabel = "Use in this chat", remotesSelectable = false, slots = "commands", connectedDetails } = options;
  const frame = useConnectFrame();
  const nameId = useId();
  const startTitle = useRef<HTMLSpanElement>(null);
  const workersQuery = api.getUserWorkers.useQuery({ queryKey: ["getUserWorkers"], queryData: {}, refetchInterval: 3000 });
  const payload = workersQuery.data?.status === 200 ? workersQuery.data.payload : null;
  const userQuery = api.getCurrentUser.useQuery({ queryKey: ["getCurrentUser"], queryData: {} });
  const agentCapacityQuery = api.getAgentCapacity.useQuery({ queryKey: ["getAgentCapacity"], queryData: {}, refetchOnWindowFocus: false, retry: false });
  const agentCapacity = agentCapacityQuery.data?.status === 200 ? agentCapacityQuery.data.payload : null;
  const now = estimatedServerNow(payload?.serverTime, workersQuery.dataUpdatedAt, Date.now());
  // The commands this environment's install gives the machine.
  const names = installCommandNames(payload);
  const access: Access = choice?.access ?? "full";
  const remote = access === "remote";
  // Remote's "Give it your secrets", where this server grants Remote with secrets: off each round until turned on.
  const secretsOffered = useGrantableScopes().includes("remote:secrets");
  const [secretsChosen, setSecretsChosen] = useState(false);
  const secrets = remote && secretsOffered && secretsChosen;

  // The machines connected as the round began, and those seen offline since:
  // a machine connected all along is not the one being added (its
  // `connectedAt` is its last heartbeat, so it can't tell), unless it goes
  // away and comes back.
  const [before, setBefore] = useState<ReadonlySet<string> | null>(null);
  const [seenOffline, setSeenOffline] = useState<ReadonlySet<string>>(() => new Set());
  useEffect(() => {
    if (!payload) return;
    if (!before) {
      setBefore(new Set(payload.workers.filter((worker) => observedLiveness(worker, now) !== "disconnected").map((worker) => worker.label)));
      return;
    }
    const offline = payload.workers.filter((worker) => before.has(worker.label) && !seenOffline.has(worker.label) && observedLiveness(worker, now) === "disconnected");
    if (offline.length) setSeenOffline((current) => new Set([...current, ...offline.map((worker) => worker.label)]));
  }, [payload, before, seenOffline, now]);

  // A free name once the workers and your name are known, again for the other
  // kind until you type one: your machine for a worker ("sams-macbook"), gpu-box for a remote.
  const [label, setLabel] = useState("");
  const [edited, setEdited] = useState(false);
  const [defaultFor, setDefaultFor] = useState<Access | null>(null);
  const userName = userQuery.data?.status === 200 ? userQuery.data.payload.name : null;
  const userSettled = !userQuery.isPending;
  useEffect(() => {
    if (edited || !payload || !userSettled || defaultFor === access) return;
    setLabel(freeLabel(access === "remote" ? "gpu-box" : suggestedMachineName(userName), payload.workers.map((worker) => worker.label)));
    setDefaultFor(access);
  }, [edited, payload, userSettled, userName, access, defaultFor]);
  const [showProblem, setShowProblem] = useState(false);

  const trimmed = label.trim();
  const taken = payload?.workers.find((worker) => worker.label === trimmed);
  // A sign-in without Full access never takes over the name of a worker with a workspace.
  const blocked = !!taken && remote && !taken.remote;
  const problem =
    (trimmed ? labelProblem(trimmed) : "Choose a name for the machine.") ??
    (blocked ? `${trimmed} is a worker with a workspace: a remote can't take its name over. Choose another name.` : null);

  // The machine, once it connects: one with the name that wasn't connected as
  // the round began, else one with a name the account didn't have. A round
  // for a worker only follows workers with a workspace.
  const [connectedLabel, setConnectedLabel] = useState<string | null>(null);
  const [connectedSeenAt, setConnectedSeenAt] = useState<number | null>(null);
  const live = (worker: UserWorker) => observedLiveness(worker, now) !== "disconnected";
  const newlyLive = (worker: UserWorker) => !!before && live(worker) && (!before.has(worker.label) || seenOffline.has(worker.label));
  const candidates = (payload?.workers ?? []).filter((worker) => !!choice || !worker.remote);
  const arrived =
    !connectedLabel && before && payload
      ? (candidates.find((worker) => !problem && worker.label === trimmed && newlyLive(worker)) ??
        candidates.find((worker) => !before.has(worker.label) && live(worker)))
      : undefined;
  useEffect(() => {
    if (!arrived) return;
    setConnectedLabel(arrived.label);
    setConnectedSeenAt(Date.now());
  }, [arrived]);
  const connected = connectedLabel ? (payload?.workers.find((worker) => worker.label === connectedLabel) ?? null) : null;

  // Both kinds' sign-ins, so switching keeps each command; only the one shown is paired and followed.
  const fullPairing = useDevicePairing({ client: "r5d-worker" }, { enabled: !connectedLabel && !remote });
  const remotePairing = useDevicePairing({ client: "r5d-worker", remote: true, secrets }, { enabled: !connectedLabel && remote });
  const pairing = remote ? remotePairing : fullPairing;
  const progress = pairingProgress(pairing);
  const installed = progress.arrived || !!progress.approved;
  const signedIn = !!progress.approved;

  // A sign-in approved here: what to do next is to start the machine.
  const wasSignedIn = useRef(signedIn);
  useEffect(() => {
    if (signedIn && !wasSignedIn.current) window.requestAnimationFrame(() => startTitle.current?.focus());
    wasSignedIn.current = signedIn;
  }, [signedIn]);

  if (connectedLabel && connected) {
    const shown = promptWorkers(payload ?? undefined, workersQuery.dataUpdatedAt, Date.now(), { remotes: true }).find((worker) => worker.label === connectedLabel);
    const commands = workerCommandNames(connected);
    const version = connected.identity?.packageVersion ?? connected.runningWorkerVersion;
    const hostname = hostInfoString(connected.hostInfo, "hostname");
    // A remote holds no workspace: where the menu picks a conversation's worker, it only gets Done.
    const use = onUse && shown && workerSelectable(shown) && (!connected.remote || remotesSelectable) ? () => onUse(connected.label) : null;
    const since = connectedSeenAt ? formatAge(Math.max(0, Date.now() - connectedSeenAt)) : null;
    return (
      <>
        <ConnectDialogBody>
          {frame === "dialog" ? (
            <ConnectDialogHeader
              icon={connected.remote ? Server : Monitor}
              title={choice ? "Add a worker or remote" : "Add a worker"}
              description={connected.remote ? "Done: the machine is connected as a remote, ready for agents' commands." : "Done: the machine is connected and ready for agents."}
            />
          ) : null}
          <DoneSteps
            label="Steps done"
            items={[
              { key: "installed", title: "Installed", detail: `${commands.cli} and ${commands.worker}${version ? ` ${shortVersion(version)}` : ""}` },
              { key: "signed-in", title: "Signed in", detail: [hostname ? `on ${hostname}` : null, accessText(connected)].filter(Boolean).join(" · ") },
              { key: "started", title: "Started", detail: `as ${connected.label}` },
            ]}
          />
          <ConnectedCard title={<>{connected.label} is connected</>} subtitle={machineSummary(connected)}>
            {shown ? (
              <ConnectedPreview>
                <WorkerRow worker={shown} slots={slots} agents={shown.remote ? null : runningAgentsOn(agentCapacity, shown.label)} />
              </ConnectedPreview>
            ) : null}
            {connectedDetails ? connectedDetails(connected, now) : null}
            <WorkerDescriptionField key={connected.label} label={connected.label} description={connected.description ?? null} />
          </ConnectedCard>
        </ConnectDialogBody>
        <ConnectDialogFooter status={<ConnectStatus tone="connected">Connected {since ?? "just now"}</ConnectStatus>}>
          <Button type="button" variant="outline" onClick={onAddAnother}>
            Add another
          </Button>
          {use ? (
            <Button type="button" onClick={use}>
              {useLabel}
            </Button>
          ) : frame === "dialog" ? (
            <DialogClose asChild>
              <Button type="button">Done</Button>
            </DialogClose>
          ) : null}
        </ConnectDialogFooter>
      </>
    );
  }

  const step = !installed ? 1 : !signedIn ? 2 : 3;
  const state = (number: number) => (number < step ? "done" : number === step ? "active" : "upcoming") as "done" | "active" | "upcoming";
  const nameNote =
    showProblem && problem
      ? problem
      : blocked
        ? problem
        : taken
          ? `${trimmed} is one of your ${taken.remote ? "remotes" : "workers"} already: the machine you start takes the name over once that one is offline.`
          : "Unique to your account";
  const nameNoteIsError = (showProblem && !!problem) || blocked;
  const signInTitle = remote ? (secrets ? "Sign in as a remote with your secrets" : "Sign in as a remote") : "Sign in";
  return (
    <>
      <ConnectDialogBody>
        {frame === "dialog" ? (
          <ConnectDialogHeader
            icon={remote ? Server : Monitor}
            title={choice ? "Add a worker or remote" : "Add a worker"}
            description="Run these commands in a terminal on the machine you want to connect, or let an agent set one up. This dialog follows along."
          />
        ) : null}
        <WorkerAgentPromptCard />
        {choice ? <ChoiceCards label="Connect the machine as" value={access} onChange={choice.onChange} choices={secretsOffered ? ACCESS_CHOICES_WITH_SECRETS : ACCESS_CHOICES} /> : null}
        {remote && secretsOffered ? <SecretsSwitch checked={secretsChosen} onCheckedChange={setSecretsChosen} /> : null}
        <RequirementChips items={WORKER_REQUIREMENTS} />
        <CommandSteps label="Commands to run on the machine">
          <CommandStep number={1} state={state(1)} title="Install the CLIs">
            <CommandBlock command={payload?.installCommand ?? null} label="install command" placeholder="Loading this environment's CLI version…" loading={!payload} />
          </CommandStep>
          <CommandStep
            number={2}
            state={state(2)}
            title={
              progress.approved ? (
                <>
                  {signInTitle}
                  <span className="font-normal"> · approved for {progress.approved.deviceName}</span>
                </>
              ) : (
                signInTitle
              )
            }
          >
            <PairedCommand
              command={signInCommand("worker", names, remote, secrets)}
              pairing={pairing}
              label={remote ? "remote sign-in command" : "sign-in command"}
              where={frame === "panel" ? "page" : "dialog"}
            />
          </CommandStep>
          <CommandStep
            number={3}
            state={state(3)}
            title={
              <span ref={startTitle} tabIndex={-1} className="outline-none">
                {remote ? "Start the remote" : "Start the worker"}
              </span>
            }
          >
            <div className="mt-1.5 flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
              <label htmlFor={nameId} className="text-xs font-medium text-muted-foreground">
                Name
              </label>
              <Input
                id={nameId}
                value={label}
                autoComplete="off"
                spellCheck={false}
                autoCapitalize="off"
                maxLength={63}
                aria-invalid={nameNoteIsError ? true : undefined}
                aria-describedby={`${nameId}-note`}
                className="h-11 w-[210px] max-w-full bg-background font-mono text-[13px] md:h-8"
                onChange={(event) => {
                  setEdited(true);
                  setLabel(event.target.value);
                }}
                onBlur={() => trimmed && setShowProblem(true)}
              />
              <span id={`${nameId}-note`} className={cn("min-w-0 text-xs", nameNoteIsError ? "text-destructive" : "text-muted-foreground")}>
                {nameNote}
              </span>
            </div>
            <CommandBlock
              command={problem ? null : workerStartCommand(names.worker, trimmed, remote)}
              label={remote ? "remote start command" : "start command"}
              placeholder="Choose a valid name for the start command."
            />
            <StepNote>Keep it running while agents work; it updates itself. Next time, this command is all you need.</StepNote>
          </CommandStep>
        </CommandSteps>
        <HeadlessServer
          way={enrollment}
          workerOnly={!choice}
          installCommand={payload?.installCommand ?? null}
          names={names}
          existingWorkers={(payload?.workers ?? []).map((worker) => ({ label: worker.label, remote: !!worker.remote }))}
        />
      </ConnectDialogBody>
      <ConnectDialogFooter
        status={
          <ConnectStatus tone="waiting">
            {pairing.pending ? (
              "Waiting for you to approve the sign-in"
            ) : problem ? (
              "Waiting for the machine to connect…"
            ) : (
              <>
                Waiting for <b>{trimmed}</b> to connect…
              </>
            )}
          </ConnectStatus>
        }
      >
        {frame === "dialog" ? (
          <DialogClose asChild>
            <Button type="button" variant="outline">
              Close
            </Button>
          </DialogClose>
        ) : null}
      </ConnectDialogFooter>
    </>
  );
}

/**
 * The flow in a dialog: the worker menus' "Add worker or remote" and
 * Settings → Workers'. `onUse` picks the connected machine where the menu was
 * opened ("Use in this chat", or `useLabel`), and `remotesSelectable` says
 * whether that menu takes remotes (the Shell page's); Settings passes
 * neither, and the dialog ends with Done. `slots`: what the connected
 * machine's preview shows, as that menu does. `onEnrollment`: the page that
 * opened the dialog has the enrollment tokens (Settings → Workers), so "Use
 * an enrollment token" closes the dialog and calls it, instead of opening
 * Settings in a new tab.
 */
export function AddWorkerDialog({
  open,
  onOpenChange,
  onEnrollment,
  ...options
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEnrollment?: () => void;
} & Omit<AddWorkerOptions, "connectedDetails">) {
  const [access, setAccess] = useState<Access>("full");
  const [round, setRound] = useState(0);
  // What to do once the dialog has closed, instead of focusing what opened it: show the page's enrollment tokens.
  const afterClose = useRef<(() => void) | null>(null);
  const enrollment: EnrollmentWay = onEnrollment
    ? {
        kind: "page",
        show: () => {
          afterClose.current = onEnrollment;
          onOpenChange(false);
        },
      }
    : { kind: "settings" };
  const { onUse } = options;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <ConnectDialogContent
        onCloseAutoFocus={(event) => {
          const next = afterClose.current;
          if (!next) return;
          afterClose.current = null;
          event.preventDefault();
          window.requestAnimationFrame(next);
        }}
      >
        <TooltipProvider delayDuration={150}>
          <AddWorkerFlow
            key={round}
            choice={{ access, onChange: setAccess }}
            enrollment={enrollment}
            onAddAnother={() => setRound((current) => current + 1)}
            options={{
              ...options,
              onUse: onUse
                ? (label) => {
                    onUse(label);
                    onOpenChange(false);
                  }
                : undefined,
            }}
          />
        </TooltipProvider>
      </ConnectDialogContent>
    </Dialog>
  );
}

const INLINE_ENROLLMENT: EnrollmentWay = { kind: "inline" };

/**
 * The flow in a page: the onboarding's Worker step. It connects a worker
 * with a workspace (no Remote), makes enrollment tokens in place, and shows
 * `connectedDetails` in the machine's card once it connects; "Add another"
 * starts the next round.
 */
export function AddWorkerPanel({
  label = "Add a worker",
  className,
  connectedDetails,
}: {
  label?: string;
  className?: string;
  connectedDetails?: AddWorkerOptions["connectedDetails"];
}) {
  const [round, setRound] = useState(0);
  return (
    <ConnectPanel label={label} className={className}>
      <TooltipProvider delayDuration={150}>
        <AddWorkerFlow
          key={round}
          choice={null}
          enrollment={INLINE_ENROLLMENT}
          onAddAnother={() => setRound((current) => current + 1)}
          options={{ connectedDetails }}
        />
      </TooltipProvider>
    </ConnectPanel>
  );
}
