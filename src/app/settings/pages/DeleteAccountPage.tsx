/**
 * Settings → Delete account: what deleting the account does (its
 * projects, running conversations, teams, a cancelled plan's rest and its
 * sign-in at r5d's broker), what must change first (a plan that still renews,
 * the installation's only administrator), and the deletion. Where the
 * installation offers Open LLM Router, it says that the person's account
 * there isn't deleted: a separate service's.
 *
 * The confirmation names the account and asks for its handle. Then the page
 * repeats the deletion's request while it answers `continuing` (conversations
 * stopping, projects being deleted), and leaves for the provider's sign-out
 * when the broker couldn't forget the person, else for /account-deleted, with
 * what to say there in sessionStorage.
 */
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "@richie-router/react";
import { Loader2 } from "lucide-react";
import { api, expectSignOut } from "@/api/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { countTogether } from "@/app/chat-counts";
import { Callout } from "@/app/onboarding/onboarding-ui";
import { formatBillingDate, planName } from "@/app/billing/billing-format";
import { offersPlans } from "@/app/billing/plan-offers";
import { AppLink } from "@/app/teams/team-ui";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { AccountDeletionError, authClient } from "@/platform-lib/auth-client";
import { askForRecentSignIn, isRecentSignInRefusal, useRecentSignInGuard, useResumeAfterRecentSignIn } from "@/app/recent-sign-in";
import { clearStoredThemePreference } from "@/platform-lib/theme";
import { cn } from "@/lib/utils";
import { useHeld } from "@/hooks/use-held";
import { ACCOUNT_DELETED_PATH, ACCOUNT_DELETED_STORAGE_KEY, type AccountDeletionResult, type AccountDeletionView } from "../../../../shared/account-deletion";
import { teamBillingPath, teamWorkersPath } from "../../../../shared/teams";
import { EmptyState, ErrorState, LoadingState, SettingsCard, SettingsPage, SettingsSection, TOUCH_BUTTON, useReturnFocus } from "../settings-ui";
import { PRODUCT_NAME } from "@/app/product-name";

type AccountDeletionResultDeleted = Extract<AccountDeletionResult, { status: "deleted" }>;

const METHOD_LABELS: Record<string, string> = { google: "Google", apple: "Apple", github: "GitHub" };
/** How many requests one deletion makes before it stops and says what is left: each runs for up to a minute. */
const MAX_STEPS = 40;

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
const sameHandle = (typed: string, handle: string) => typed.trim().replace(/^@/, "").toLowerCase() === handle.toLowerCase();

/** One line of what goes with the account: a label and what happens. */
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <li className="grid gap-1 py-3 first:pt-0 last:pb-0 sm:grid-cols-[10rem_1fr] sm:gap-4">
      <span className="text-sm font-medium">{label}</span>
      <div className="min-w-0 space-y-1 text-sm text-muted-foreground">{children}</div>
    </li>
  );
}

function teamLine(team: AccountDeletionView["teams"][number]) {
  if (team.outcome === "deleted") return <>deleted with your account: you're its only member.</>;
  if (team.outcome === "admin_promoted") {
    const heir = team.promoted?.handle ? `@${team.promoted.handle}` : (team.promoted?.name ?? "Its longest-standing member");
    return <>{heir} becomes its admin.</>;
  }
  return <>you leave it.</>;
}

/** Machines' names, the first few of them in full. */
const names = (labels: string[]) => (labels.length <= 5 ? labels.join(", ") : `${labels.slice(0, 4).join(", ")} and ${labels.length - 4} more`);

/** The files kept on the account's workers and remotes: a connected one deletes them, another keeps them. */
function WorkersRow({ machines }: { machines: AccountDeletionView["machines"] }) {
  const cleared = machines.filter((machine) => machine.files === "deleted").map((machine) => machine.label);
  const offline = machines.filter((machine) => !machine.connected).map((machine) => machine.label);
  const outdated = machines.filter((machine) => machine.connected && machine.files === "stay").map((machine) => machine.label);
  return (
    <Row label="Workers">
      {cleared.length ? (
        <p>
          The files {PRODUCT_NAME} keeps on <span className="text-foreground">{names(cleared)}</span> are deleted.
        </p>
      ) : null}
      {offline.length ? (
        <p>
          <span className="text-foreground">{names(offline)}</span> {offline.length === 1 ? "is" : "are"} offline, so the files {PRODUCT_NAME} keeps there stay.
          Connect {offline.length === 1 ? "it" : "them"} first to delete them too.
        </p>
      ) : null}
      {outdated.length ? (
        <p>
          <span className="text-foreground">{names(outdated)}</span> {outdated.length === 1 ? "runs a version" : "run versions"} that can't delete the files{" "}
          {PRODUCT_NAME} keeps there. Update {outdated.length === 1 ? "it" : "them"} first, or they stay.
        </p>
      ) : null}
    </Row>
  );
}

/** Open LLM Router: a separate service whose account the deletion leaves alone. Shown where the installation
 * offers it, without asking the router anything. */
function RouterRow() {
  return (
    <Row label="Open LLM Router">
      <p>If you have an Open LLM Router account, it isn't deleted: Open LLM Router is a separate service with its own account.</p>
    </Row>
  );
}

/** What deleting the account does, from the server's view of it. */
function WhatGoes({ view }: { view: AccountDeletionView }) {
  const { projects, conversations, teams, machines, endingPlan, signIn, routerOffered } = view;
  return (
    <SettingsCard>
      <ul className="divide-y">
        <Row label="Projects">
          {projects.length ? (
            <>
              <p>
                {projects.length === 1 ? "1 project, with its" : `${projects.length} projects, each with its`} branches, chats, files and
                history at {PRODUCT_NAME}: <span className="text-foreground">{projects.map((project) => project.slug).join(", ")}</span>.
              </p>
              <p>Your repositories on your git hosts aren't touched.</p>
            </>
          ) : (
            <p>None.</p>
          )}
        </Row>
        <Row label="Chats">
          <p>{conversations.total ? `${countTogether(conversations.total)}, in your projects and your workspace.` : "None."}</p>
          {conversations.runningTotal ? <p>Still running, so stopped first:</p> : null}
          {conversations.running.length ? (
            <ul className="list-disc space-y-0.5 pl-5">
              {conversations.running.map((conversation) => (
                <li key={conversation.id} className="break-words">
                  {conversation.path ? (
                    <a href={conversation.path} className="text-foreground underline-offset-4 hover:underline">
                      {conversation.name ?? "Untitled chat"}
                    </a>
                  ) : (
                    (conversation.name ?? "Untitled chat")
                  )}
                </li>
              ))}
              {conversations.runningTotal > conversations.running.length ? <li>and {conversations.runningTotal - conversations.running.length} more</li> : null}
            </ul>
          ) : null}
        </Row>
        {teams.length ? (
          <Row label="Teams">
            <ul className="space-y-0.5">
              {teams.map((team) => (
                <li key={team.slug}>
                  <span className="text-foreground">{team.name}</span>: {teamLine(team)}
                </li>
              ))}
            </ul>
          </Row>
        ) : null}
        {machines.length ? <WorkersRow machines={machines} /> : null}
        <Row label="Everything else">
          <p>
            Your workspace's files, instructions and skills, secrets, model connections, MCP servers, the enrollments of your workers and browsers,
            and your signed-in devices and API keys.
          </p>
        </Row>
        {signIn ? (
          <Row label="Sign-in">
            <p>
              {signIn.host} forgets your sign-in{signIn.method && METHOD_LABELS[signIn.method] ? ` with ${METHOD_LABELS[signIn.method]}` : ""}, and any
              method you linked to it, so you can sign up with it again or connect it to another {PRODUCT_NAME} account.
            </p>
          </Row>
        ) : null}
        {routerOffered ? <RouterRow /> : null}
        {endingPlan ? (
          <Row label="Plan">
            <p>
              Your {planName(endingPlan.plan)} plan is cancelled
              {endingPlan.endsAt ? ` and runs until ${formatBillingDate(endingPlan.endsAt)}` : ""}: deleting your account now gives up the rest of it,
              without a refund.
            </p>
          </Row>
        ) : null}
      </ul>
    </SettingsCard>
  );
}

/** What must change before the account can be deleted. */
function Blockers({ blockers }: { blockers: AccountDeletionView["blockers"] }) {
  if (!blockers.length) return null;
  return (
    <Callout tone="error" role="alert" title="Your account can't be deleted yet">
      <ul className="space-y-2">
        {blockers.map((blocker) =>
          blocker.code === "plan_renews" ? (
            <li key={blocker.code}>
              Your {blocker.plan ? `${planName(blocker.plan)} plan` : "plan"} renews{blocker.renewsAt ? ` on ${formatBillingDate(blocker.renewsAt)}` : ""}. Cancel it{" "}
              {offersPlans ? (
                <>
                  in{" "}
                  <Link to={APP_ROUTE_PATHS.settingsBilling} className="font-medium text-foreground underline underline-offset-4">
                    Billing
                  </Link>
                </>
              ) : (
                "on the web"
              )}{" "}
              first: deleting your account doesn't cancel it.
            </li>
          ) : blocker.code === "team_plan_renews" ? (
            <li key={`${blocker.code}:${blocker.team.slug}`}>
              {blocker.team.name}'s Team plan renews{blocker.renewsAt ? ` on ${formatBillingDate(blocker.renewsAt)}` : ""}, and the team goes with your account. Cancel it{" "}
              {offersPlans ? (
                <>
                  on the team's{" "}
                  <AppLink href={teamBillingPath(blocker.team.slug)} className="font-medium text-foreground underline underline-offset-4">
                    Billing tab
                  </AppLink>
                </>
              ) : (
                "on the web"
              )}{" "}
              first: deleting your account doesn't cancel it.
            </li>
          ) : blocker.code === "team_projects" ? (
            <li key={`${blocker.code}:${blocker.team.slug}`}>
              {blocker.team.name} has projects of its own, and the team goes with your account. Delete them on the team's{" "}
              <AppLink href={teamWorkersPath(blocker.team.slug)} className="font-medium text-foreground underline underline-offset-4">
                Workers tab
              </AppLink>{" "}
              first.
            </li>
          ) : (
            <li key={blocker.code}>{blocker.message}</li>
          ),
        )}
      </ul>
    </Callout>
  );
}

type Progress = { state: "idle" } | { state: "deleting"; message: string } | { state: "failed"; message: string };

/** Whether this browser still has a session: after a lost answer, whether the deletion went through. */
async function signedOut() {
  try {
    return (await fetch("/api/auth/session", { credentials: "same-origin" })).status === 401;
  } catch {
    return false;
  }
}

/** Leaves for the deleted page, or the provider's sign-out first, with what the page says. */
function leave(result: Pick<AccountDeletionResultDeleted, "handle" | "signIn" | "filesStayOn" | "endSession"> & { routerOffered: boolean }) {
  clearStoredThemePreference();
  const { handle, signIn, filesStayOn, routerOffered } = result;
  sessionStorage.setItem(ACCOUNT_DELETED_STORAGE_KEY, JSON.stringify({ handle, signIn, filesStayOn, routerOffered }));
  window.location.replace(result.endSession ?? ACCOUNT_DELETED_PATH);
}

/** The confirmation, then the deletion's requests until the account is gone. */
function DeleteAccountDialog({ view, open, onOpenChange, onFailed }: { view: AccountDeletionView; open: boolean; onOpenChange: (open: boolean) => void; onFailed: () => void }) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const returnFocus = useReturnFocus();
  const [typed, setTyped] = useState("");
  const [progress, setProgress] = useState<Progress>({ state: "idle" });
  const deleting = progress.state === "deleting";
  const confirmed = sameHandle(typed, view.handle);

  useEffect(() => {
    if (!open) {
      setTyped("");
      setProgress({ state: "idle" });
    }
  }, [open]);

  const run = async () => {
    // The server checks the confirmation too: what the person typed, sent with every step.
    const handle = typed.trim();
    // The first request does what it can in its time: say what that is (later answers say what is left).
    const clears = view.machines.some((machine) => machine.files === "deleted");
    const first = view.conversations.runningTotal
      ? "Stopping your running agents…"
      : clears
        ? "Deleting the files on your workers…"
        : view.projects.length
          ? "Deleting your projects…"
          : "Deleting your account…";
    setProgress({ state: "deleting", message: first });
    // Requests still in flight get 401 once the account is gone: the page leaves on its own.
    expectSignOut(true);
    try {
      for (let step = 0; step < MAX_STEPS; step++) {
        const result = await authClient.deleteAccount(handle);
        if (result.status === "deleted") return leave({ ...result, routerOffered: view.routerOffered });
        setProgress({ state: "deleting", message: result.message });
        if (result.step === "stopping") await new Promise((resolve) => setTimeout(resolve, 1500));
      }
      throw new AccountDeletionError(0, "Deleting your account didn't finish. Delete it again to continue where it stopped.");
    } catch (error) {
      // Refused for want of a recent sign-in (its 2 hours ran out meanwhile): "Confirm it's you", and back here the
      // confirmation opens again. Nothing was deleted by the refused step.
      if (error instanceof AccountDeletionError && isRecentSignInRefusal(error.code)) {
        expectSignOut(false);
        setProgress({ state: "idle" });
        onOpenChange(false);
        askForRecentSignIn({ what: "delete your account", resume: "delete-account" });
        return;
      }
      // An answer that got lost (a timeout, a dropped connection, the session already gone) may have come after the
      // account was deleted: a browser without a session is a deleted account's.
      const definite = error instanceof AccountDeletionError && error.status >= 400 && error.status < 500 && error.status !== 401;
      if (!definite && (await signedOut())) {
        const filesStayOn = view.machines.filter((machine) => machine.files === "stay").map((machine) => machine.label);
        return leave({ handle: view.handle, signIn: null, filesStayOn, routerOffered: view.routerOffered });
      }
      expectSignOut(false);
      setProgress({ state: "failed", message: error instanceof Error && error.message ? error.message : "Your account couldn't be deleted. Try again." });
      onFailed();
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (confirmed && !deleting) void run();
  };

  // What was confirmed, while it is deleted: the page reads what is left when its window gets the focus again.
  const goes = useHeld(view, deleting);
  const counts = [
    goes.projects.length ? plural(goes.projects.length, "project") : null,
    goes.conversations.total ? countTogether(goes.conversations.total) : null,
  ].filter((count): count is string => Boolean(count));
  const clearedMachines = goes.machines.filter((machine) => machine.files === "deleted").map((machine) => machine.label);
  const soloTeams = goes.teams.filter((team) => team.outcome === "deleted").map((team) => team.name);

  return (
    <AlertDialog open={open} onOpenChange={(next) => !deleting && onOpenChange(next)}>
      <AlertDialogContent
        onOpenAutoFocus={(event) => {
          returnFocus.onOpenAutoFocus();
          event.preventDefault();
          inputRef.current?.focus();
        }}
        onCloseAutoFocus={returnFocus.onCloseAutoFocus}
      >
        <form onSubmit={submit} className="space-y-4">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete @{view.handle}?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm text-muted-foreground">
                <p>
                  This deletes your account and everything in it{counts.length ? `: ${counts.join(", ")}` : ""}.
                  {goes.conversations.runningTotal ? " Running agents are stopped first." : ""} It can't be undone.
                </p>
                {clearedMachines.length ? <p>It also deletes the files {PRODUCT_NAME} keeps on {names(clearedMachines)}.</p> : null}
                {soloTeams.length ? (
                  <p>
                    {soloTeams.length === 1 ? `The team ${soloTeams[0]} goes with it: you're its only member.` : `The teams ${soloTeams.join(", ")} go with it: you're their only member.`}
                  </p>
                ) : null}
                {view.routerOffered ? <p>If you have an Open LLM Router account, it stays: that's a separate service.</p> : null}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2">
            <Label htmlFor={inputId}>
              Type <span className="font-mono">{view.handle}</span> to confirm
            </Label>
            <Input
              ref={inputRef}
              id={inputId}
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              disabled={deleting}
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              className="min-h-11 md:min-h-9"
            />
          </div>
          {progress.state === "deleting" ? (
            <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 aria-hidden className="size-4 animate-spin" />
              {progress.message}
            </p>
          ) : progress.state === "failed" ? (
            <p role="alert" className="text-sm text-destructive">
              {progress.message}
            </p>
          ) : null}
          <AlertDialogFooter>
            <Button type="button" variant="outline" className={TOUCH_BUTTON} disabled={deleting} onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="destructive" className={TOUCH_BUTTON} disabled={!confirmed || deleting}>
              {deleting ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
              Delete account
            </Button>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function DeleteAccountPage() {
  const settings = api.getSettings.useQuery({ queryKey: ["getSettings"], queryData: {} });
  const offered = settings.data?.status === 200 ? settings.data.payload.installation.selfDeletion : null;
  // Read again whenever the page opens: workers connect and agents start meanwhile.
  const query = api.getAccountDeletion.useQuery({ queryKey: ["getAccountDeletion"], queryData: {}, staleTime: 0, refetchOnWindowFocus: true, enabled: offered === true });
  const [open, setOpen] = useState(false);
  const view = query.data?.status === 200 ? query.data.payload : null;
  const blocked = !view || view.blockers.length > 0;
  // Deleting the account takes a recent sign-in: "Confirm it's you" first, and back here the confirmation opens.
  const guard = useRecentSignInGuard();
  const start = () => {
    if (guard({ what: "delete your account", resume: "delete-account" })) setOpen(true);
  };
  useResumeAfterRecentSignIn(view && !blocked ? "delete-account" : null, () => setOpen(true));

  // Only someone who opens the address: no list has the page then.
  if (offered === false)
    return (
      <SettingsPage title="Delete account">
        <EmptyState>Only an administrator can delete accounts here.</EmptyState>
      </SettingsPage>
    );
  return (
    <SettingsPage
      title="Delete account"
      description="Delete your account and everything in it, at once. This can't be undone."
      docs={{ page: "get-started/sign-in", anchor: "deleting-your-account" }}
    >
      {query.isError || settings.isError ? (
        <ErrorState message="Could not load what deleting your account would delete." onRetry={() => void (settings.isError ? settings : query).refetch()} />
      ) : !view ? (
        <LoadingState label="Loading your account…" />
      ) : (
        <>
          <Blockers blockers={view.blockers} />
          <SettingsSection title="What is deleted" description="Everything in your account goes with it.">
            <WhatGoes view={view} />
          </SettingsSection>
          <SettingsSection title="Delete your account">
            <div>
              <Button type="button" variant="destructive" className={cn(TOUCH_BUTTON)} disabled={blocked} onClick={start}>
                Delete account…
              </Button>
            </div>
          </SettingsSection>
          <DeleteAccountDialog view={view} open={open} onOpenChange={setOpen} onFailed={() => void query.refetch()} />
        </>
      )}
    </SettingsPage>
  );
}
