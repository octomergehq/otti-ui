/**
 * The Access section of a machine's settings dialog: the sign-in the
 * machine's client uses, what it allows, and what
 * else uses it; lowering its access in place, with what that changes; and,
 * since settings never add access, the paired sign-in command that
 * adds it on the machine. Generic over the client, a `MachineUse`.
 */
import { useState, type ReactNode } from "react";
import { ChevronDown, KeyRound, Loader2, Lock, ShieldCheck, SquareTerminal } from "lucide-react";
import { CREDENTIAL_CLIENT_LABELS, credentialAllows, describeCredentialScopes, type CredentialScope } from "@ricsam/r5d-api/credential-scopes";
import { MACHINE_NEEDS, narrowingEffects, ottiUses, type CredentialUseKind, type MachineUse } from "@ricsam/r5d-api/credential-uses";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { accessSelection, CredentialAccessChoices, resolveAccess, sameAccess, useGrantableScopes, type AccessSelection } from "@/app/components/CredentialAccessChoices";
import { useBackCloses } from "@/app/navigation/use-app-history";
import { useDevicePairing, type PairingKind } from "@/app/components/PairedSignIn";
import { PairedCommand } from "@/app/components/connect-machine/PairedCommand";
import { ChoiceCards } from "@/app/components/connect-machine/ConnectDialog";
import { NarrowingEffects } from "@/app/settings/developer/ChangeAccessSheet";
import { formatRelativeTime } from "@/app/settings/settings-ui";
import { displayName, narrowSignIn, refreshMachineLists, type MachineNamer, type MachineSignIn } from "./machine-sign-in";
import { REMOTE_ACCESS_LEVELS, remoteAccessLevel, type RemoteAccessLevel } from "./remote-access";

/** What the sign-in allows, as a pill: Full access stands out. */
export function ScopePill({ scopes }: { scopes: readonly CredentialScope[] }) {
  const full = scopes.includes("full");
  const remoteOnly = !full && scopes.length === 1 && scopes[0] === "remote";
  const secretsOnly = !full && scopes.length === 1 && scopes[0] === "remote:secrets";
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-[5px] whitespace-nowrap rounded-full px-2 py-[3px] text-[11.5px] font-semibold",
        full ? "bg-amber-500/15 text-amber-700 dark:text-amber-400" : "bg-muted-foreground/15 text-muted-foreground",
      )}
    >
      {full ? <ShieldCheck aria-hidden className="size-3" /> : remoteOnly ? <Lock aria-hidden className="size-3" /> : secretsOnly ? <KeyRound aria-hidden className="size-3" /> : null}
      {describeCredentialScopes(scopes)}
    </span>
  );
}

/** "Used by" chips: the workers, remotes and browsers registered with the sign-in (`use` by its name, others by
 * what `nameOf` calls them), and otti when the machine's sign-in allows it. */
export function UsedByChips({ signIn, use, nameOf }: { signIn: MachineSignIn; use?: MachineUse; nameOf?: MachineNamer }) {
  const chip = "inline-flex h-6 max-w-full items-center gap-[5px] rounded-md border px-2 text-xs text-foreground";
  const name = use ? displayName(use, nameOf) : (client: { kind: CredentialUseKind; label: string }) => nameOf?.(client) ?? client.label;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
      <span>Used by</span>
      {signIn.usedBy.map((other) => {
        const served = credentialAllows(signIn.scopes, MACHINE_NEEDS[other.kind]);
        return (
          <span key={`${other.kind}:${other.label}`} className={chip} title={served ? (other.live ? "Connected" : "Not connected") : "Can't connect with this access"}>
            <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", other.live ? "bg-emerald-500" : "bg-muted-foreground/45")} />
            <span className={cn("truncate", !served && "text-amber-700 line-through dark:text-amber-400")}>
              {other.kind} {name(other)}
            </span>
          </span>
        );
      })}
      {ottiUses(signIn) ? (
        <span className={chip}>
          <SquareTerminal aria-hidden className="size-3 text-muted-foreground" />
          {CREDENTIAL_CLIENT_LABELS.r5dctl}
        </span>
      ) : null}
    </div>
  );
}

/** Whether there is any access to take away short of revoking the sign-in. */
export const lowerable = (signIn: MachineSignIn) =>
  !signIn.workerLabel &&
  (signIn.scopes.includes("full") || signIn.scopes.length > 1 || signIn.scopes.includes("r5dctl:write") || signIn.scopes.includes("remote:secrets"));

/**
 * The sign-in `use` registered with: its name, when it was approved and last
 * used, what it allows, what else uses it (`use` by its `name`, others as
 * `nameOf` calls them), and "Lower access…" when there is access to take
 * away (`onLower`). `raise`: how to add access, shown under it.
 */
export function MachineAccessCard({
  use,
  signIn,
  loading,
  error,
  onLower,
  raise,
  nameOf,
}: {
  use: MachineUse;
  signIn: MachineSignIn | null;
  loading: boolean;
  error: string | null;
  onLower?: () => void;
  raise?: ReactNode;
  nameOf?: MachineNamer;
}) {
  if (loading)
    return (
      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <Loader2 aria-hidden className="size-3.5 animate-spin" />
        Loading its sign-in…
      </p>
    );
  if (error)
    return (
      <p role="alert" className="text-xs text-destructive">
        {error}
      </p>
    );
  if (!signIn) return <p className="text-xs text-muted-foreground">Its sign-in isn't listed: it may have been revoked. Settings → CLI &amp; API lists your sign-ins.</p>;
  const key = signIn.type === "api_key";
  return (
    <div className="flex min-w-0 flex-col gap-2.5 rounded-lg border p-3">
      <div className="flex min-w-0 items-start gap-2.5">
        <KeyRound aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold [overflow-wrap:anywhere]">{key ? `API key “${signIn.name}”` : `Signed in as “${signIn.name}”`}</p>
          <p className="text-xs text-muted-foreground">
            {key ? "Created" : "Approved"} {formatRelativeTime(signIn.createdAt) ?? "a while ago"} · {signIn.lastUsedAt ? `used ${formatRelativeTime(signIn.lastUsedAt)}` : "never used"}
          </p>
          {signIn.workerLabel ? <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">An enrollment: it connects only {signIn.workerLabel}.</p> : null}
        </div>
        <ScopePill scopes={signIn.scopes} />
      </div>
      <UsedByChips signIn={signIn} use={use} nameOf={nameOf} />
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {onLower && lowerable(signIn) ? (
          <Button type="button" variant="outline" size="sm" onClick={onLower}>
            Lower access…
          </Button>
        ) : null}
        <span className="text-xs text-muted-foreground">
          {signIn.workerLabel
            ? "An enrollment never gains access: enroll the machine again for more."
            : key
              ? "An API key never gains access: create another one for more."
              : "More access takes a sign-in on the machine itself."}
        </span>
      </div>
      {raise}
    </div>
  );
}

/**
 * Lower the access of the sign-in `use` registered with, in place: for a
 * remote, its access levels at or below the one it has, highest first
 * (remote-access.ts; "Full access", "With your secrets" or "Restricted");
 * otherwise the access choices of Settings → CLI & API's Change access,
 * never more than it allows
 * now. What changes shows before saving, with what disconnects or becomes
 * restricted (`use` by its `name`, others as `nameOf` calls them).
 */
export function LowerAccessPanel({
  use,
  signIn,
  onCancel,
  onDone,
  nameOf,
}: {
  use: MachineUse;
  signIn: MachineSignIn;
  onCancel: () => void;
  onDone: () => void;
  nameOf?: MachineNamer;
}) {
  const name = displayName(use, nameOf);
  const current = signIn.scopes;
  const currentLevel = use.kind === "remote" ? remoteAccessLevel(current) : null;
  // What this server grants: Remote with secrets only once its database takes it.
  const offered = useGrantableScopes();
  // The levels a remote can be lowered to: its own and those below it that this server grants.
  const levels = currentLevel
    ? REMOTE_ACCESS_LEVELS.slice(0, REMOTE_ACCESS_LEVELS.indexOf(currentLevel) + 1).filter((level) => level === currentLevel || offered.includes(level.scope))
    : [];
  const remote = levels.length > 1;
  const [levelChoice, setLevelChoice] = useState<RemoteAccessLevel["access"]>(currentLevel?.access ?? "restricted");
  const [selection, setSelection] = useState<AccessSelection>(() => accessSelection(current, { expandFull: true }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // On a phone Back is its Cancel too, and the machine's settings stay.
  useBackCloses(true, () => {
    if (!busy) onCancel();
  });
  const chosenLevel = levels.find((level) => level.access === levelChoice) ?? currentLevel;
  const next: CredentialScope[] = remote && chosenLevel ? chosenLevel.narrow(current) : resolveAccess(selection, { ceiling: current, offered }).scopes;
  const changed = next.length > 0 && !sameAccess(next, current);
  const disconnects = changed ? narrowingEffects(current, next, signIn.usedBy).disconnects : [];

  const save = async () => {
    if (!changed || busy) return;
    setBusy(true);
    setError(null);
    try {
      await narrowSignIn(signIn, next);
      toast(`Changed access for ${signIn.name}`, { description: `It allows ${describeCredentialScopes(next)}.` });
      refreshMachineLists();
      onDone();
    } catch (cause) {
      setError(apiErrorMessage(cause, "Could not change its access."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {remote ? (
        <ChoiceCards
          label={`Access of ${name(use)}`}
          value={levelChoice}
          onChange={setLevelChoice}
          choices={[...levels].reverse().map((level) => ({
            value: level.access,
            icon: level.icon,
            title: level === currentLevel ? `${level.title} (now)` : level.title,
            description: level.description,
          }))}
          disabled={busy}
          columns={1}
        />
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            It allows <span className="font-medium text-foreground">{describeCredentialScopes(current)}</span> now. Keep only what it needs.
          </p>
          <CredentialAccessChoices
            legend={`Access of ${signIn.name}`}
            selection={selection}
            onChange={setSelection}
            ceiling={current}
            offered={offered}
            disabled={busy}
            fullWarning="Whoever holds this sign-in can do everything you can. Only a new key, sign-in or person waits for your approval."
          />
        </>
      )}
      {changed ? <NarrowingEffects current={current} next={next} usedBy={signIn.usedBy} nameOf={(other) => `${other.kind} ${name(other)}`} /> : null}
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant={disconnects.length ? "destructive" : "default"} disabled={!changed || busy} onClick={() => void save()}>
          {busy ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
          {remote && chosenLevel ? chosenLevel.lowerLabel : disconnects.length ? "Save and disconnect" : "Save"}
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

function RaiseAccessBody({ command, pairingKind, children }: { command: string; pairingKind: PairingKind; children?: ReactNode }) {
  const pairing = useDevicePairing(pairingKind);
  return (
    <div className="min-w-0">
      {children ? <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{children}</p> : null}
      <PairedCommand command={command} pairing={pairing} />
    </div>
  );
}

/**
 * How to add access, which only a sign-in on the machine does: behind
 * a toggle (`title`), the client's paired `auth` command for that access
 * (`command`, paired as `pairingKind`), approved in place as in the Add
 * dialog. `children` says what running it does.
 */
export function RaiseAccess({ title, command, pairingKind, children }: { title: string; command: string; pairingKind: PairingKind; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="min-w-0 border-t pt-2.5">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((shown) => !shown)}
        className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
      >
        {title}
        <ChevronDown aria-hidden className={cn("size-3.5 transition-transform", open && "rotate-180")} />
      </button>
      {open ? (
        <div className="mt-2">
          <RaiseAccessBody command={command} pairingKind={pairingKind}>
            {children}
          </RaiseAccessBody>
        </div>
      ) : null}
    </div>
  );
}
