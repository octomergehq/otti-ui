/**
 * Shut down or remove… a worker or remote, from the danger zone of its
 * settings (machine-settings-dialog.tsx) and from its row's menu in Settings →
 * Workers. One form asks what happens:
 *
 * - **To the machine**, while it is connected: shut it down (it publishes what
 *   it can and stops, and stays on the lists, disconnected, until it starts
 *   again on its machine) or remove it (it stops too, and leaves every list).
 *   One that is offline can only be removed: it leaves the lists.
 * - **To its files**, when removing a connected worker whose release takes the
 *   removal (`filesDeletable`): **Also delete its files** (checked), its data
 *   directory on its machine. Otherwise they stay, and may include the secrets
 *   its commands got: for one that is offline the form says what they are,
 *   where, and the command that deletes them there. A remote holds no
 *   workspace, so its form names what its data directory has, its logs and
 *   artifacts (`keptBy`), and says nothing of them for a shutdown.
 * - **To its sign-in** (SignInChoices.tsx): keep it (chosen first for a
 *   shutdown, and when anything else uses it), take away only this machine's
 *   access, or sign the whole machine out. A connected machine whose release
 *   can't be asked to stop can't keep it: only a changed sign-in stops it.
 *
 * Nothing blocks the machine afterwards: a service that starts it again
 * (launchd, a container's restart policy) brings it back if its sign-in still
 * allows it, which the form says. The server does the rest
 * (`startUserWorkerShutdown`, `startUserWorkerRemoval`): the dialog then
 * follows the operation (`getUserWorkerRemoval`, every second while it goes
 * on) through its steps, and may be closed meanwhile. A removal that pauses
 * because the worker has changes it couldn't publish lists them, and Remove
 * anyway starts it again with `force`. The end says what became of its files
 * and its sign-in. One that ends while the dialog is closed says so in a
 * toast.
 *
 * Opening it for a machine whose removal or shutdown goes on shows its
 * progress, and for one whose removal paused (in the last 10 minutes) what it
 * couldn't publish; otherwise the form.
 */
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Check, Circle, CircleAlert, CircleCheck, CirclePause, HardDrive, Info, KeyRound, ListX, Loader2, Lock, Power, RotateCcw, SquareTerminal, Trash2 } from "lucide-react";
import { describeCredentialScopes, isCredentialScope } from "@ricsam/r5d-api/credential-scopes";
import { LOSS_TEXT, type MachineUse } from "@ricsam/r5d-api/credential-uses";
import type { WorkerRemoval } from "../../../contract";
import { queryClient, type client } from "@/api/client";
import { useAccount } from "@/app/account-scope";
import { apiErrorMessage } from "@/api/api-error";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { refreshMachineLists, useMachineSignIn } from "@/app/components/machine-settings/machine-sign-in";
import { FormSectionTitle, MachineActionChoice, type MachineAction } from "@/app/components/machine-settings/ChoiceCards";
import { Consequence, SignInChoices, signInIntro, useSignInChoice } from "@/app/components/machine-settings/SignInChoices";
import { hostInfoString } from "@/app/settings/machines/client-info";
import { CopyCommand, TOUCH_BUTTON } from "@/app/settings/settings-ui";
import { RemediationChatLink, useWorkspaceRemediations } from "@/app/workspace-remediation";
import { remediationNeedsYouText } from "../../../shared/workspace-remediation";
import { runningAgentsOn } from "./worker-capacity-text";
import { promptWorkers } from "./worker-selection";

type UserWorker = Awaited<ReturnType<typeof client.getUserWorkers>>["payload"]["workers"][number];
type RemovalInput = { action: MachineAction; signIn: WorkerRemoval["signIn"]; deleteFiles: boolean; force?: boolean };

/** Whether a removal or shutdown still goes on. */
export const removalOngoing = (removal: WorkerRemoval | null | undefined): removal is WorkerRemoval & { status: "pending" | "running" } =>
  removal?.status === "pending" || removal?.status === "running";

/** Whether a removal ended without removing the machine because it has changes it couldn't publish: Remove anyway may follow. */
export const removalPaused = (removal: WorkerRemoval | null | undefined): removal is WorkerRemoval & { status: "failed"; phase: "paused" } =>
  removal?.status === "failed" && removal.phase === "paused";

/** Whether it is (or was) a shutdown, which leaves the machine listed. */
export const isShutdown = (removal: Pick<WorkerRemoval, "action"> | null | undefined) => removal?.action === "shutdown";

/** What a machine keeps in its data directory, after "its": a worker its files, the copy of your workspace among them; a
 * remote, which holds no workspace, its logs and what chats saved there. */
export const keptBy = (remote: boolean) => (remote ? "logs and artifacts" : "files");

/** What the dialog knew of the machine when it began to follow its removal: the views read it once the machine has left the lists.
 * `secrets`: its commands got the account's secrets, as everywhere but on a restricted remote. `takesRemoval`: its release
 * takes the removal and it finished starting (`filesDeletable`): it can be asked to stop, and deletes its files when asked. */
type MachineFacts = { remote: boolean; secrets: boolean; takesRemoval: boolean; ready: boolean; dataDirectory: string | null; windows: boolean };

function factsOf(worker: UserWorker): MachineFacts {
  return {
    remote: !!worker.remote,
    secrets: worker.remote?.access !== "restricted",
    takesRemoval: worker.filesDeletable === true,
    ready: !worker.startup || worker.startup.state === "ready",
    dataDirectory: worker.dataDirectory ?? null,
    windows: (worker.identity?.platform ?? hostInfoString(worker.hostInfo, "platform")) === "win32",
  };
}

/** Where a worker keeps its data when it started without a root of its own (`<root>/personal/<key>`). */
const defaultRoot = (windows: boolean) => (windows ? "~\\.local\\share\\otti\\personal\\" : "~/.local/share/otti/personal/");

/** The command that deletes `directory` on its machine: PowerShell's on Windows, a POSIX shell's elsewhere. */
export function deleteDirectoryCommand(directory: string, windows: boolean): string {
  return windows ? `Remove-Item -Recurse -Force -LiteralPath '${directory.replaceAll("'", "''")}'` : `rm -rf '${directory.replaceAll("'", "'\\''")}'`;
}

/** A path, as the machine reported it. */
function Path({ children }: { children: string }) {
  return <code className="font-mono text-[11.5px] text-foreground [overflow-wrap:anywhere]">{children}</code>;
}

/** What a service manager does with a machine that was shut down or removed: started again, it is refused, or with a
 * kept sign-in it connects (and is back on the lists). On Windows what starts it again is a shortcut or a task. */
function serviceNote(action: MachineAction, keptSignIn: boolean, windows: boolean) {
  if (windows)
    return `If a shortcut in the Startup folder or a scheduled task starts it on that machine, remove that too: otherwise it ${
      !keptSignIn ? "is refused at every start" : action === "shutdown" ? "connects again" : "connects again and is back on the lists"
    }.`;
  return action === "shutdown"
    ? `If a service keeps it running on that machine (launchd, a container's restart policy), it starts again and ${
        keptSignIn ? "connects" : "is refused, again and again"
      }: stop that service too. A systemd unit set up as documented stays stopped.`
    : `If a service starts it on that machine (systemd, launchd, a container's restart policy), remove that too: otherwise it ${
        keptSignIn ? "connects again and is back on the lists" : "keeps trying to start and is refused"
      }.`;
}

/** Said after where the files of a removed machine stay; a restricted remote never got a secret. */
const secretsNote = (facts: MachineFacts | null) => (facts?.secrets === false ? "" : " They may include secrets.");

/** One line for a toast: what became of the files of a removal or shutdown that ended while the dialog was closed; none
 * for a remote's shutdown, which changes nothing there. */
function filesSummary(removal: WorkerRemoval, facts: MachineFacts | null): string | undefined {
  const files = removal.files;
  const where = files?.leftover ?? files?.directory ?? null;
  const remote = removal.kind === "remote";
  const kept = keptBy(remote);
  if (isShutdown(removal) && remote) return undefined;
  if (files?.state === "deleted") return `Its ${kept} there are deleted.`;
  if (files?.state === "partial") return `Some of its ${kept} couldn't be deleted${where ? `: they are in ${where}` : ""}.`;
  if (files?.state === "unknown") return `It didn't say whether it deleted its ${kept}${where ? `: check ${where}` : ""}.`;
  return `Its ${kept} stay on that machine${where ? `, in ${where}` : ""}.${isShutdown(removal) ? "" : secretsNote(facts)}`;
}

/**
 * The dialog, open while `label` names a worker or remote. `onRemoved`: once
 * a removal it followed removed the machine (`label` is the machine's), also
 * while the dialog is closed, such as to close the machine's settings.
 */
export function WorkerRemoveDialog({ label, onOpenChange, onRemoved }: { label: string | null; onOpenChange: (open: boolean) => void; onRemoved?: (label: string) => void }) {
  const { api, client } = useAccount();
  // Opened again by a toast's Review, for a removal that paused while the dialog was closed.
  const [reviewing, setReviewing] = useState<string | null>(null);
  const requested = label ?? reviewing;
  const open = requested !== null;
  // The last machine shown stays while the dialog closes.
  const [shown, setShown] = useState(requested);
  if (requested !== null && requested !== shown) setShown(requested);

  // The removal the dialog follows, also once it is closed: one it started, or the machine's own that it found.
  const [followed, setFollowed] = useState<{ label: string; first: WorkerRemoval; facts: MachineFacts | null } | null>(null);
  // Removals already reported, and those that had ended when the dialog found them: nothing to report.
  const reported = useRef(new Set<string>());
  const removalQuery = api.getUserWorkerRemoval.useQuery({
    queryKey: ["getUserWorkerRemoval", followed?.first.id ?? ""],
    queryData: { params: { removalId: followed?.first.id ?? "" } },
    enabled: !!followed,
    staleTime: 0,
    // Every second while it goes on; after a failed read, every few seconds.
    refetchInterval: (query) => {
      const data = query.state.data;
      const latest = data?.status === 200 ? data.payload.removal : followed?.first;
      return !removalOngoing(latest) ? false : query.state.status === "error" ? 5000 : 1000;
    },
  });
  const read = removalQuery.data?.status === 200 && removalQuery.data.payload.removal.id === followed?.first.id ? removalQuery.data.payload.removal : null;
  // A read older than what the dialog started from (cached from an earlier opening) doesn't replace it.
  const removal = read && followed && Date.parse(read.updatedAt) >= Date.parse(followed.first.updatedAt) ? read : (followed?.first ?? null);
  const readError = removalQuery.error && removalOngoing(removal) ? apiErrorMessage(removalQuery.error, "Could not read how far it got.") : null;
  const displayed = open && !!followed && shown === followed.label;

  // Once a removal or shutdown it followed ends: the lists change, and a toast says how it ended when the dialog doesn't show it.
  useEffect(() => {
    if (!followed || !removal || removalOngoing(removal) || reported.current.has(removal.id)) return;
    reported.current.add(removal.id);
    const name = followed.label;
    const shutdown = isShutdown(removal);
    if (removal.status === "succeeded") {
      refreshMachineLists();
      if (!shutdown) onRemoved?.(name);
      if (!displayed) toast(shutdown ? `Shut down ${name}` : `Removed ${name}`, { description: filesSummary(removal, followed.facts) });
      return;
    }
    void queryClient.invalidateQueries({ queryKey: ["getUserWorkers"] });
    if (displayed) return;
    if (removalPaused(removal))
      toast(`${name} has changes it couldn't publish`, {
        tone: "info",
        description: "So its removal paused, and nothing changed.",
        actions: [{ label: "Review", primary: true, onClick: () => setReviewing(name) }],
      });
    else toast.error(shutdown ? `Could not shut down ${name}` : `Could not remove ${name}`, removal.error?.message ?? removal.message);
  }, [followed, removal, displayed, onRemoved]);

  const follow = (name: string, next: WorkerRemoval, facts: MachineFacts | null, report: boolean) => {
    if (!report && !removalOngoing(next)) reported.current.add(next.id);
    setFollowed((current) => (current?.first.id === next.id ? current : { label: name, first: next, facts }));
  };

  const [starting, setStarting] = useState(false);
  /** Start a removal or shutdown of `name` and follow it: null once started, else why it wasn't. */
  const start = async (name: string, input: RemovalInput, facts: MachineFacts | null): Promise<string | null> => {
    setStarting(true);
    try {
      const requestId = crypto.randomUUID();
      const response =
        input.action === "shutdown"
          ? await client.startUserWorkerShutdown({ params: { label: name }, body: { requestId, signIn: input.signIn } })
          : await client.startUserWorkerRemoval({ params: { label: name }, body: { requestId, signIn: input.signIn, deleteFiles: input.deleteFiles, ...(input.force ? { force: true } : {}) } });
      follow(name, response.payload.removal, facts, true);
      return null;
    } catch (cause) {
      return apiErrorMessage(cause, input.action === "shutdown" ? `Could not shut down ${name}.` : `Could not remove ${name}.`);
    } finally {
      setStarting(false);
      // Its row and its settings show the removal, or what changed since the confirmation (409).
      void queryClient.invalidateQueries({ queryKey: ["getUserWorkers"] });
    }
  };

  const close = () => {
    setReviewing(null);
    onOpenChange(false);
  };
  const mine = followed && followed.label === shown ? followed : null;
  return (
    <AlertDialog open={open} onOpenChange={(next) => !next && !starting && close()}>
      {/* One column no wider than the panel: a long name wraps instead of widening it. */}
      <AlertDialogContent className="grid-cols-[minmax(0,1fr)] sm:max-w-[500px]">
        {shown ? (
          <RemoveBody
            key={shown}
            label={shown}
            removal={mine ? removal : null}
            facts={mine?.facts ?? null}
            readError={mine ? readError : null}
            starting={starting}
            onFollow={(next, facts) => follow(shown, next, facts, false)}
            onStart={(input, facts) => start(shown, input, facts)}
          />
        ) : null}
      </AlertDialogContent>
    </AlertDialog>
  );
}

/**
 * Which view the dialog shows for `label`: the removal it follows
 * (`removal`), else the machine's own while it goes on or paused, else the
 * confirmation. A removal that had ended when the dialog opened isn't shown
 * again, except a paused one that the worker list still names (it drops one
 * whose worker was repaired since), nor one you moved on from.
 */
function RemoveBody({
  label,
  removal,
  facts: followedFacts,
  readError,
  starting,
  onFollow,
  onStart,
}: {
  label: string;
  removal: WorkerRemoval | null;
  facts: MachineFacts | null;
  readError: string | null;
  starting: boolean;
  onFollow: (removal: WorkerRemoval, facts: MachineFacts | null) => void;
  onStart: (input: RemovalInput, facts: MachineFacts | null) => Promise<string | null>;
}) {
  const { api, key } = useAccount();
  const workersQuery = api.getUserWorkers.useQuery({ queryKey: key(["getUserWorkers"]), queryData: {}, refetchInterval: 3000 });
  const payload = workersQuery.data?.status === 200 ? workersQuery.data.payload : null;
  const worker = payload?.workers.find((candidate) => candidate.label === label) ?? null;
  const row = promptWorkers(payload ?? undefined, workersQuery, { remotes: true }).find((candidate) => candidate.label === label) ?? null;
  const facts = worker ? factsOf(worker) : followedFacts;
  const [passed, setPassed] = useState<ReadonlySet<string>>(() => {
    const review = removalPaused(removal) && (!worker || worker.removal?.id === removal.id);
    return new Set(removal && !removalOngoing(removal) && !review ? [removal.id] : []);
  });
  const pass = (id: string) => setPassed((current) => new Set(current).add(id));
  // Back to the confirmation from a pause, to remove it and keep its files.
  const [keepFiles, setKeepFiles] = useState(false);
  const tracked = removal && !passed.has(removal.id) ? removal : null;
  // The machine's own removal: one that goes on (started elsewhere, or before the dialog opened), or one that paused.
  const listed = worker?.removal ?? null;
  const adoptable =
    listed && listed.id !== removal?.id && !passed.has(listed.id) && (removalOngoing(listed) || (removalPaused(listed) && !tracked)) ? listed : null;
  const current = adoptable && !removalOngoing(tracked) ? adoptable : tracked;
  useEffect(() => {
    if (current && current.id !== removal?.id) onFollow(current, facts);
  }, [current, removal, facts, onFollow]);

  if (current) {
    if (removalOngoing(current)) return <ProgressView label={label} removal={current} facts={facts} error={current.id === removal?.id ? readError : null} />;
    if (current.status === "succeeded") return <RemovedView label={label} removal={current} facts={facts} />;
    if (removalPaused(current))
      return (
        <PausedView
          label={label}
          removal={current}
          starting={starting}
          onRemove={(force) => onStart({ action: "remove", signIn: current.signIn, deleteFiles: current.deleteFiles, ...(force ? { force } : {}) }, facts)}
          onChooseAgain={
            worker
              ? () => {
                  setKeepFiles(true);
                  pass(current.id);
                }
              : null
          }
        />
      );
    return <FailedView label={label} removal={current} onTryAgain={worker ? () => pass(current.id) : null} />;
  }
  if (worker && row && facts)
    return <ConfirmView label={label} live={row.live} lastSeen={row.lastSeen ?? null} facts={facts} keepFiles={keepFiles} starting={starting} onStart={onStart} />;
  return (
    <>
      <AlertDialogHeader className="text-left">
        <AlertDialogTitle className="text-[16.5px] [overflow-wrap:anywhere]">Shut down or remove {label}</AlertDialogTitle>
        <AlertDialogDescription className="flex items-center gap-2 text-[13px] [overflow-wrap:anywhere]">
          {payload ? (
            `${label} isn't among the workers and remotes any more.`
          ) : workersQuery.error ? (
            "Could not load the workers."
          ) : (
            <>
              <Loader2 aria-hidden className="size-3.5 animate-spin" />
              Loading…
            </>
          )}
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        {/* Every view focuses its safe button as it appears: the button that had the focus went with the view before it. */}
        <AlertDialogCancel autoFocus>Close</AlertDialogCancel>
      </AlertDialogFooter>
    </>
  );
}

/** The title and the line under it of every view. */
function Header({ title, children, icon }: { title: ReactNode; children: ReactNode; icon?: ReactNode }) {
  return (
    <AlertDialogHeader className="text-left">
      <AlertDialogTitle className="flex min-w-0 items-start gap-2 text-[16.5px] [overflow-wrap:anywhere]">
        {icon}
        <span className="min-w-0">{title}</span>
      </AlertDialogTitle>
      <AlertDialogDescription className="text-[13px] [overflow-wrap:anywhere]">{children}</AlertDialogDescription>
    </AlertDialogHeader>
  );
}

/**
 * The form: what happens to the machine (shut it down or remove it, while it
 * is connected; one that is offline can only be removed), to its files and to
 * its sign-in. `initialAction`: the choice it opens with (a shutdown, while it
 * is connected); coming back from a paused removal to keep its files
 * (`keepFiles`) opens on removing it, files unchecked.
 */
function ConfirmView({
  label,
  live,
  lastSeen,
  facts,
  keepFiles,
  starting,
  onStart,
}: {
  label: string;
  live: boolean;
  lastSeen: string | null;
  facts: MachineFacts;
  keepFiles: boolean;
  starting: boolean;
  onStart: (input: RemovalInput, facts: MachineFacts) => Promise<string | null>;
}) {
  const { api, team } = useAccount();
  const use: MachineUse = { kind: facts.remote ? "remote" : "worker", label };
  const [chosenAction, setAction] = useState<MachineAction>(keepFiles ? "remove" : "shutdown");
  // One that is offline has nothing to shut down.
  const action: MachineAction = live ? chosenAction : "remove";
  const shutdown = action === "shutdown";
  // Read again every few seconds, as its settings do: a sign-in on the machine may change while this is open.
  const signIn = useMachineSignIn(use, { refetchInterval: 5000 });
  // A connected machine keeps its sign-in only when it can be asked to stop: an older release stops only once its
  // sign-in no longer lets it connect.
  const keepable = !live || facts.takesRemoval;
  const choice = useSignInChoice({ use, signIn: signIn.signIn, keep: keepable, active: true, preferKeep: shutdown });
  // Your agents running on it, which stop with it; a remote runs none. A team's are its members' own.
  const agentsQuery = api.getAgentCapacity.useQuery({ queryKey: ["getAgentCapacity"], queryData: {}, enabled: live && !facts.remote && !team, refetchInterval: 5000 });
  const agents = live && !facts.remote && agentsQuery.data?.status === 200 ? runningAgentsOn(agentsQuery.data.payload, label) : 0;
  const deletable = !shutdown && live && facts.takesRemoval;
  const [deleteChecked, setDeleteChecked] = useState(!keepFiles);
  const [error, setError] = useState<string | null>(null);
  const listed = !!signIn.signIn;
  // The way it sends: the one chosen; without a choice, "only" (which revokes a sign-in that serves nothing else and
  // never takes more than this machine needs, should the server know of more clients of it than this showed). A
  // sign-in that isn't listed changes nothing a shutdown could keep.
  const way = listed && choice.choosing ? choice.way : !listed && shutdown && keepable ? "keep" : "only";
  const keeping = way === "keep";
  // A revoked sign-in takes a worker or remote off every list until it signs in again, also when it is only shut down.
  const revokes = listed && (choice.choosing ? choice.plan?.action === "revoke" : true);
  const ready = !signIn.loading && !signIn.error;
  const verb = shutdown ? "Shut down" : "Remove";
  const kept = keptBy(facts.remote);

  const confirm = async () => {
    if (starting || !ready) return;
    setError(null);
    const failure = await onStart({ action, signIn: way, deleteFiles: deletable && deleteChecked }, facts);
    if (failure) {
      setError(failure);
      void signIn.refetch();
    }
  };

  const stopsNow = (
    <>
      Its commands and terminals end now
      {agents > 0 ? (
        <>
          , and <b>{agents === 1 ? "the agent" : `the ${agents} agents`}</b> running there {agents === 1 ? "stops" : "stop"}
        </>
      ) : null}
      .
    </>
  );
  const leavesLists = (
    <>
      {team ? `It leaves ${team.name}'s lists.` : <>It leaves your lists: the worker menus, Settings → Workers and agents&apos; lists.</>} Chats keep the history of what ran there
      {facts.remote ? "." : ", and those that ran there pick another worker with their next prompt."}
    </>
  );

  return (
    <>
      <Header title={live ? `Shut down or remove ${label}?` : `Remove ${label}?`}>
        {live
          ? `It is connected. Choose what happens to ${facts.remote ? "it" : "it, its files"} and its sign-in.`
          : `It is offline${lastSeen ? ` (${lastSeen})` : ""}, so its ${kept} stay on that machine.`}
      </Header>

      {live ? (
        <>
          <MachineActionChoice
            name={label}
            value={action}
            onChange={setAction}
            disabled={starting}
            shutdown={{
              body: facts.remote
                ? "It stops now. It stays on the lists, disconnected, until it starts again on its machine."
                : "It publishes what it can and stops now. It stays on the lists, disconnected, until it starts again on its machine; its chats wait for it or move to another worker.",
            }}
            remove={{ body: leavesLists }}
          />
          <ul className="flex flex-col gap-1.5">
            <Consequence icon={Power}>{stopsNow}</Consequence>
          </ul>
        </>
      ) : (
        <ul className="flex flex-col gap-1.5">
          <Consequence icon={ListX}>{leavesLists}</Consequence>
        </ul>
      )}

      {facts.remote && shutdown ? null : (
        <div className="flex min-w-0 flex-col gap-1.5">
          <FormSectionTitle>Its {kept}</FormSectionTitle>
          <FilesPart label={label} live={live} action={action} facts={facts} checked={deleteChecked} onCheckedChange={setDeleteChecked} disabled={starting} />
        </div>
      )}

      <div className="flex min-w-0 flex-col gap-2">
        <FormSectionTitle>Its sign-in</FormSectionTitle>
        {signIn.loading ? (
          <p className="flex items-center gap-2 text-[13px] text-muted-foreground">
            <Loader2 aria-hidden className="size-3.5 animate-spin" />
            Loading its sign-in…
          </p>
        ) : signIn.error ? (
          <p role="alert" className="text-xs text-destructive">
            {signIn.error}{" "}
            <button type="button" className="font-medium underline underline-offset-2" onClick={() => void signIn.refetch()}>
              Try again
            </button>
          </p>
        ) : signIn.signIn ? (
          <SignInChoices
            use={use}
            signIn={signIn.signIn}
            choice={choice}
            gerund={shutdown ? "Shutting it down" : "Removing it"}
            leaving={live ? "disconnects now." : "can't reconnect."}
            // Where its chats go is said above.
            gone={facts.remote ? "Agents can't run commands there." : "Agents can't run there."}
            keepNote={
              shutdown ? (
                <>
                  <b>{label}</b> connects again when it starts on its machine.
                </>
              ) : (
                <>
                  <b>{label}</b> comes back if it starts again with that sign-in.
                </>
              )
            }
            lead={signInIntro(signIn.signIn)}
            disabled={starting}
          />
        ) : (
          <p className="text-[13px] text-muted-foreground">Its sign-in isn&apos;t listed: it may have been revoked already.{team ? null : <> Settings → CLI &amp; API lists your sign-ins.</>}</p>
        )}
        {live && !facts.takesRemoval && listed ? (
          <ul className="flex flex-col gap-1.5">
            <Consequence icon={Info}>
              {facts.ready
                ? `Its release can't be asked to stop: it stops once its sign-in no longer lets it connect. Update ${label} to keep its sign-in.`
                : `It hasn't finished starting, so it can't be asked to stop yet: it stops once its sign-in no longer lets it connect.`}
            </Consequence>
          </ul>
        ) : null}
        {shutdown && revokes ? (
          <ul className="flex flex-col gap-1.5">
            <Consequence icon={ListX}>A revoked sign-in takes {label} off the lists too, until it signs in again.</Consequence>
          </ul>
        ) : null}
      </div>

      <ul className="flex flex-col gap-1.5">
        <Consequence icon={RotateCcw}>{serviceNote(action, keeping, facts.windows)}</Consequence>
      </ul>

      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
      <AlertDialogFooter>
        <AlertDialogCancel autoFocus disabled={starting}>
          Cancel
        </AlertDialogCancel>
        <Button
          type="button"
          variant="destructive"
          // A long name wraps inside the button rather than pushing it out of the panel.
          className="h-auto min-h-9 min-w-0 shrink whitespace-normal text-center [overflow-wrap:anywhere]"
          disabled={starting || !ready}
          onClick={() => void confirm()}
        >
          {starting ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
          {verb} {label}
          {listed && choice.choosing && way === "whole" && choice.shared ? " and sign the machine out" : ""}
        </Button>
      </AlertDialogFooter>
    </>
  );
}

/**
 * What becomes of its files: the checkbox, when removing a connected worker
 * whose release deletes them; otherwise where they stay, and for a machine
 * that is offline what they are and the command that deletes them there.
 */
function FilesPart({
  label,
  live,
  action,
  facts,
  checked,
  onCheckedChange,
  disabled,
}: {
  label: string;
  live: boolean;
  action: MachineAction;
  facts: MachineFacts;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled: boolean;
}) {
  const id = useId();
  const kept = keptBy(facts.remote);
  const directory = facts.dataDirectory;
  const where = directory ? (
    <>
      , <Path>{directory}</Path>
    </>
  ) : null;
  const inDirectory = directory ? (
    <>
      , in <Path>{directory}</Path>
    </>
  ) : null;
  if (action === "shutdown")
    return (
      <ul className="flex flex-col gap-1.5">
        <Consequence icon={HardDrive}>
          They stay on {label}
          {inDirectory}, for when it starts again. To delete them, remove it instead.
        </Consequence>
      </ul>
    );
  if (live && facts.takesRemoval)
    return (
      <label
        htmlFor={id}
        className={cn(
          "flex min-w-0 cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2.5 text-xs text-muted-foreground transition-colors [overflow-wrap:anywhere] hover:border-foreground/30",
          checked && "border-destructive/40 bg-destructive/[0.03]",
        )}
      >
        <Checkbox
          id={id}
          checked={checked}
          onCheckedChange={(next) => onCheckedChange(next === true)}
          disabled={disabled}
          aria-labelledby={`${id}-title`}
          aria-describedby={`${id}-what`}
          className="mt-px"
        />
        <span className="min-w-0 flex-1">
          <span id={`${id}-title`} className="block text-[13px] font-semibold text-foreground">
            Also delete its {kept} on {label}
          </span>
          <span id={`${id}-what`} className="mt-0.5 block leading-[1.45]">
            {!checked ? (
              // Unchecked, the text says what happens instead: nothing of the machine's is deleted.
              <>
                Its {kept} stay on {label}
                {where}.{secretsNote(facts)} Delete them there when you no longer need them.{facts.remote ? null : " It still publishes what it can before it stops."}
              </>
            ) : facts.remote ? (
              <>Deletes its data directory{where}.</>
            ) : (
              <>
                Deletes its data directory{where}: its copy of the workspace, project repositories, logs and downloaded updates. It publishes what it can
                first. What exists only on that machine is lost: files the sync ignores (such as .env and node_modules), chats&apos; artifacts saved there,
                and anything it can&apos;t publish (it then pauses and asks you).
              </>
            )}
          </span>
        </span>
      </label>
    );
  if (live)
    return (
      <ul className="flex flex-col gap-1.5">
        <Consequence icon={HardDrive}>
          Its {kept} stay on {label}
          {inDirectory}
          {facts.ready
            ? ": its release can't delete them. Update it first to delete them from here."
            : ": it hasn't finished starting, so it can't delete them yet. Remove it once it is ready to delete them from here."}
        </Consequence>
      </ul>
    );
  // A remote's are named right above.
  const what = facts.remote ? "They" : "Its copy of the workspace, chats' artifacts saved there and its logs";
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <ul className="flex flex-col gap-1.5">
        <Consequence icon={HardDrive}>
          {directory ? (
            <>
              {what} are in <Path>{directory}</Path>.{secretsNote(facts)} To delete them, run this on {label}:
            </>
          ) : (
            <>
              {what} are under the root it started with (by default <Path>{defaultRoot(facts.windows)}</Path>).{secretsNote(facts)} Delete them there.
            </>
          )}
        </Consequence>
      </ul>
      {directory ? <CopyCommand command={deleteDirectoryCommand(directory, facts.windows)} label={`command that deletes its ${kept}`} /> : null}
    </div>
  );
}

/** What the views call each part of a removal or shutdown, in order; a step goes on through its phases. */
type Step = { key: string; title: string; phases: WorkerRemoval["phase"][] };
const PHASE_ORDER: Record<WorkerRemoval["phase"], number> = { queued: 0, publishing: 1, stopping: 2, deleting: 2, "signing-out": 3, removed: 4, "shut-down": 4, paused: 1, failed: 0 };

/**
 * The steps that apply: a connected machine that takes the removal itself
 * publishes (a worker; a remote has no workspace) and stops, deleting its
 * files as it does when asked; then its sign-in changes as chosen, and a
 * removal takes it off the lists. An offline machine, and one whose release
 * doesn't take the removal (it stops by itself once signed out), have that
 * step only. A shutdown that keeps the sign-in has no such step.
 */
function removalSteps(removal: WorkerRemoval, facts: MachineFacts | null): Step[] {
  // The server says how (`path`); a server before it is read from what the removal shows.
  const itself = removal.path
    ? removal.path === "worker"
    : removal.connected && (removal.deleteFiles || !!facts?.takesRemoval || ["publishing", "stopping", "deleting"].includes(removal.phase));
  const remote = removal.kind === "remote";
  const steps: Step[] = [];
  if (itself && !remote) steps.push({ key: "publish", title: "Publish its changes", phases: ["publishing"] });
  if (itself)
    steps.push({ key: "stop", title: removal.deleteFiles ? `Stop it and delete its ${keptBy(remote)}` : "Stop it", phases: remote ? ["publishing", "stopping", "deleting"] : ["stopping", "deleting"] });
  if (isShutdown(removal)) {
    if (removal.signIn !== "keep") steps.push({ key: "sign-out", title: itself ? "Sign it out" : "Sign it out, which stops it", phases: ["signing-out"] });
  } else steps.push({ key: "sign-out", title: removal.signIn === "keep" ? "Take it off the lists" : "Sign it out and take it off the lists", phases: ["signing-out"] });
  return steps;
}

function stepState(step: Step, removal: WorkerRemoval): "done" | "current" | "next" {
  if (removal.status === "succeeded") return "done";
  if (step.phases.includes(removal.phase)) return "current";
  return Math.max(...step.phases.map((phase) => PHASE_ORDER[phase])) < PHASE_ORDER[removal.phase] ? "done" : "next";
}

/** A removal or shutdown that goes on: its message and its steps (while it waits for the server, the first). Closing the dialog leaves it going. */
function ProgressView({ label, removal, facts, error }: { label: string; removal: WorkerRemoval; facts: MachineFacts | null; error: string | null }) {
  const steps = removalSteps(removal, facts).map((step) => ({ ...step, state: stepState(step, removal) }));
  if (!steps.some((step) => step.state === "current")) {
    const first = steps.find((step) => step.state === "next");
    if (first) first.state = "current";
  }
  const title = `${isShutdown(removal) ? "Shutting down" : "Removing"} ${label}`;
  return (
    <>
      <Header title={title}>
        <span role="status">{removal.message}</span>
      </Header>
      <ol aria-label={title} className="flex flex-col gap-2">
        {steps.map(({ key, title, state }) => (
          <li key={key} className={cn("flex min-w-0 items-center gap-2.5 text-[13px]", state === "next" ? "text-muted-foreground" : "text-foreground", state === "current" && "font-medium")}>
            {state === "done" ? (
              <Check aria-hidden className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            ) : state === "current" ? (
              <Loader2 aria-hidden className="size-4 shrink-0 animate-spin" />
            ) : (
              <Circle aria-hidden className="size-4 shrink-0 text-muted-foreground/50" />
            )}
            <span className="min-w-0">
              {title}
              <span className="sr-only">{state === "done" ? ": done" : state === "current" ? ": in progress" : ""}</span>
            </span>
          </li>
        ))}
      </ol>
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
      <p className="text-xs text-muted-foreground">It goes on if you close this: its settings and Settings → Workers show how far it got.</p>
      <AlertDialogFooter>
        <AlertDialogCancel autoFocus>Close</AlertDialogCancel>
      </AlertDialogFooter>
    </>
  );
}

/** What it couldn't publish: each checkout's directory (or its workspace as a whole) with why, and how many more. */
function UnpublishedList({ removal }: { removal: WorkerRemoval }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <ul aria-label="What it couldn't publish" className="max-h-56 min-w-0 divide-y overflow-y-auto rounded-lg border">
        {removal.unpublished.map((problem, index) => (
          <li key={`${index}:${problem.directory ?? ""}:${problem.code}`} className="min-w-0 px-3 py-2">
            {problem.directory ? (
              <p className="font-mono text-[12px] text-foreground [overflow-wrap:anywhere]">{problem.directory}</p>
            ) : (
              <p className="text-[12.5px] font-medium text-foreground">Its workspace</p>
            )}
            <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{problem.message}</p>
          </li>
        ))}
      </ul>
      {removal.unpublishedMore ? <p className="text-xs text-muted-foreground">and {removal.unpublishedMore} more</p> : null}
    </div>
  );
}

/**
 * A removal that paused: the worker has changes it couldn't publish, and
 * nothing changed. Remove anyway starts it again with the same choices and
 * `force`; Cancel keeps the worker as it is; choosing again goes back to the
 * confirmation, to remove it and keep its files (which never pauses). Once an
 * agent has repaired it while this shows, removing it again takes no force.
 */
function PausedView({
  label,
  removal,
  starting,
  onRemove,
  onChooseAgain,
}: {
  label: string;
  removal: WorkerRemoval;
  starting: boolean;
  onRemove: (force: boolean) => Promise<string | null>;
  onChooseAgain: (() => void) | null;
}) {
  const [error, setError] = useState<string | null>(null);
  // Its workspace is being repaired for that: once it is, the removal loses nothing.
  const repair = useWorkspaceRemediations().ofWorker(label);
  const [repairSeen, setRepairSeen] = useState(false);
  if (repair && !repairSeen) setRepairSeen(true);
  const remove = async (force: boolean) => {
    if (starting) return;
    setError(null);
    const failure = await onRemove(force);
    if (failure) setError(failure);
  };
  if (repairSeen && !repair)
    return (
      <>
        <Header title={`${label} is repaired`} icon={<CircleCheck aria-hidden className="mt-1 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />}>
          An agent repaired what kept it from publishing. Remove it again: it publishes what it holds first, so nothing is lost.
        </Header>
        {error ? (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel autoFocus disabled={starting}>
            Cancel
          </AlertDialogCancel>
          <Button type="button" variant="destructive" disabled={starting} onClick={() => void remove(false)}>
            {starting ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
            Remove {label}
          </Button>
        </AlertDialogFooter>
      </>
    );
  return (
    <>
      <Header title={`${label} has changes it couldn't publish`} icon={<CirclePause aria-hidden className="mt-1 size-4 shrink-0 text-amber-600 dark:text-amber-400" />}>
        So its removal paused, and nothing changed: it keeps running. Remove anyway deletes them with its files.
      </Header>
      <UnpublishedList removal={removal} />
      {repair ? (
        <p role="status" className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-900 [overflow-wrap:anywhere] dark:text-amber-200">
          {repair.needsUser
            ? `${remediationNeedsYouText(label, repair.needsUser)} Once it is done, remove ${label} again, and nothing is lost.`
            : `An agent on ${label} is repairing that now, so that nothing is lost. Remove it again once that is done.`}{" "}
          <RemediationChatLink remediation={repair} className="underline-offset-2" />
        </p>
      ) : null}
      <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
        {repair ? "Cancel keeps it as it is until then." : "Cancel keeps it as it is, so that you can deal with them first."}
        {onChooseAgain ? (
          <>
            {" "}
            To remove it and keep its files on {label},{" "}
            <button type="button" className="font-medium text-foreground underline underline-offset-2" disabled={starting} onClick={onChooseAgain}>
              choose again
            </button>
            .
          </>
        ) : null}
      </p>
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
      <AlertDialogFooter>
        <AlertDialogCancel autoFocus disabled={starting}>
          Cancel
        </AlertDialogCancel>
        <Button type="button" variant="destructive" disabled={starting} onClick={() => void remove(true)}>
          {starting ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
          Remove anyway
        </Button>
      </AlertDialogFooter>
    </>
  );
}

/** What became of its files: deleted, or where what is left of them is, with the command that deletes it there, and for a
 * machine that was offline (`connected`) what to do when nobody can run it. A machine that was only shut down keeps them
 * for when it starts again: no command deletes them, and a remote's aren't mentioned. */
function FilesOutcome({
  label,
  remote,
  files,
  facts,
  shutdown,
  connected,
}: {
  label: string;
  remote: boolean;
  files: NonNullable<WorkerRemoval["files"]>;
  facts: MachineFacts | null;
  shutdown: boolean;
  connected: boolean;
}) {
  const windows = !!facts?.windows;
  const kept = keptBy(remote);
  if (shutdown && remote) return null;
  if (shutdown)
    return (
      <ul className="flex flex-col gap-1.5">
        <Consequence icon={HardDrive}>
          Its files stay on {label}
          {files.directory ? (
            <>
              , in <Path>{files.directory}</Path>
            </>
          ) : null}
          , for when it starts again.
        </Consequence>
      </ul>
    );
  const left = files.state === "partial" ? (files.leftover ?? files.directory) : files.directory;
  const root = (
    <>
      under the root it started with (by default <Path>{defaultRoot(windows)}</Path>)
    </>
  );
  const deleteIt = left ? (
    <>
      <Path>{left}</Path>.{files.state === "kept" ? secretsNote(facts) : null} To delete {files.state === "unknown" ? "it" : "them"}, run this on {label}:
    </>
  ) : null;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <ul className="flex flex-col gap-1.5">
        {files.state === "deleted" ? (
          <Consequence icon={Trash2}>
            Deleted its {kept} on {label}
            {files.directory ? (
              <>
                : <Path>{files.directory}</Path>
              </>
            ) : null}
            .
          </Consequence>
        ) : files.state === "partial" ? (
          <Consequence icon={HardDrive}>
            It deleted its {kept}, except some it couldn&apos;t{deleteIt ? <>: they are in {deleteIt}</> : "."}
          </Consequence>
        ) : files.state === "unknown" ? (
          <Consequence icon={HardDrive}>
            It didn&apos;t say whether it deleted its {kept}{deleteIt ? <>: what is left of them is in {deleteIt}</> : <>; they were {root}.</>}
          </Consequence>
        ) : (
          <Consequence icon={HardDrive}>
            Its {kept} stay on that machine{deleteIt ? <>, in {deleteIt}</> : <>, {root}.{secretsNote(facts)} Delete them there.</>}
          </Consequence>
        )}
      </ul>
      {left && files.state !== "deleted" ? <CopyCommand command={deleteDirectoryCommand(left, windows)} label={`command that deletes its ${kept}`} /> : null}
      {files.state === "kept" && !connected && facts?.secrets !== false ? (
        <ul className="flex flex-col gap-1.5">
          <Consequence icon={KeyRound}>If the machine is lost or someone else has it, replace the secrets it had with new ones.</Consequence>
        </ul>
      ) : null}
    </div>
  );
}

/** A client of the sign-in, as the server named it: "remote gpu-box". */
const clientName = (other: { kind: string; label: string }) => `${other.kind} ${other.label}`;

/** What a removal or shutdown did: its files, its sign-in and the clients signed out with it, what it couldn't publish, and
 * the service reminder. */
function RemovedView({ label, removal, facts }: { label: string; removal: WorkerRemoval; facts: MachineFacts | null }) {
  // A machine that was offline keeps its files where it reported them.
  const files = removal.files ?? { state: "kept" as const, directory: facts?.dataDirectory ?? null, leftover: null };
  const change = removal.signInChange;
  const signInName = change?.name ? ` “${change.name}”` : "";
  const lost = (change?.lost ?? []).filter(isCredentialScope);
  const keeps = (change?.keeps ?? []).filter(isCredentialScope);
  const deleted = files.state === "deleted" || files.state === "partial";
  const shutdown = isShutdown(removal);
  return (
    <>
      <Header title={`${shutdown ? "Shut down" : "Removed"} ${label}`} icon={<Check aria-hidden className="mt-1 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />}>
        {!shutdown
          ? `${removal.wentOffline ? `It went offline before it answered${removal.kind === "remote" ? "" : ", so what it hadn't published yet is only in its files"}. ` : ""}It is off the lists. Chats keep the history of what ran there.`
          : `${removal.wentOffline ? "It went offline before it answered." : "It stopped."} ${
              change?.change === "revoked"
                ? "Its sign-in is revoked, so it is off the lists until it signs in again on its machine and starts."
                : "It stays on the lists, disconnected. Its settings show the command that starts it again on its machine."
            }`}
      </Header>

      <FilesOutcome label={label} remote={removal.kind === "remote"} files={files} facts={facts} shutdown={shutdown} connected={removal.connected} />

      {removal.unpublished.length || removal.unpublishedMore ? (
        <div className="flex min-w-0 flex-col gap-1.5">
          <p className="text-[13px] text-muted-foreground">
            {deleted ? "What it couldn't publish was deleted with its files:" : "What it couldn't publish stays in its files there:"}
          </p>
          <UnpublishedList removal={removal} />
        </div>
      ) : null}

      <ul className="flex flex-col gap-1.5">
        {change?.change === "revoked" ? (
          <Consequence icon={KeyRound}>Revoked its sign-in{signInName}.</Consequence>
        ) : change?.change === "narrowed" ? (
          <Consequence icon={KeyRound}>
            {lost.length ? `Its sign-in${signInName} lost ${describeCredentialScopes(lost)}` : `Its sign-in${signInName} no longer serves it`}
            {keeps.length ? ` and keeps ${describeCredentialScopes(keeps)}` : ""}.
            {lost.length ? (
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                {lost.map((scope) => (
                  <li key={scope}>{LOSS_TEXT[scope]}</li>
                ))}
              </ul>
            ) : null}
          </Consequence>
        ) : change?.change === "kept" ? (
          <Consequence icon={KeyRound}>
            Its sign-in{signInName} is unchanged: {label} {shutdown ? "connects again when it starts on its machine" : "comes back if it connects with it again"}.
          </Consequence>
        ) : change?.change === "not_found" ? (
          <Consequence icon={KeyRound}>Its sign-in was gone already.</Consequence>
        ) : null}
        {(change?.signedOut ?? []).map((other) => (
          <Consequence key={`out:${other.kind}:${other.label}`} icon={Power}>
            <b>{clientName(other)}</b> was signed out with it.
          </Consequence>
        ))}
        {change?.otti === "signed_out" ? (
          <Consequence icon={SquareTerminal}>
            <b>The command-line tool</b> on {change.name ?? "that machine"} was signed out too.
          </Consequence>
        ) : null}
        {(change?.restricted ?? []).map((other) => (
          <Consequence key={`restricted:${other.kind}:${other.label}`} icon={Lock}>
            <b>{clientName(other)}</b> is restricted now: none of your credentials reach it.
          </Consequence>
        ))}
        {(change?.keepSecrets ?? []).map((other) => (
          <Consequence key={`secrets:${other.kind}:${other.label}`} icon={KeyRound}>
            <b>{clientName(other)}</b> keeps your secrets, but not Full access: its commands can&apos;t use your account any more.
          </Consequence>
        ))}
        <Consequence icon={RotateCcw}>{serviceNote(shutdown ? "shutdown" : "remove", removal.signIn === "keep", !!facts?.windows)}</Consequence>
      </ul>
      <AlertDialogFooter>
        <AlertDialogAction autoFocus>Done</AlertDialogAction>
      </AlertDialogFooter>
    </>
  );
}

/** A removal or shutdown that failed: why. Trying again goes back to the form while the machine is still listed. */
function FailedView({ label, removal, onTryAgain }: { label: string; removal: WorkerRemoval; onTryAgain: (() => void) | null }) {
  return (
    <>
      <Header title={`Could not ${isShutdown(removal) ? "shut down" : "remove"} ${label}`} icon={<CircleAlert aria-hidden className="mt-1 size-4 shrink-0 text-destructive" />}>
        {removal.error?.message ?? removal.message}
      </Header>
      <AlertDialogFooter>
        {onTryAgain ? (
          <Button type="button" variant="outline" onClick={onTryAgain}>
            Try again…
          </Button>
        ) : null}
        <AlertDialogAction autoFocus>Close</AlertDialogAction>
      </AlertDialogFooter>
    </>
  );
}

/**
 * A machine's removal or shutdown under its row in Settings → Workers
 * (`removal` of `GET /user/workers`): going on, with its message, or a
 * removal that paused, each with a button that opens the dialog (`onOpen`),
 * or one that failed lately. Null without one.
 */
export function WorkerRemovalLine({ removal, onOpen }: { removal: WorkerRemoval | null | undefined; onOpen: () => void }) {
  if (!removal || removal.status === "succeeded") return null;
  const ongoing = removalOngoing(removal);
  const paused = removalPaused(removal);
  const Icon = ongoing ? Loader2 : paused ? CirclePause : CircleAlert;
  const text = ongoing || paused ? removal.message : (removal.error?.message ?? removal.message);
  const shutdown = isShutdown(removal);
  return (
    <div
      role="status"
      aria-label={shutdown ? "Shutdown status" : "Removal status"}
      className={cn(
        "flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs",
        ongoing ? "text-muted-foreground" : paused ? "text-amber-700 dark:text-amber-300" : "text-destructive",
      )}
    >
      <Icon aria-hidden className={cn("size-3.5 shrink-0", ongoing && "animate-spin")} />
      <p className="line-clamp-2 min-w-0 flex-1" title={text}>
        <span className={cn("font-medium", ongoing && "text-foreground")}>
          {ongoing ? (shutdown ? "Shutting down" : "Removing") : paused ? "Removal paused" : shutdown ? "Shutdown failed" : "Removal failed"}:
        </span>{" "}
        {text}
      </p>
      {ongoing || paused ? (
        <Button type="button" variant="outline" size="sm" className={cn(TOUCH_BUTTON, "h-auto shrink-0 py-1 text-xs")} onClick={onOpen}>
          {ongoing ? "Show progress" : "Review"}
        </Button>
      ) : null}
    </div>
  );
}
