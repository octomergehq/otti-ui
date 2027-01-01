/**
 * The `auth` command a page shows, paired with the signed-in account,
 * and the sign-in it starts, approved in place: "Add a worker or remote"
 * (AddWorker.tsx: the worker menus, Settings → Workers and the onboarding's
 * Worker step), "Connect a browser", Settings → Browser and the onboarding's
 * Browser step.
 *
 * The page asks the server for a one-time pairing token (`--pair`), bound to
 * this account and to the client and access the command asks for (Full access
 * for `r5d-worker auth`, Remote with `--remote`, Remote with secrets with
 * `--remote --secrets`, Browser for `r5d-browser auth`). Once the command
 * runs, the page shows its code among two others: the
 * person picks the one the terminal shows, and approves with the command's
 * access preselected. Nothing is approved without that pick, and a wrong pick
 * refuses the sign-in. The token sits on screen and in shell history: a copy
 * run elsewhere would put a stranger's code here, which the pick keeps out.
 *
 * A pairing lasts 15 minutes unused, and as long as its sign-in once the
 * command ran. The page keeps it for the tab (sessionStorage), so a reload or
 * another page of the same kind shows the same command and its sign-in, and
 * makes a new one once it is spent or expired. When the page cannot pair, it
 * shows the command without `--pair`: that sign-in is approved by its code at
 * `/auth`.
 *
 * A flow that follows the command step by step ("Add a worker or remote",
 * "Connect a browser") shows the approval `inline`: the same decision in its
 * compact layout, and `pairingProgress` tells it how far the command got.
 */
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ChevronRight, LoaderCircle } from "lucide-react";
import type { CredentialScope } from "@ricsam/r5d-api/credential-scopes";
import { api, isErrorResponse, type client } from "@/api/client";
import { apiErrorCode, apiErrorMessage } from "@/api/api-error";
import { DeviceApprovalPanel, DeviceSignInDecisionMessage, type DeviceSignInDecision } from "@/app/components/DeviceApprovalPanel";
import { TOUCH_BUTTON } from "@/app/settings/settings-ui";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { cn } from "@/lib/utils";
import { serverNow } from "@/platform-lib/server-clock";
import { PRODUCT_NAME } from "@/app/product-name";

/** Which command a pairing is for: `remote` with `secrets` is `--remote --secrets`. */
export type PairingKind = { client: "r5d-worker" | "r5d-browser"; remote?: boolean; secrets?: boolean };

type StoredPairing = { pairingId: string; token: string; expiresAt: string };
type PairingView = Awaited<ReturnType<typeof client.authDevicePairingGet>>["payload"];
type PendingSignIn = NonNullable<PairingView["signIn"]>;

/** A finished sign-in of an earlier pairing, kept in view: what happened to it. */
type PairingOutcome = { view: PairingView; decision: DeviceSignInDecision | null };

const storageKey = (kind: PairingKind) => `r5d.device-pairing.${kind.client}${kind.remote ? ".remote" : ""}${kind.remote && kind.secrets ? ".secrets" : ""}`;

function readStoredPairing(kind: PairingKind): StoredPairing | null {
  try {
    const parsed: unknown = JSON.parse(window.sessionStorage.getItem(storageKey(kind)) ?? "null");
    if (!parsed || typeof parsed !== "object") return null;
    const { pairingId, token, expiresAt } = parsed as Record<string, unknown>;
    if (typeof pairingId !== "string" || typeof token !== "string" || typeof expiresAt !== "string") return null;
    return Date.parse(expiresAt) > serverNow() ? { pairingId, token, expiresAt } : null;
  } catch {
    return null;
  }
}

function storePairing(kind: PairingKind, pairing: StoredPairing | null) {
  try {
    if (pairing) window.sessionStorage.setItem(storageKey(kind), JSON.stringify(pairing));
    else window.sessionStorage.removeItem(storageKey(kind));
  } catch {
    // No storage (a private window's quota): the pairing lasts as long as the page.
  }
}

/** A finished sign-in, or none: decided, expired, or refused with its command run twice. */
const finished = (view: PairingView) => view.state === "reused" || (view.signIn !== null && view.signIn.status !== "pending");

export type DevicePairing = ReturnType<typeof useDevicePairing>;

/**
 * The pairing of one command a page shows. `enabled: false` makes none (a
 * command behind a disclosure). `token` is null while the first one is made,
 * and after `failure`, when the page shows the command unpaired.
 */
export function useDevicePairing(kind: PairingKind, { enabled = true }: { enabled?: boolean } = {}) {
  const { client: clientName, remote = false } = kind;
  const secrets = remote && kind.secrets === true;
  const [current, setCurrent] = useState<StoredPairing | null>(() => (typeof window === "undefined" ? null : readStoredPairing(kind)));
  const [failure, setFailure] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<PairingOutcome | null>(null);
  const decisions = useRef(new Map<string, DeviceSignInDecision>());
  // The commands whose pairing is being made, by storage key: one at a time each.
  const creating = useRef(new Set<string>());
  const create = api.authDevicePairingCreate.useMutation();
  // Another command (a switch that adds --secrets): its own pairing, kept apart.
  const key = storageKey(kind);
  const latestKey = useRef(key);
  latestKey.current = key;
  const [shownKey, setShownKey] = useState(key);
  if (shownKey !== key) {
    setShownKey(key);
    setCurrent(typeof window === "undefined" ? null : readStoredPairing(kind));
    setFailure(null);
    setOutcome(null);
  }

  const replace = useCallback(async () => {
    const made = { client: clientName, remote, secrets };
    const madeKey = storageKey(made);
    if (creating.current.has(madeKey)) return;
    creating.current.add(madeKey);
    try {
      const response = await create.mutateAsync({ body: { client: clientName, ...(remote ? { remote: true } : {}), ...(secrets ? { secrets: true } : {}) } });
      const next = { pairingId: response.payload.pairingId, token: response.payload.token, expiresAt: response.payload.expiresAt };
      storePairing(made, next);
      // The page shows another command by now: that one gets its own.
      if (latestKey.current !== madeKey) return;
      setFailure(null);
      setCurrent(next);
    } catch (error) {
      if (latestKey.current === madeKey) setFailure(apiErrorMessage(error, "The page could not pair this command."));
    } finally {
      creating.current.delete(madeKey);
    }
    // `create` is a fresh object every render; its mutateAsync is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientName, remote, secrets]);

  useEffect(() => {
    if (enabled && !current && !failure) void replace();
  }, [enabled, current, failure, replace]);

  const query = api.authDevicePairingGet.useQuery({
    queryKey: ["authDevicePairing", current?.pairingId ?? null],
    queryData: { params: { pairingId: current?.pairingId ?? "" } },
    enabled: enabled && !!current,
    // The code appears within two seconds of the command starting.
    refetchInterval: 2000,
    staleTime: 0,
    retry: false,
  });
  const view = current && query.data?.status === 200 && query.data.payload.pairingId === current.pairingId ? query.data.payload : null;
  const gone = !!current && isErrorResponse(query.error) && query.error.status === 404;

  // A spent pairing (its sign-in finished, or its command ran twice) or an
  // expired one gives way to a new one: the command on the page always works.
  useEffect(() => {
    if (!current || !(gone || (view && finished(view)))) return;
    if (view && finished(view)) setOutcome({ view, decision: decisions.current.get(view.pairingId) ?? null });
    storePairing({ client: clientName, remote, secrets }, null);
    setCurrent(null);
  }, [current, gone, view, clientName, remote, secrets]);

  return {
    kind,
    token: current?.token ?? null,
    failure,
    /** The sign-in waiting for approval, with its pairing. */
    pending: view?.signIn?.status === "pending" && view.state === "started" ? { pairingId: view.pairingId, signIn: view.signIn } : null,
    outcome,
    record: (pairingId: string, decision: DeviceSignInDecision) => {
      decisions.current.set(pairingId, decision);
      void query.refetch();
    },
    retry: () => setFailure(null),
  };
}

/** The command with its pairing; unpaired after a failure; null while the pairing is made. */
export function pairedCommand(command: string, pairing: Pick<DevicePairing, "token" | "failure">): string | null {
  if (pairing.token) return `${command} --pair ${pairing.token}`;
  return pairing.failure ? command : null;
}

/**
 * How far a paired command got, for a dialog that follows it: `arrived` once a
 * sign-in it started reached the server (so the CLI that ran it is
 * installed), `approved` once one was approved, here or elsewhere, with the
 * machine's name and the access it got. A denied, refused or expired sign-in
 * arrived but isn't approved: the command shown is a new one.
 */
export function pairingProgress(pairing: Pick<DevicePairing, "pending" | "outcome">): {
  arrived: boolean;
  approved: { deviceName: string; scopes: CredentialScope[] } | null;
} {
  const signIn = pairing.outcome?.view.signIn ?? null;
  const decision = pairing.outcome?.decision ?? null;
  const approved = !!signIn && (decision ? decision.kind === "approved" : signIn.status === "approved" || signIn.status === "consumed");
  return {
    arrived: !!pairing.pending || !!pairing.outcome,
    approved: approved && signIn ? { deviceName: signIn.deviceName, scopes: decision?.kind === "approved" ? decision.scopes : (signIn.grantedScopes ?? []) } : null,
  };
}

/** The three codes, as radio choices: the person picks the one the terminal shows. `compact`: in a connect dialog, with the panel's note instead of the paragraph. */
function CodeChoices({
  choices,
  picked,
  onPick,
  disabled,
  compact = false,
}: {
  choices: string[];
  picked: string | null;
  onPick: (code: string) => void;
  disabled: boolean;
  compact?: boolean;
}) {
  const id = useId();
  return (
    <div className="min-w-0 space-y-2">
      <p id={`${id}-question`} className={cn("font-medium text-foreground", compact ? "text-[12.5px] font-semibold" : "text-sm")}>
        Which code does the terminal show?
      </p>
      <RadioGroup value={picked ?? ""} onValueChange={onPick} disabled={disabled} aria-labelledby={`${id}-question`} className="grid min-w-0 gap-2 sm:grid-cols-3">
        {choices.map((code) => (
          <label
            key={code}
            htmlFor={`${id}-${code}`}
            className={cn(
              "flex min-w-0 cursor-pointer items-center rounded-md border bg-background transition-colors hover:bg-muted/50",
              compact ? "min-h-10 gap-[9px] px-2.5 py-2" : "min-h-11 gap-2.5 px-3 py-2",
              picked === code && "border-primary ring-1 ring-primary",
            )}
          >
            <RadioGroupItem id={`${id}-${code}`} value={code} aria-label={code} />
            <span className={cn("font-mono", compact ? "text-sm tracking-[0.1em]" : "text-base tracking-widest")}>{code}</span>
          </label>
        ))}
      </RadioGroup>
      {compact ? null : (
        <p className="text-xs text-muted-foreground">
          Pick the code in the terminal where you just ran the command. Picking another refuses this sign-in. If the terminal shows none of these, deny it.
        </p>
      )}
    </div>
  );
}

/** The sign-in a pairing's command started, approved in place. */
function PendingPairedSignIn({
  pairingId,
  signIn,
  onDecided,
  compact = false,
}: {
  pairingId: string;
  signIn: PendingSignIn;
  onDecided: (decision: DeviceSignInDecision) => void;
  compact?: boolean;
}) {
  const approve = api.authDevicePairingApprove.useMutation();
  const deny = api.authDevicePairingDeny.useMutation();
  const [picked, setPicked] = useState<string | null>(null);
  const panel = (
    <DeviceApprovalPanel
      request={signIn}
      layout={compact ? "compact" : "full"}
      code={<CodeChoices choices={signIn.choices ?? []} picked={picked} onPick={setPicked} disabled={approve.isPending || deny.isPending} compact={compact} />}
      ready={picked !== null}
      readyHint="Pick the code the terminal shows to approve."
      note="Picking a code the terminal doesn't show refuses the sign-in."
      approve={async (scopes) => {
        try {
          await approve.mutateAsync({ params: { pairingId }, body: { code: picked!, scopes } });
          return { kind: "approved", scopes };
        } catch (error) {
          if (apiErrorCode(error) !== "code_mismatch") throw error;
          return {
            kind: "refused",
            message: `That isn't the code the terminal shows, so ${PRODUCT_NAME} refused this sign-in. Run the new sign-in command above on the machine, and pick the code its terminal shows.`,
          };
        }
      }}
      deny={async () => {
        await deny.mutateAsync({ params: { pairingId }, body: {} });
      }}
      onDecided={onDecided}
    />
  );
  if (compact) return <div className="min-w-0 rounded-lg border border-sky-500/40 bg-sky-500/5 px-3.5 pb-3.5 pt-3">{panel}</div>;
  return (
    <div className="min-w-0 space-y-3 rounded-lg border border-sky-500/40 bg-sky-500/5 p-3 sm:p-4">
      <p className="text-sm font-semibold text-foreground">Approve this sign-in</p>
      {panel}
    </div>
  );
}

/** What became of an earlier pairing's sign-in. */
function OutcomeMessage({ outcome }: { outcome: PairingOutcome }) {
  const { view, decision } = outcome;
  const signIn = view.signIn;
  if (view.state === "reused")
    return (
      <p role="alert" className="text-sm text-destructive">
        The sign-in command ran twice, so {PRODUCT_NAME} refused both sign-ins: a copy of it may have run elsewhere. Run the new command above once.
      </p>
    );
  if (!signIn) return null;
  if (decision) return <DeviceSignInDecisionMessage decision={decision} request={signIn} />;
  if (signIn.status === "expired")
    return <p className="text-sm text-muted-foreground">The sign-in of {signIn.deviceName} expired before it was approved. Run the new command above.</p>;
  if (signIn.status === "denied") return <DeviceSignInDecisionMessage decision={{ kind: "denied" }} request={signIn} />;
  return <DeviceSignInDecisionMessage decision={{ kind: "approved", scopes: signIn.grantedScopes ?? [] }} request={signIn} />;
}

/**
 * Under a paired command: the sign-in it started, to approve in place, what
 * became of the last one, or that its code will appear here. `inline`: in a
 * connect dialog's step, compact, with a waiting line while nothing ran.
 */
export function PairedSignInApproval({ pairing, className, variant = "page" }: { pairing: DevicePairing; className?: string; variant?: "page" | "inline" }) {
  const inline = variant === "inline";
  if (pairing.failure)
    return (
      <p className={cn("text-xs text-muted-foreground", inline && "mt-2", className)}>
        {pairing.failure} The command above asks you to approve its code at {PRODUCT_NAME}&apos;s sign-in approval page instead.{" "}
        <button type="button" className="underline underline-offset-2 hover:text-foreground" onClick={pairing.retry}>
          Try pairing again
        </button>
      </p>
    );
  if (pairing.pending)
    return (
      <div className={cn(inline && "mt-2.5", className)}>
        <PendingPairedSignIn
          key={pairing.pending.pairingId}
          pairingId={pairing.pending.pairingId}
          signIn={pairing.pending.signIn}
          onDecided={(decision) => pairing.record(pairing.pending!.pairingId, decision)}
          compact={inline}
        />
      </div>
    );
  if (inline)
    return (
      <div className={cn("mt-2 min-w-0 space-y-2", className)}>
        {pairing.outcome ? <OutcomeMessage outcome={pairing.outcome} /> : null}
        {pairing.token ? (
          <p className="flex min-w-0 items-center gap-[7px] text-xs text-muted-foreground" role="status">
            <LoaderCircle aria-hidden className="size-3.5 shrink-0 motion-safe:animate-[spin_2.5s_linear_infinite]" />
            <span className="min-w-0">
              {pairing.outcome ? "Run the command again for another machine: you'll confirm its code here." : "Waiting for you to run it; you'll confirm its code here."}
            </span>
          </p>
        ) : null}
      </div>
    );
  return (
    <div className={cn("min-w-0 space-y-2", className)}>
      {pairing.outcome ? <OutcomeMessage outcome={pairing.outcome} /> : null}
      {pairing.token ? (
        <p className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground" role="status">
          <span aria-hidden className="inline-block size-2 shrink-0 rounded-full bg-muted-foreground/40 motion-safe:animate-pulse" />
          {pairing.outcome ? "Run the command again for another machine: its code appears here." : "When the command runs, its code appears here, and you approve it in place."}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Settings' "More details" toggle for commands behind it, such as "Connect
 * another browser": its content mounts when first opened, so their pairing is
 * made only for someone about to run them, and stays while the page is open.
 */
export function PairedCommandsDisclosure({ summary, children }: { summary: string; children: () => ReactNode }) {
  const [opened, setOpened] = useState(false);
  return (
    <details className="group text-sm text-muted-foreground" onToggle={(event) => event.currentTarget.open && setOpened(true)}>
      <summary
        className={cn(
          "inline-flex cursor-pointer list-none items-center gap-1 rounded-md text-sm text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden",
          TOUCH_BUTTON,
        )}
      >
        <ChevronRight aria-hidden className="size-4 transition-transform group-open:rotate-90" />
        {summary}
      </summary>
      <div className="mt-2 space-y-2 pl-5">{opened ? children() : null}</div>
    </details>
  );
}
