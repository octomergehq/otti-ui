/**
 * The approval of a machine's sign-in: which machine and client ask,
 * the code, what the sign-in may do (Browser, Remote, r5dctl, Full access,
 * preselected from what the client asked for and changeable), and Approve or
 * Deny. The sign-in approval page (`/auth`) shows it for a code typed or
 * followed there; the pages that show a machine's `auth` command show it in
 * place for the sign-in that command started, where approving takes
 * picking the terminal's code from three.
 *
 * A device code is a phishing target: whoever starts a sign-in can send its
 * code to someone else and request any access. So the panel says to approve
 * only a code your own terminal shows, never preselects more than the client
 * asked for, and makes Full access look as weighty as it is.
 *
 * A machine that already holds a sign-in of yours sends it along: approving
 * then adds the chosen access to that sign-in (`upgrade`), so the machine's
 * other r5d clients keep working. Only Settings takes access away.
 *
 * `layout="compact"` is the same panel for a dialog that follows a paired
 * command (the worker menu's "Add a worker or remote"): what the client
 * asks for in one line, the codes, Approve and Deny, with the access choices
 * behind "Change access". It grants exactly what the full panel grants
 * untouched, warns the same way about Full access, and says the same about
 * an upgrade and an old client.
 *
 * Octomerge Connect (`otti-connect`) asks to connect a computer
 * as an agent host: the panel says so, and what it can't do, instead of the
 * usual "asks to sign in". Its sign-in is an agent host's and nothing more, so
 * the panel offers no access choices and approves Agent host alone, as the
 * server grants it whatever an approval names; once approved, it points to
 * Settings → Your agents. A server whose database doesn't take what
 * the client asked for yet (Agent host before its contract step) refuses the
 * approval, so the panel says so and offers only Deny, never other access.
 *
 * The desktop app (`otti-desktop`) asks for Full access to
 * run its computer's worker and browser and show the chats: the panel says so
 * in those words, preselects Full access and keeps the choices, since the
 * desktop does what it can with less. It may ask for its coding agents'
 * sign-in too (`agents`): the panel names that as a second thing, ticked,
 * which the person can leave out.
 */
import { useEffect, useId, useState, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import {
  AGENT_HOST_CLIENT,
  clientRequestedScopes,
  CREDENTIAL_CLIENT_LABELS,
  CREDENTIAL_SCOPE_LABELS,
  credentialAllows,
  describeCredentialScopes,
  isAgentHostClient,
  isAppClient,
  isDesktopClient,
  normalizeCredentialScopes,
  type CredentialClient,
  type CredentialScope,
} from "@ricsam/r5d-api/credential-scopes";
import { type client } from "@/api/client";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import {
  accessSelection,
  CredentialAccessChoices,
  resolveAccess,
  sameAccess,
  useGrantableScopes,
  useKnownGrantableScopes,
  type AccessSelection,
} from "@/app/components/CredentialAccessChoices";
import { formatShortDate } from "@/app/settings/developer/credential-usage";
import { formatDateTime, formatRelativeTime } from "@/app/settings/settings-ui";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { apiErrorCode, apiErrorMessage } from "@/api/api-error";
import { cn } from "@/lib/utils";
import { PRODUCT_NAME } from "@/app/product-name";
import { askForRecentSignIn, isRecentSignInRefusal, RecentSignInNotice, useRecentSignIn } from "@/app/recent-sign-in";

export type DeviceSignInUpgrade = NonNullable<Awaited<ReturnType<typeof client.authDeviceVerify>>["payload"]["upgrade"]>;

/** What the panel shows of a sign-in, from `/auth`'s verify or a page's pairing. */
export type DeviceSignInRequest = {
  deviceName: string;
  /** Null from a client that predates scopes. */
  client: CredentialClient | null;
  requestedScopes: CredentialScope[] | null;
  /** The machine's sign-in of yours this one adds to. */
  upgrade: DeviceSignInUpgrade | null;
};

export type DeviceSignInDecision =
  /** `agents`: what became of the coding agents' sign-in that the desktop app asked for with its own. */
  | { kind: "approved"; scopes: CredentialScope[]; agents?: "approved" | "left-out" | "failed" }
  | { kind: "denied" }
  /** The server refused it: a code other than the machine's was picked. */
  | { kind: "refused"; message: string };

/** Who asks, as a sentence starts: "The command-line tool", "A worker", "A remote", "A browser", "The desktop app", a
 * phone app as "<product> for iPhone", Octomerge Connect by its name. */
const whoAsks = ({ client, requestedScopes }: Pick<DeviceSignInRequest, "client" | "requestedScopes">): string => {
  if (!client) return "A device";
  const label = CREDENTIAL_CLIENT_LABELS[client];
  if (isAppClient(client)) return `${PRODUCT_NAME} for ${label}`;
  if (isAgentHostClient(client)) return label;
  if (client === "r5d-worker") return requestedScopes?.length && !requestedScopes.includes("full") ? "A remote" : "A worker";
  return `${client === "r5d-browser" ? "A" : "The"} ${label.toLowerCase()}`;
};

/** What one kind of access lets the machine do, in a few words, after "asks for Remote access:". */
const SCOPE_GIST: Record<CredentialScope, string> = {
  browser: "agents use this machine's Chrome, nothing else",
  remote: "agents' commands and file tools, none of your secrets",
  "remote:secrets": "agents' commands and file tools, with your secrets and git access. Not your account",
  agents: "it runs the agents signed in on that computer for your chats, none of your secrets",
  "r5dctl:read": "reading your chats, projects and settings, no changes",
  "r5dctl:write": "reading and changing your chats, projects and settings, and starting agents on your workers",
  full: "everything your account can do, including a workspace where agents run with your secrets",
};

/** "Remote access", "Full access", "Browser, Remote access": the scopes in bold, then "access" unless they say it. */
const accessWords = (scopes: readonly CredentialScope[]) => {
  const words = describeCredentialScopes(scopes);
  return /access$/i.test(words) ? <b>{words}</b> : <><b>{words}</b> access</>;
};

const FULL_WARNING = "Whoever holds this sign-in can do everything you can. A new key, another sign-in or another person still waits for your approval. Choose it only for a machine of your own that you trust.";

/** Who asks is only what the asker says of itself, so a page that is short says this where nobody misses it. */
const ONLY_YOUR_OWN = "Approve it only for a computer of your own that you trust.";

/** What an agent host's sign-in is for, as Octomerge Connect asks it: who asks, what it does, and what it can't. */
function AgentHostAsk({ deviceName }: { deviceName: string }) {
  return (
    <>
      <span className="font-medium text-foreground">{CREDENTIAL_CLIENT_LABELS[AGENT_HOST_CLIENT]}</span> on{" "}
      <span className="break-words font-medium text-foreground">{deviceName}</span> asks to run the coding agents on that computer for your chats. It can do nothing
      else in your account.
    </>
  );
}

/** What the desktop app's sign-in is for, as it asks for Full access: who asks, and what it does with it. */
function DesktopAsk({ deviceName }: { deviceName: string }) {
  return (
    <>
      <span className="font-medium text-foreground">The desktop app</span> on{" "}
      <span className="break-words font-medium text-foreground">{deviceName}</span> asks to sign in. It shows your chats and lets your agents work on that computer.
    </>
  );
}

/** The second thing the desktop app asks for: the coding agents on its computer, which the person can leave out.
 * `warn`: what to approve only on a computer of one's own isn't said below. */
function AgentsToo({ wanted, onChange, disabled, warn }: { wanted: boolean; onChange: (wanted: boolean) => void; disabled: boolean; warn: boolean }) {
  const id = useId();
  return (
    <div className="flex items-start gap-2.5 text-sm">
      <Checkbox id={id} checked={wanted} disabled={disabled} onCheckedChange={(checked) => onChange(checked === true)} aria-describedby={`${id}-detail`} className="mt-0.5" />
      <div className="min-w-0 space-y-0.5">
        <label htmlFor={id} className="font-medium">
          Also connect the coding agents on that computer
        </label>
        <p id={`${id}-detail`} className="text-muted-foreground">
          They run there for your chats, with their own sign-ins, which {PRODUCT_NAME} never sees.
          {warn ? <span className="text-foreground"> {ONLY_YOUR_OWN}</span> : null}
        </p>
      </div>
    </div>
  );
}

/** What a sign-in is about, as the title of the page that asks for its approval. */
export function approvalTitle(client: CredentialClient | null): string {
  if (isDesktopClient(client)) return "Sign in to the desktop app";
  if (isAgentHostClient(client)) return "Connect your agents";
  return "Authorize a device";
}

/** The link that brings the desktop app's window to the front. */
const SHOW_APP_LINK = "otti-desktop://show";

/** What a phone app's sign-in is for: it shows the web app signed in as you, as this browser is, and gets your
 * notifications. */
function PhoneAppAsk({ request }: { request: DeviceSignInRequest }) {
  const { deviceName } = request;
  return (
    <>
      <span className="font-medium text-foreground">{whoAsks(request)}</span> on <span className="break-words font-medium text-foreground">{deviceName}</span> asks
      to sign in as you, as this browser is: it shows your chats and everything else you can do here, and gets your notifications.
    </>
  );
}

/** How long a phone app's sign-in lasts and how it ends. */
function PhoneAppTerms({ upgrade }: { upgrade: boolean }) {
  return (
    <p className="text-sm text-muted-foreground">
      {upgrade ? "The phone has your sign-in already: approving signs its app in again. " : null}
      The app stays signed in while you use it, as this browser does; after 30 days without use it asks you to approve again. Signing out in the app, or
      removing the phone in Settings → Notifications, ends it sooner. The app&apos;s own sign-in only reads, for its notifications.
    </p>
  );
}

/** What the client asked for that this server doesn't grant yet: its approval is refused, so nothing else is offered
 * in its place. Octomerge Connect's Agent host before its contract step. */
function UnavailableNotice({ scopes }: { scopes: readonly CredentialScope[] }) {
  const what = scopes.includes("agents") ? "connecting agent hosts" : describeCredentialScopes(scopes);
  return (
    <div role="alert" className="space-y-1 rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
      <p className="font-medium">This server doesn&apos;t support {what} yet.</p>
      <p className="text-muted-foreground">
        Its database takes {describeCredentialScopes(scopes)} access only once an operator applies its migration, so this sign-in can&apos;t be approved yet. Deny it,
        or let it expire: it can ask again once the server supports it.
      </p>
    </div>
  );
}

/** Where an agent host's agents show once it connects: Settings → Your agents. */
function YourAgentsLink() {
  return (
    <a href={APP_ROUTE_PATHS.settingsAgents} className="font-medium text-foreground underline underline-offset-2">
      Settings → Your agents
    </a>
  );
}

/** The sign-in this machine holds already, which approving adds to. */
function UpgradeNotice({ upgrade }: { upgrade: DeviceSignInUpgrade }) {
  return (
    <div className="space-y-1 rounded-lg border border-sky-500/40 bg-sky-500/5 p-4 text-sm">
      <p className="font-medium">
        This machine already has your sign-in “<span className="break-words">{upgrade.name}</span>”.
      </p>
      <p className="text-muted-foreground">
        It allows {describeCredentialScopes(upgrade.scopes)}.{" "}
        <span title={formatDateTime(upgrade.createdAt)}>{upgrade.type === "api_key" ? "Created" : "Authorized"} {formatShortDate(upgrade.createdAt)}</span>
        {", "}
        {upgrade.lastUsedAt ? <span title={formatDateTime(upgrade.lastUsedAt)}>last used {formatRelativeTime(upgrade.lastUsedAt)}</span> : "never used"}.
      </p>
      <p className="text-muted-foreground">
        Approving adds what you choose below to that sign-in, so the other {PRODUCT_NAME} clients on the machine keep working. To take access away, use Settings → CLI
        &amp; API.
      </p>
    </div>
  );
}

/** The decision, once made: what the machine may do now. */
export function DeviceSignInDecisionMessage({
  decision,
  request,
  fromApp = false,
}: {
  decision: DeviceSignInDecision;
  request: Pick<DeviceSignInRequest, "deviceName" | "upgrade"> & { client?: CredentialClient | null };
  fromApp?: boolean;
}) {
  // Whoever came from the desktop app goes on there. The app's own sign-in brings its window to the front by itself; for
  // its agents' alone the browser asks to open it, after the person's click on Approve. On Linux only when they press the
  // button: an app that wasn't installed from a package has no link there, and a browser may show an error for it.
  const back = fromApp && decision.kind === "approved";
  const opens = back && isAgentHostClient(request.client);
  useEffect(() => {
    if (opens && !/Linux/.test(navigator.userAgent)) window.location.assign(SHOW_APP_LINK);
  }, [opens]);
  if (decision.kind === "refused") {
    return (
      <p role="alert" className="text-sm text-destructive">
        {decision.message}
      </p>
    );
  }
  if (decision.kind === "denied") {
    return (
      <p className="text-sm text-muted-foreground">
        Denied. {request.upgrade ? "The machine's sign-in is unchanged." : `${request.deviceName} is not signed in.`}
      </p>
    );
  }
  // A phone app signs its web view in as the person: what its own sign-in allows says nothing to them.
  if (isAppClient(request.client))
    return (
      <div className="space-y-1 text-sm">
        <p className="text-green-600">Approved. {request.deviceName} is signed in.</p>
        <p className="text-muted-foreground">Return to the app: it finishes signing in by itself.</p>
      </div>
    );
  if (back)
    return (
      <div className="space-y-4 text-sm">
        <div className="space-y-1">
          <p className="text-green-600">Approved. Go on in the desktop app.</p>
          {decision.kind === "approved" && decision.agents === "failed" ? <p>Your coding agents weren&apos;t connected. The app asks for them again.</p> : null}
        </div>
        <Button asChild>
          <a href={SHOW_APP_LINK}>Open {PRODUCT_NAME}</a>
        </Button>
      </div>
    );
  return (
    <div className="space-y-1 text-sm">
      <p className="text-green-600">
        {request.upgrade ? `Approved. The sign-in “${request.upgrade.name}” now allows` : `Approved. ${request.deviceName} is signed in with`}{" "}
        {describeCredentialScopes(decision.scopes)}.
      </p>
      <p className="text-muted-foreground">
        {isDesktopClient(request.client) ? (
          "Return to the desktop app: it finishes signing in by itself."
        ) : isAgentHostClient(request.client) ? (
          <>
            Return to the computer: {CREDENTIAL_CLIENT_LABELS[AGENT_HOST_CLIENT]} finishes connecting there by itself, and its agents then show in <YourAgentsLink />.
          </>
        ) : (
          `Return to the machine: it finishes signing in by itself.${request.upgrade ? ` Its other ${PRODUCT_NAME} clients keep working.` : ""}`
        )}
      </p>
    </div>
  );
}

/**
 * One sign-in to approve. `code` is how the panel shows the code: as it was
 * entered on `/auth`, or the three to pick from on a pairing page; `ready`
 * says whether approving is possible yet (a code picked), and `readyHint`
 * what is missing. `approve` and `deny` send the decision and throw what the
 * server answered; `approve` may come back refused. Give the panel a new
 * `key` for another sign-in. `layout`: `compact` in a connect dialog, with
 * `note` beside its buttons. `resume`: what the page finishes once the person
 * is back from confirming it's them (src/app/recent-sign-in.tsx). `fromApp`:
 * the desktop app opened the page, and gets the person back once it's approved.
 * `agents`: it asks for its coding agents' sign-in too, which `approve` and
 * `deny` decide with its own.
 */
export function DeviceApprovalPanel({
  request,
  code,
  ready = true,
  readyHint,
  approve,
  deny,
  onDecided,
  layout = "full",
  note,
  resume,
  fromApp = false,
  agents = null,
}: {
  request: DeviceSignInRequest;
  code: ReactNode;
  ready?: boolean;
  readyHint?: ReactNode;
  approve: (scopes: CredentialScope[]) => Promise<DeviceSignInDecision>;
  deny: () => Promise<void>;
  onDecided?: (decision: DeviceSignInDecision) => void;
  layout?: "full" | "compact";
  note?: ReactNode;
  resume?: string;
  fromApp?: boolean;
  agents?: { wanted: boolean; onChange: (wanted: boolean) => void } | null;
}) {
  // What the client asked for; a client too old to say gets Full access, as before.
  const [selection, setSelection] = useState<AccessSelection>(() => accessSelection(request.requestedScopes ?? ["full"]));
  const [deciding, setDeciding] = useState<"approve" | "deny" | null>(null);
  const [decision, setDecision] = useState<DeviceSignInDecision | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  // The access choices, one step away: the compact layout's behind "Change access", the desktop app's behind "Give it
  // less access".
  const [choosing, setChoosing] = useState(false);
  // What this server grants: Remote with secrets and Agent host only once its database takes them. What the client
  // asked for stays offered while the settings load: the server checks it again when the sign-in is approved.
  const grantable = useGrantableScopes();
  const known = useKnownGrantableScopes();
  const offered = [...grantable, ...(request.requestedScopes ?? [])];
  const agentHost = isAgentHostClient(request.client);
  // A phone app's sign-in signs its web view in as the person: the panel says so, and offers no access to choose.
  const phoneApp = isAppClient(request.client);
  // The desktop app asking for Full access, as it does: the panel says what it does with it.
  const desktopFull = isDesktopClient(request.client) && (request.requestedScopes ?? []).includes("full");
  // Its first sign-in on a computer says what that means and asks for it as a whole; the choices are one step away.
  const quiet = desktopFull && layout === "full" && !request.upgrade && !choosing;
  // What the client asked for that this server doesn't grant yet (Octomerge Connect's Agent host before its contract step):
  // the server refuses the approval, so the panel says so instead of offering other access.
  const unavailable = known ? normalizeCredentialScopes(request.requestedScopes ?? []).filter((scope) => !known.includes(scope)) : [];

  const floor = request.upgrade?.scopes ?? null;
  // Approving gives the client access to the account, so the person confirms it's them first ("Confirm it's you"), where
  // signing in again confirms it beforehand; Deny never needs it.
  const { recent } = useRecentSignIn();
  // What approving grants, with what the machine's sign-in allows already. An agent host's sign-in is Agent host
  // alone, whatever the choices hold: the server grants nothing else to Octomerge Connect.
  const granted = agentHost ? clientRequestedScopes(AGENT_HOST_CLIENT) : resolveAccess(selection, { floor, offered, requested: request.requestedScopes }).scopes;
  const added = normalizeCredentialScopes(granted.filter((scope) => !floor || !credentialAllows(floor, scope)));
  const grantsFull = added.includes("full");

  const decide = async (next: "approve" | "deny") => {
    if (deciding) return;
    if (next === "approve" && (!granted.length || !ready || unavailable.length)) return;
    setErrorMessage(null);
    setDeciding(next);
    try {
      let made: DeviceSignInDecision;
      if (next === "approve") made = await approve(granted);
      else {
        await deny();
        made = { kind: "denied" };
      }
      setDecision(made);
      onDecided?.(made);
    } catch (error) {
      if (next === "approve" && isRecentSignInRefusal(apiErrorCode(error))) askForRecentSignIn({ what: "approve this sign-in", ...(resume ? { resume } : {}) });
      else setErrorMessage(apiErrorMessage(error, "This authorization request is no longer available."));
    } finally {
      setDeciding(null);
    }
  };

  if (decision) return <DeviceSignInDecisionMessage decision={decision} request={request} fromApp={fromApp} />;

  // What approving grants, in words: the same summary as the full layout's.
  const grantSummary = !granted.length ? (
    "Choose at least one."
  ) : request.upgrade && !added.length ? (
    <>
      Adds nothing: the sign-in allows <span className="font-medium">{describeCredentialScopes(granted)}</span> already.
    </>
  ) : request.upgrade ? (
    <>
      Adds <span className="font-medium">{describeCredentialScopes(added)}</span>.
      {sameAccess(added, granted) ? null : <> The sign-in will allow {describeCredentialScopes(granted)}.</>}
    </>
  ) : (
    <>
      The sign-in will allow <span className="font-medium">{describeCredentialScopes(granted)}</span>.
    </>
  );
  const accessChoices = (
    <CredentialAccessChoices
      legend="What this sign-in may do"
      selection={selection}
      onChange={setSelection}
      floor={floor}
      offered={offered}
      requested={request.requestedScopes}
      disabled={deciding !== null}
      fullWarning={FULL_WARNING}
    />
  );
  const buttons = (
    <>
      {/* A sign-in this server can't approve yet offers Deny alone. */}
      {unavailable.length ? null : (
        <Button
          size={layout === "compact" ? "sm" : "default"}
          onClick={() => void decide("approve")}
          disabled={deciding !== null || !granted.length || !ready || !recent}
          title={!ready && typeof readyHint === "string" ? readyHint : undefined}
          className={cn(grantsFull && !quiet && "bg-amber-600 text-white hover:bg-amber-700 dark:bg-amber-600 dark:hover:bg-amber-700")}
        >
          {deciding === "approve" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {grantsFull && !quiet ? "Approve Full access" : "Approve"}
        </Button>
      )}
      <Button size={layout === "compact" ? "sm" : "default"} variant="outline" onClick={() => void decide("deny")} disabled={deciding !== null}>
        {deciding === "deny" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
        Deny
      </Button>
    </>
  );
  const error = errorMessage ? (
    <p role="alert" className="text-sm text-destructive">
      {errorMessage}
    </p>
  ) : null;
  const unavailableNotice = unavailable.length ? <UnavailableNotice scopes={unavailable} /> : null;
  // While the session's sign-in isn't recent, the panel asks for a new one before Approve.
  const signInNotice = unavailableNotice ? null : <RecentSignInNotice what="approve this sign-in" {...(resume ? { resume } : {})} />;

  if (layout === "compact") {
    const asked = normalizeCredentialScopes(request.requestedScopes ?? ["full"]);
    const gist = asked.length === 1 ? SCOPE_GIST[asked[0]!] : null;
    return (
      <div className="min-w-0 space-y-2.5">
        <div className="min-w-0">
          <p className="break-words text-[13.5px] font-semibold">Approve the sign-in from {request.deviceName}</p>
          <p className="mt-0.5 text-[12.5px] leading-[1.45] text-muted-foreground [&_b]:font-semibold [&_b]:text-foreground">
            {agentHost ? (
              <>
                <AgentHostAsk deviceName={request.deviceName} /> It asks for {accessWords(asked)}.
              </>
            ) : (
              <>
                {whoAsks(request)} asks for {accessWords(asked)}
                {gist ? `: ${gist}.` : "."}
              </>
            )}
            {request.upgrade ? (
              <>
                {" "}
                The machine already has your sign-in “<span className="break-words">{request.upgrade.name}</span>” ({describeCredentialScopes(request.upgrade.scopes)}):{" "}
                {added.length ? (
                  <>
                    approving adds <b>{describeCredentialScopes(added)}</b> to it, so the machine&apos;s other {PRODUCT_NAME} clients keep working.
                  </>
                ) : (
                  <>it allows that already.</>
                )}
              </>
            ) : null}
          </p>
          {request.requestedScopes ? null : (
            <p className="mt-1 text-xs text-amber-800 dark:text-amber-300">
              This client is too old to say what it needs, so Full access is preselected, as before. Choose less under Change access if it needs less.
            </p>
          )}
        </div>
        {code}
        {unavailableNotice ? (
          unavailableNotice
        ) : choosing && !agentHost ? (
          <div className="min-w-0 space-y-2">
            {accessChoices}
            <p className="text-xs" role="status">
              {grantSummary}
            </p>
          </div>
        ) : grantsFull ? (
          <p className="text-xs font-medium text-amber-800 dark:text-amber-300">Full access: {FULL_WARNING.charAt(0).toLowerCase()}{FULL_WARNING.slice(1)}</p>
        ) : null}
        {signInNotice}
        <div className="flex flex-wrap items-center gap-2">
          {buttons}
          {note ? <span className="ml-1 text-[11.5px] text-muted-foreground">{note}</span> : null}
        </div>
        {/* What approving still needs, visible: a touch screen shows no title. */}
        {!ready && readyHint && !unavailableNotice ? <p className="text-xs text-muted-foreground">{readyHint}</p> : null}
        {/* An agent host's sign-in has no access to choose. */}
        {unavailableNotice || agentHost ? null : (
          <button
            type="button"
            aria-expanded={choosing}
            onClick={() => setChoosing((open) => !open)}
            className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
          >
            {choosing ? "Hide the access choices" : "Change access"}
          </button>
        )}
        {error}
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-5">
      <div className="min-w-0 space-y-2 rounded-lg border bg-muted/30 p-4">
        <p className="break-words font-medium">{request.deviceName}</p>
        <p className="text-sm text-muted-foreground">
          {agentHost ? (
            <AgentHostAsk deviceName={request.deviceName} />
          ) : desktopFull ? (
            <DesktopAsk deviceName={request.deviceName} />
          ) : phoneApp ? (
            <PhoneAppAsk request={request} />
          ) : (
            <>
              <span className="text-foreground">{whoAsks(request)}</span> asks to sign in to your account.
            </>
          )}
        </p>
        {code}
      </div>

      {agents && !unavailableNotice ? <AgentsToo {...agents} disabled={deciding !== null} warn={!quiet} /> : null}

      {phoneApp && !unavailableNotice ? (
        <PhoneAppTerms upgrade={!!request.upgrade} />
      ) : request.upgrade ? (
        <UpgradeNotice upgrade={request.upgrade} />
      ) : unavailableNotice ? null : agentHost ? (
        <div className="space-y-2 text-sm">
          <p>{ONLY_YOUR_OWN}</p>
          <p className="text-muted-foreground">
            The agents keep their own sign-ins on that computer: {PRODUCT_NAME} never sees them. To end this, forget the computer in Settings → Your agents.
          </p>
        </div>
      ) : quiet ? (
        <p className="text-sm">
          This is <b className="font-medium">Full access</b> to your account: whoever uses that computer can then do everything you can in {PRODUCT_NAME}. A new key,
          another sign-in or another person still waits for your approval. {ONLY_YOUR_OWN}
        </p>
      ) : isDesktopClient(request.client) ? (
        <p className="text-sm text-muted-foreground">
          The sign-in lasts until you sign out in the desktop app or revoke it in Settings → CLI &amp; API, and it can do only what you choose
          here. The app keeps it as that computer&apos;s sign-in, which the command-line tools there share. With less
          than Full access it does less: {CREDENTIAL_SCOPE_LABELS["r5dctl:write"]} shows your chats and lets you write in them, {CREDENTIAL_SCOPE_LABELS.browser} runs the
          computer&apos;s browser, and only Full access runs its worker.
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">
          The sign-in lasts until you revoke it, and it can do only what you choose here. The command-line tools on that machine share it.
        </p>
      )}

      {unavailableNotice ?? (
        <>
          {/* An agent host's sign-in and a phone app's have no access to choose: the summary or the terms say what they
              allow. */}
          {agentHost || phoneApp || quiet ? null : (
            <div className="space-y-2">
              <h2 className="text-sm font-semibold">{request.upgrade ? "Access to add" : "What this sign-in may do"}</h2>
              {request.requestedScopes ? (
                <p className="text-xs text-muted-foreground">Preselected: what it asks for. You can change it.</p>
              ) : (
                <p className="text-xs text-amber-800 dark:text-amber-300">
                  This client is too old to say what it needs, so Full access is preselected, as before. Choose less if it needs less: a browser needs{" "}
                  {CREDENTIAL_SCOPE_LABELS.browser}, and the command-line tool {CREDENTIAL_SCOPE_LABELS["r5dctl:write"]}.
                </p>
              )}
              {accessChoices}
            </div>
          )}

          {phoneApp || agentHost || quiet ? null : (
            <p className="text-sm" role="status">
              {grantSummary}
            </p>
          )}
        </>
      )}

      <div className="space-y-2">
        {signInNotice}
        <div className="flex flex-wrap gap-2">
          {buttons}
          {quiet ? (
            <Button variant="ghost" className="text-muted-foreground" onClick={() => setChoosing(true)} disabled={deciding !== null}>
              Give it less access
            </Button>
          ) : null}
        </div>
        {!ready && readyHint && !unavailableNotice ? <p className="text-xs text-muted-foreground">{readyHint}</p> : null}
      </div>

      {error}
    </div>
  );
}
