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
 * Otti Connect (`otti-connect`) asks to connect a computer
 * as an agent host: the panel says so, and what it can't do, instead of the
 * usual "asks to sign in". Its sign-in is an agent host's and nothing more, so
 * the panel offers no access choices and approves Agent host alone, as the
 * server grants it whatever an approval names; once approved, it points to
 * Settings → Your agents. A server whose database doesn't take what
 * the client asked for yet (Agent host before its contract step) refuses the
 * approval, so the panel says so and offers only Deny, never other access.
 *
 * Otti Desktop (`otti-desktop`) asks for Full access to
 * run its computer's worker and browser and show the chats: the panel says so
 * in those words, preselects Full access and keeps the choices, since the
 * desktop does what it can with less.
 */
import { useState, type ReactNode } from "react";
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
  DESKTOP_CLIENT,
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
  | { kind: "approved"; scopes: CredentialScope[] }
  | { kind: "denied" }
  /** The server refused it: a code other than the machine's was picked. */
  | { kind: "refused"; message: string };

/** A signing-in client by the name people know it by: `otti` for the CLI; a phone app
 * as "<product> for iPhone"; Otti Connect and Otti Desktop by their names. */
const clientName = (client: CredentialClient): string =>
  isAppClient(client) ? `${PRODUCT_NAME} for ${CREDENTIAL_CLIENT_LABELS[client]}` : (CREDENTIAL_CLIENT_LABELS[client] ?? client);

/** The client's name as the panel shows it: a command in monospace, an app, Otti Connect or Otti Desktop as words. */
function ClientName({ client, className }: { client: CredentialClient; className?: string }) {
  return <span className={cn(!isAppClient(client) && !isAgentHostClient(client) && !isDesktopClient(client) && "font-mono", className)}>{clientName(client)}</span>;
}

/** What one kind of access lets the machine do, in a few words, after "asks for Remote access:". */
const SCOPE_GIST: Record<CredentialScope, string> = {
  browser: "agents use this machine's Chrome, nothing else",
  remote: "agents' commands and file tools, none of your secrets",
  "remote:secrets": "agents' commands and file tools, with your secrets and git access. Not your account",
  agents: "it runs the agents signed in on that computer for your chats, none of your secrets",
  "r5dctl:read": "reading your projects, chats and settings with otti, no changes",
  "r5dctl:write": "reading and changing anything the product API offers with otti or a script",
  full: "everything your account can do, including a workspace where agents run with your secrets",
};

/** "Remote access", "Full access", "Browser, Remote access": the scopes in bold, then "access" unless they say it. */
const accessWords = (scopes: readonly CredentialScope[]) => {
  const words = describeCredentialScopes(scopes);
  return /access$/i.test(words) ? <b>{words}</b> : <><b>{words}</b> access</>;
};

const FULL_WARNING = "Whoever holds this sign-in can do everything you can. Only a new key, sign-in or person waits for your approval. Choose it only for a machine of your own that you trust.";

/** What an agent host's sign-in is for, as Otti Connect asks it: who asks, what it does, and what it can't. */
function AgentHostAsk({ deviceName }: { deviceName: string }) {
  return (
    <>
      <span className="font-medium text-foreground">{CREDENTIAL_CLIENT_LABELS[AGENT_HOST_CLIENT]}</span> on{" "}
      <span className="break-words font-medium text-foreground">{deviceName}</span> asks to connect this computer as an agent host: it runs the agents signed in on
      that computer for your chats. It can&apos;t read your secrets or reach your workers.
    </>
  );
}

/** What Otti Desktop's sign-in is for, as it asks for Full access: who asks, and what it does with it. */
function DesktopAsk({ deviceName }: { deviceName: string }) {
  return (
    <>
      <span className="font-medium text-foreground">{CREDENTIAL_CLIENT_LABELS[DESKTOP_CLIENT]}</span> on{" "}
      <span className="break-words font-medium text-foreground">{deviceName}</span> wants <b className="font-medium text-foreground">Full access</b>: it runs this
      computer&apos;s worker and browser for you and shows your chats.
    </>
  );
}

/** What a phone app's sign-in is for: it shows the web app signed in as you, as this browser is, and gets your
 * notifications. */
function PhoneAppAsk({ client, deviceName }: { client: CredentialClient; deviceName: string }) {
  return (
    <>
      <ClientName client={client} className="font-medium text-foreground" /> on <span className="break-words font-medium text-foreground">{deviceName}</span> asks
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
 * in its place. Otti Connect's Agent host before its contract step. */
function UnavailableNotice({ scopes, client }: { scopes: readonly CredentialScope[]; client: CredentialClient | null }) {
  const what = scopes.includes("agents") ? "connecting agent hosts" : describeCredentialScopes(scopes);
  return (
    <div role="alert" className="space-y-1 rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
      <p className="font-medium">This server doesn&apos;t support {what} yet.</p>
      <p className="text-muted-foreground">
        Its database takes {describeCredentialScopes(scopes)} access only once an operator applies its migration, so this sign-in can&apos;t be approved yet. Deny it,
        or let it expire; {client ? clientName(client) : "the client"} can sign in again once the server supports it.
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
}: {
  decision: DeviceSignInDecision;
  request: Pick<DeviceSignInRequest, "deviceName" | "upgrade"> & { client?: CredentialClient | null };
}) {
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
  return (
    <div className="space-y-1 text-sm">
      <p className="text-green-600">
        {request.upgrade ? `Approved. The sign-in “${request.upgrade.name}” now allows` : `Approved. ${request.deviceName} is signed in with`}{" "}
        {describeCredentialScopes(decision.scopes)}.
      </p>
      <p className="text-muted-foreground">
        {isDesktopClient(request.client) ? (
          `Return to ${CREDENTIAL_CLIENT_LABELS[DESKTOP_CLIENT]}: it finishes signing in by itself.`
        ) : isAgentHostClient(request.client) ? (
          <>
            Return to the computer: {CREDENTIAL_CLIENT_LABELS[AGENT_HOST_CLIENT]} finishes connecting there by itself, and its agents then show in <YourAgentsLink />.
          </>
        ) : (
          `Return to the machine: auth login finishes there by itself.${request.upgrade ? ` Its other ${PRODUCT_NAME} clients keep working.` : ""}`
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
 * is back from confirming it's them (src/app/recent-sign-in.tsx).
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
}) {
  // What the client asked for; a client too old to say gets Full access, as before.
  const [selection, setSelection] = useState<AccessSelection>(() => accessSelection(request.requestedScopes ?? ["full"]));
  const [deciding, setDeciding] = useState<"approve" | "deny" | null>(null);
  const [decision, setDecision] = useState<DeviceSignInDecision | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  // The compact layout's access choices, behind "Change access".
  const [choosing, setChoosing] = useState(false);
  // What this server grants: Remote with secrets and Agent host only once its database takes them. What the client
  // asked for stays offered while the settings load: the server checks it again when the sign-in is approved.
  const grantable = useGrantableScopes();
  const known = useKnownGrantableScopes();
  const offered = [...grantable, ...(request.requestedScopes ?? [])];
  const agentHost = isAgentHostClient(request.client);
  // A phone app's sign-in signs its web view in as the person: the panel says so, and offers no access to choose.
  const phoneApp = isAppClient(request.client);
  // Otti Desktop asking for Full access, as it does: the panel says what it does with it.
  const desktopFull = isDesktopClient(request.client) && (request.requestedScopes ?? []).includes("full");
  // What the client asked for that this server doesn't grant yet (Otti Connect's Agent host before its contract step):
  // the server refuses the approval, so the panel says so instead of offering other access.
  const unavailable = known ? normalizeCredentialScopes(request.requestedScopes ?? []).filter((scope) => !known.includes(scope)) : [];

  const floor = request.upgrade?.scopes ?? null;
  // Approving gives the client access to the account: a browser session that signed in more than 2 hours ago confirms
  // it's the person first ("Confirm it's you"); Deny never needs it.
  const { recent } = useRecentSignIn();
  // What approving grants, with what the machine's sign-in allows already. An agent host's sign-in is Agent host
  // alone, whatever the choices hold: the server grants nothing else to Otti Connect.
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

  if (decision) return <DeviceSignInDecisionMessage decision={decision} request={request} />;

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
          className={cn(grantsFull && "bg-amber-600 text-white hover:bg-amber-700 dark:bg-amber-600 dark:hover:bg-amber-700")}
        >
          {deciding === "approve" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {grantsFull ? "Approve Full access" : "Approve"}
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
  const unavailableNotice = unavailable.length ? <UnavailableNotice scopes={unavailable} client={request.client} /> : null;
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
                {request.client ? <ClientName client={request.client} /> : "A device"} asks for {accessWords(asked)}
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
          ) : phoneApp && request.client ? (
            <PhoneAppAsk client={request.client} deviceName={request.deviceName} />
          ) : request.client ? (
            <>
              <ClientName client={request.client} className="text-foreground" /> asks to sign in to your account.
            </>
          ) : (
            "A device asks to sign in to your account."
          )}
        </p>
        {code}
      </div>

      {phoneApp && !unavailableNotice ? (
        <PhoneAppTerms upgrade={!!request.upgrade} />
      ) : request.upgrade ? (
        <UpgradeNotice upgrade={request.upgrade} />
      ) : unavailableNotice ? null : agentHost ? (
        <p className="text-sm text-muted-foreground">
          The sign-in lasts until you forget the computer in Settings → Your agents or revoke it in Settings → CLI &amp; API, and it can connect the computer as an
          agent host and nothing else. The agents keep their own sign-ins on that computer: {PRODUCT_NAME} never sees them.
        </p>
      ) : isDesktopClient(request.client) ? (
        <p className="text-sm text-muted-foreground">
          The sign-in lasts until you sign out in {CREDENTIAL_CLIENT_LABELS[DESKTOP_CLIENT]} or revoke it in Settings → CLI &amp; API, and it can do only what you choose
          here. {CREDENTIAL_CLIENT_LABELS[DESKTOP_CLIENT]} keeps it as that computer&apos;s sign-in, which otti, otti-worker and otti-browser there share. With less
          than Full access it does less: otti shows and writes in your chats, Browser runs the computer&apos;s browser, and only Full access runs its worker.
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">
          The sign-in lasts until you revoke it, and it can do only what you choose here. The {PRODUCT_NAME} clients on that machine (otti, otti-worker and otti-browser)
          share it.
        </p>
      )}

      {unavailableNotice ?? (
        <>
          {/* An agent host's sign-in and a phone app's have no access to choose: the summary or the terms say what they
              allow. */}
          {agentHost || phoneApp ? null : (
            <div className="space-y-2">
              <h2 className="text-sm font-semibold">{request.upgrade ? "Access to add" : "What this sign-in may do"}</h2>
              {request.requestedScopes ? (
                <p className="text-xs text-muted-foreground">Preselected: what {request.client ? clientName(request.client) : "the client"} asks for. You can change it.</p>
              ) : (
                <p className="text-xs text-amber-800 dark:text-amber-300">
                  This client is too old to say what it needs, so Full access is preselected, as before. Choose less if it needs less: otti needs{" "}
                  {CREDENTIAL_SCOPE_LABELS["r5dctl:write"]}, and otti-browser needs {CREDENTIAL_SCOPE_LABELS.browser}.
                </p>
              )}
              {accessChoices}
            </div>
          )}

          {phoneApp ? null : (
            <p className="text-sm" role="status">
              {grantSummary}
            </p>
          )}
        </>
      )}

      <div className="space-y-2">
        {signInNotice}
        <div className="flex flex-wrap gap-2">{buttons}</div>
        {!ready && readyHint && !unavailableNotice ? <p className="text-xs text-muted-foreground">{readyHint}</p> : null}
      </div>

      {error}
    </div>
  );
}
