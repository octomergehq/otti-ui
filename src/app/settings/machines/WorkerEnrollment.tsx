/**
 * One-time enrollment tokens: Settings → Workers,
 * and "Add a worker" in the onboarding's Worker step (AddWorker.tsx, behind
 * "Headless server?"). A token connects a server or container without
 * an interactive sign-in there: made here for one worker label, as a worker
 * with a workspace (Full access, for that worker only), a restricted remote, or
 * a remote with your secrets (Remote's With your secrets, where this server
 * grants it), it works once, within an hour, unless revoked. `otti-worker auth
 * --enroll` exchanges it for that machine's sign-in, and `start` connects it.
 *
 * The token is shown once, in the 2-line commands that use it, and kept only in
 * this component's state: a reload or Done forgets it, and the server keeps
 * only its hash. Open tokens are listed with Revoke; tokens used in the last
 * day show the machine that used it. The list polls every 5 s while a token is
 * open, so a used token moves out of it. Inside the desktop app tokens are a
 * browser session's: the part says so and opens Settings → Workers in the
 * browser, and reads nothing.
 *
 * A team's workers connect this way alone (`useAccount`), as workers: its admins make the token on the team's
 * Workers page, and the words are those of that page.
 */
import { useEffect, useId, useState } from "react";
import { KeyRound, Loader2, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { OTTI_COMMANDS, type CommandNames } from "@ricsam/r5d-api/command-names";
import { enrollsRemote } from "@ricsam/r5d-api/credential-scopes";
import { queryClient, type client } from "@/api/client";
import { useAccount } from "@/app/account-scope";
import { apiErrorCode, apiErrorMessage } from "@/api/api-error";
import { askForRecentSignIn, isRecentSignInRefusal, useRecentSignInGuard, useResumeAfterRecentSignIn } from "@/app/recent-sign-in";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { useGrantableScopes } from "@/app/components/CredentialAccessChoices";
import { CopyCommand, ErrorState, formatDateTime, formatRelativeTime, LoadingState, StatusBadge, TOUCH_BUTTON, TOUCH_ICON_BUTTON, useConfirm } from "../settings-ui";
import { appOrigin, BunPathNote, workerStartCommand } from "./client-info";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { inDesktop } from "@/app/desktop/bridge";
import { BrowserOnlyNote } from "@/app/desktop/browser-only-pages";

type Enrollment = Awaited<ReturnType<typeof client.authDeviceEnrollmentList>>["payload"]["enrollments"][number];
type CreatedEnrollment = Awaited<ReturnType<typeof client.authDeviceEnrollmentCreate>>["payload"];
type Access = Enrollment["access"];
export type WorkerEnrollmentRow = Enrollment;
export type CreatedWorkerEnrollment = CreatedEnrollment;

/** The enrollment list's query key: "Add a worker" in the onboarding's Worker step reads the same list. */
export const ENROLLMENTS_QUERY_KEY = ["authDeviceEnrollmentList"];
/** A worker label, as `r5d-worker start --label` takes it. */
const LABEL_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,62}$/;

/** Why a worker label can't be used, or null: Settings' check, which "Add a worker or remote" (AddWorker.tsx) uses for its name too. */
export function labelProblem(label: string): string | null {
  if (!label) return "Choose a label for the machine.";
  if (label.length > 63) return "A label is at most 63 characters.";
  return LABEL_PATTERN.test(label) ? null : "Use letters, numbers, dots, underscores or hyphens, starting with a letter or number.";
}

/** `otti-worker auth --enroll` for this environment, by the worker's
 * command (`r5d-worker` for an install from before the front doors). */
export function enrollCommand(command: string, token: string): string {
  return `${command} auth --enroll ${token} --base-url ${appOrigin()}`;
}

/** What the machine connects as: a worker with a workspace, or a remote, with or without your secrets. */
type Kind = Exclude<Access, "remote:secrets">;

const ACCESS_CHOICES: Array<{ value: Kind; title: string; description: string; withSecrets?: string }> = [
  {
    value: "full",
    title: "Worker",
    description: `Full access, for this worker only: it holds a workspace, and agents there run with your secrets. Only for a machine you trust. It can't use the command-line tool, connect anything else or approve sign-ins.`,
  },
  {
    value: "remote",
    title: "Remote",
    description: "Runs agents' commands and file tools, with no workspace and none of your secrets: for a machine you don't trust with them.",
    // Where this server grants Remote with secrets, the option below says what it adds.
    withSecrets: "Runs agents' commands and file tools only: no workspace, and your secrets only if you give them below.",
  },
];

/** What a Worker token gives, where Worker is the only choice. */
const WORKER_ACCESS_DESCRIPTION = ACCESS_CHOICES.find((choice) => choice.value === "full")!.description;

const ACCESS_WORDS: Record<Access, string> = { full: "Worker", remote: "Remote", "remote:secrets": "Remote with secrets" };
const accessWord = (access: Access) => ACCESS_WORDS[access] ?? access;
const accessTone = (access: Access) => (access === "full" ? "warn" : access === "remote:secrets" ? "info" : "muted");

/** "in 42 minutes", or the time it ended. */
function expiryText(enrollment: Pick<Enrollment, "expiresAt">, now: number) {
  return `expires ${formatRelativeTime(enrollment.expiresAt, now) ?? formatDateTime(enrollment.expiresAt)}`;
}

/** The token just made: shown once, in the 2-line commands that install, enroll and start the worker. */
function ShownOnce({
  created,
  installCommand,
  names,
  onDone,
}: {
  created: CreatedEnrollment;
  installCommand: string | null;
  names: CommandNames;
  onDone: () => void;
}) {
  const remote = enrollsRemote(created.access);
  const enroll = enrollCommand(names.worker, created.token);
  const start = workerStartCommand(names.worker, created.workerLabel, remote);
  const enrollAndStart = `${enroll} && ${start}`;
  const until = new Date(created.expiresAt).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  const { team } = useAccount();
  return (
    <section
      aria-label={team ? `Connect ${created.workerLabel}` : `Enrollment token for ${created.workerLabel}`}
      className="min-w-0 space-y-4 rounded-lg border border-amber-500/50 bg-amber-500/[0.04] p-3 sm:p-4"
    >
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <p className="flex min-w-0 items-center gap-2 text-sm font-semibold text-foreground">
            <KeyRound aria-hidden className="size-4 shrink-0 text-amber-700 dark:text-amber-300" />
            <span className="min-w-0 truncate">
              {team ? "Connect" : "Enrollment token for"} <code className="font-mono">{created.workerLabel}</code>
            </span>
          </p>
          <p role="status" className="text-xs text-amber-800 dark:text-amber-300">
            {team ? `Run both on the machine. The second is shown only now, and connects it once, until ${until}.` : `Shown only now. It works once, until ${until}: copy the commands before you leave this page.`}
          </p>
        </div>
        {team ? null : <StatusBadge tone="warn">{accessWord(created.access)}</StatusBadge>}
      </div>
      <ol className="min-w-0 space-y-3">
        <li className="min-w-0 space-y-1.5">
          <p className="text-sm font-medium text-foreground">1. Install{team ? "" : " CLIs"}</p>
          {installCommand ? <CopyCommand command={installCommand} label="install command" /> : <LoadingState label="Loading this environment’s CLI version…" />}
          <BunPathNote command={names.worker} worker />
        </li>
        <li className="min-w-0 space-y-1.5">
          <p className="text-sm font-medium text-foreground">2. {team ? "Connect and start" : "Enroll and start"}</p>
          <CopyCommand command={enrollAndStart} label="enroll and start command" />
          {team ? null : (
            <p className="text-xs text-muted-foreground">
              No approval and no browser: the machine signs in as {created.workerLabel} only. In a boot script or container, re-running both commands changes
              nothing once enrolled; keep <code className="font-mono">~/.config/otti</code> on a persistent volume.
            </p>
          )}
        </li>
      </ol>
      <div className="flex justify-end">
        <Button type="button" variant="outline" className={TOUCH_BUTTON} onClick={onDone}>
          Done
        </Button>
      </div>
    </section>
  );
}

/** One open token, with Revoke. */
function OpenEnrollment({ enrollment, now, onRevoke, busy }: { enrollment: Enrollment; now: number; onRevoke: () => void; busy: boolean }) {
  return (
    <li className="flex min-h-14 min-w-0 items-center gap-3 px-3 py-2">
      <KeyRound aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <code className="min-w-0 truncate font-mono text-sm font-medium">{enrollment.workerLabel}</code>
          <StatusBadge tone={accessTone(enrollment.access)}>{accessWord(enrollment.access)}</StatusBadge>
        </span>
        <span className="block truncate text-xs text-muted-foreground" title={`Created ${formatDateTime(enrollment.createdAt)}, expires ${formatDateTime(enrollment.expiresAt)}`}>
          Created {formatRelativeTime(enrollment.createdAt, now)} · {expiryText(enrollment, now)}
        </span>
      </span>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={cn(TOUCH_ICON_BUTTON, "shrink-0 text-muted-foreground hover:text-destructive")}
        aria-label={`Revoke the enrollment token for ${enrollment.workerLabel}`}
        title="Revoke"
        disabled={busy}
        onClick={onRevoke}
      >
        {busy ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <Trash2 aria-hidden className="size-4" />}
      </Button>
    </li>
  );
}

/**
 * Make an enrollment token, show it once, and list the open ones.
 * `existingWorkers`: the account's workers and remotes, to say what happens
 * to a label that is taken: a worker's label moves to the enrolled machine
 * once that worker is offline, but a remote never takes over a worker's.
 * `compact`: the narrower layout of "Add a worker" in the onboarding's page, without the used tokens.
 * `workerOnly`: tokens for a worker with a workspace only, where the flow around them connects a worker (that page too).
 * `names`: the commands `installCommand` gives the machine (`installCommandNames`).
 */
export function WorkerEnrollment({
  installCommand,
  names,
  existingWorkers,
  defaultLabel = "",
  compact = false,
  workerOnly = false,
  onDone,
}: {
  installCommand: string | null;
  names: CommandNames;
  existingWorkers: ReadonlyArray<{ label: string; remote: boolean }>;
  defaultLabel?: string;
  compact?: boolean;
  workerOnly?: boolean;
  /** Done with the commands of a token: the form closes with them where a button opened it. */
  onDone?: () => void;
}) {
  const fieldId = useId();
  const [label, setLabel] = useState(defaultLabel);
  const [kind, setKind] = useState<Kind>("full");
  // Remote's With your secrets, where this server grants it.
  const [secrets, setSecrets] = useState(false);
  const secretsOffered = useGrantableScopes().includes("remote:secrets");
  const access: Access = kind === "remote" && secrets && secretsOffered ? "remote:secrets" : kind;
  const [showProblem, setShowProblem] = useState(false);
  const [created, setCreated] = useState<CreatedEnrollment | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const { confirm, dialog } = useConfirm();
  const { api, client, key, team } = useAccount();
  const create = api.authDeviceEnrollmentCreate.useMutation();
  const guard = useRecentSignInGuard();

  const query = api.authDeviceEnrollmentList.useQuery({
    queryKey: key(ENROLLMENTS_QUERY_KEY),
    queryData: {},
    staleTime: 0,
    // A browser session's: inside the desktop app the part opens in the browser instead.
    enabled: !inDesktop,
    // While a token is open, the page sees it used.
    refetchInterval: (current) => (current.state.data?.status === 200 && current.state.data.payload.enrollments.some((row) => row.state === "open") ? 5000 : false),
  });
  const enrollments = query.data?.status === 200 ? query.data.payload.enrollments : null;
  const open = (enrollments ?? []).filter((row) => row.state === "open");
  const used = (enrollments ?? []).filter((row) => row.state === "used");
  // Relative times move on while the page is open.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const trimmed = label.trim();
  const problem = labelProblem(trimmed);
  const taken = problem ? undefined : existingWorkers.find((worker) => worker.label === trimmed);
  // A sign-in without Full access never takes over a worker with a workspace's label.
  const blocked = !!taken && kind === "remote" && !taken.remote;

  const submit = async () => {
    setShowProblem(true);
    if (problem || blocked || busy) return;
    // A token signs a worker in: it takes a recent sign-in. Back from "Confirm it's you", the form makes it (`resume`).
    const resume = `enroll:${access}|${trimmed}`;
    if (!guard({ what: "create an enrollment token", resume })) return;
    setBusy(true);
    setError(null);
    try {
      const response = await create.mutateAsync({ body: { workerLabel: trimmed, access } });
      setCreated(response.payload);
      setNow(Date.now());
      await queryClient.invalidateQueries({ queryKey: ENROLLMENTS_QUERY_KEY });
    } catch (cause) {
      if (isRecentSignInRefusal(apiErrorCode(cause))) askForRecentSignIn({ what: "create an enrollment token", resume });
      else setError(apiErrorMessage(cause, "Could not create the enrollment token."));
    } finally {
      setBusy(false);
    }
  };
  // Back from "Confirm it's you": the label and access the person chose, then the token.
  const [resumed, setResumed] = useState(false);
  useResumeAfterRecentSignIn(inDesktop ? null : "enroll", (rest) => {
    const [chosen, chosenLabel] = rest.split("|");
    if (!chosenLabel || (chosen !== "full" && chosen !== "remote" && chosen !== "remote:secrets")) return;
    setLabel(chosenLabel);
    setKind(chosen === "full" ? "full" : "remote");
    setSecrets(chosen === "remote:secrets");
    setResumed(true);
  });
  useEffect(() => {
    if (!resumed) return;
    setResumed(false);
    void submit();
  }, [resumed]);

  const revoke = async (enrollment: Enrollment) => {
    const confirmed = await confirm({
      title: `Revoke the enrollment token for ${enrollment.workerLabel}?`,
      description: <p>The token stops working at once: a machine that has not enrolled with it yet can&apos;t use it. A machine that already enrolled keeps its sign-in.</p>,
      confirmLabel: "Revoke token",
      destructive: true,
    });
    if (!confirmed) return;
    setRevoking(enrollment.id);
    try {
      await client.authDeviceEnrollmentRevoke({ params: { id: enrollment.id }, body: {} });
      if (created?.id === enrollment.id) setCreated(null);
      toast(`Revoked the enrollment token for ${enrollment.workerLabel}`);
    } catch (cause) {
      toast.error("Could not revoke the token", apiErrorMessage(cause, "Try again."));
    } finally {
      setRevoking(null);
      await queryClient.invalidateQueries({ queryKey: ENROLLMENTS_QUERY_KEY });
    }
  };

  if (inDesktop)
    return (
      <BrowserOnlyNote path={`${APP_ROUTE_PATHS.settingsWorkers}#enrollment`}>
        Enrollment tokens are made in your browser: they need your browser session, which the desktop app doesn&apos;t use.
      </BrowserOnlyNote>
    );

  return (
    <div className="min-w-0 space-y-4">
      {dialog}
      {created ? (
        <ShownOnce created={created} installCommand={installCommand} names={names} onDone={onDone ?? (() => setCreated(null))} />
      ) : (
        <form
          className="min-w-0 space-y-4"
          aria-label="Create an enrollment token"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <div className="min-w-0 space-y-1.5">
            <Label htmlFor={`${fieldId}-label`}>{team ? "Name" : "Worker label"}</Label>
            <Input
              id={`${fieldId}-label`}
              value={label}
              autoComplete="off"
              spellCheck={false}
              autoCapitalize="off"
              maxLength={63}
              placeholder="gpu-server"
              className="font-mono sm:max-w-xs"
              disabled={busy}
              aria-invalid={showProblem && !!problem ? true : undefined}
              aria-describedby={`${fieldId}-label-note`}
              onChange={(event) => setLabel(event.target.value)}
              onBlur={() => trimmed && setShowProblem(true)}
            />
            <p id={`${fieldId}-label-note`} className={(showProblem && problem) || blocked ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
              {showProblem && problem
                ? problem
                : blocked
                  ? `${trimmed} is a worker with a workspace: a remote can't take its label over. Choose another label for the remote.`
                  : taken
                    ? `${trimmed} is one of ${team ? `${team.name}'s` : "your"} ${taken.remote ? "remotes" : "workers"} already: the enrolled machine takes the label over once that one is offline.`
                    : team
                      ? null
                      : "The token connects only this label."}
            </p>
          </div>
          {workerOnly ? (
            <p className="text-xs text-muted-foreground">
              {team ? `Everyone in ${team.name} can do on this machine what its user account can, so use one that holds nothing of your own. They could also run up each other's model costs, or commit in each other's name.` : WORKER_ACCESS_DESCRIPTION}
            </p>
          ) : (
            <fieldset className="min-w-0 space-y-2">
              <legend className="mb-1.5 text-sm font-medium">The machine connects as</legend>
              <RadioGroup value={kind} onValueChange={(value) => setKind(value as Kind)} disabled={busy} className={cn("grid min-w-0 gap-2", !compact && "sm:grid-cols-2")}>
                {ACCESS_CHOICES.map((choice) => (
                  <label
                    key={choice.value}
                    htmlFor={`${fieldId}-${choice.value}`}
                    className={cn(
                      "flex min-w-0 cursor-pointer items-start gap-3 rounded-lg border bg-background p-3 transition-colors hover:border-foreground/30",
                      kind === choice.value && "border-primary bg-primary/5 ring-1 ring-primary/40",
                    )}
                  >
                    <RadioGroupItem id={`${fieldId}-${choice.value}`} value={choice.value} className="mt-0.5" />
                    <span className="min-w-0 space-y-0.5">
                      <span className="block text-sm font-medium">{choice.title}</span>
                      <span className="block text-xs text-muted-foreground">{secretsOffered && choice.withSecrets ? choice.withSecrets : choice.description}</span>
                    </span>
                  </label>
                ))}
              </RadioGroup>
              {kind === "remote" && secretsOffered ? (
                <div className="flex min-w-0 items-start gap-3 pt-1">
                  <Checkbox
                    id={`${fieldId}-secrets`}
                    checked={secrets}
                    disabled={busy}
                    aria-describedby={`${fieldId}-secrets-note`}
                    className="mt-0.5"
                    onCheckedChange={(value) => setSecrets(value === true)}
                  />
                  <span className="min-w-0 space-y-0.5">
                    <label htmlFor={`${fieldId}-secrets`} className="block text-sm font-medium">
                      With your secrets
                    </label>
                    <span id={`${fieldId}-secrets-note`} className="block text-xs text-muted-foreground">
                      For a container or cloud remote that builds with your variables and git access: its commands get your environment variables and secret
                      files, your projects&apos; variables and git access, never your account.
                    </span>
                  </span>
                </div>
              ) : null}
            </fieldset>
          )}
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" className={TOUCH_BUTTON} disabled={busy}>
              {busy ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <Plus aria-hidden className="size-4" />}
              {team ? "Get the commands" : "Create token"}
            </Button>
            {team ? null : <p className="text-xs text-muted-foreground">It works once, for one hour, and is shown only once.</p>}
          </div>
        </form>
      )}

      {query.isError && !enrollments ? (
        <ErrorState message={apiErrorMessage(query.error, "Failed to load enrollment tokens.")} onRetry={() => void query.refetch()} />
      ) : query.isLoading ? (
        <LoadingState label="Loading enrollment tokens…" />
      ) : open.length ? (
        <div className="min-w-0 space-y-2">
          <p className="text-sm font-medium">{team ? "Waiting to connect" : "Open tokens"}</p>
          <ul aria-label="Open enrollment tokens" className="min-w-0 divide-y overflow-hidden rounded-lg border bg-card">
            {open.map((enrollment) => (
              <OpenEnrollment key={enrollment.id} enrollment={enrollment} now={now} busy={revoking === enrollment.id} onRevoke={() => void revoke(enrollment)} />
            ))}
          </ul>
        </div>
      ) : null}

      {!compact && !team && used.length ? (
        <div className="min-w-0 space-y-2">
          <p className="text-sm font-medium">Used in the last day</p>
          <ul aria-label="Enrollment tokens used in the last day" className="min-w-0 divide-y overflow-hidden rounded-lg border bg-card">
            {used.map((enrollment) => (
              <li key={enrollment.id} className="flex min-h-12 min-w-0 items-center gap-3 px-3 py-2">
                <ShieldCheck aria-hidden className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span className="min-w-0 flex-1 truncate text-sm">
                  <code className="font-mono">{enrollment.workerLabel}</code>
                  <span className="text-muted-foreground">
                    {" "}
                    · {accessWord(enrollment.access)} · enrolled {enrollment.deviceName ? <>by {enrollment.deviceName} </> : null}
                    {formatRelativeTime(enrollment.usedAt, now)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">To disconnect a machine that enrolled, revoke its sign-in under Settings → CLI &amp; API → Authorized devices.</p>
        </div>
      ) : null}
    </div>
  );
}
