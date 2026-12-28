/**
 * What an account credential may do, as the sign-in approval page,
 * Create API key and Change access (Settings → CLI & API) choose it: Browser,
 * Remote with its With your secrets option, Agent host (Octomerge Connect's), Chats
 * and projects with its Read only option, and Full access, each with what it allows.
 *
 * The choices follow the shared vocabulary (`@ricsam/r5d-api/credential-scopes`):
 * every scope is a choice, except a scope another one implies, which becomes
 * that choice's other level, set with an option under it. Chats and projects' option
 * narrows it (Read only: `r5dctl:read` instead of `r5dctl:write`); Remote's
 * adds to it (With your secrets: `remote:secrets` instead of `remote`), so
 * Remote is checked without it. Full access covers every other choice: while
 * it is checked they show as included.
 *
 * Bounds: `floor` is what the credential allows already (an upgrade on the
 * approval page). It stays checked: only Settings takes access away.
 * `ceiling` is the most it may keep (Change access). `offered` is what this
 * server grants at all (`useGrantableScopes`: Remote with secrets and Agent
 * host only once its database takes them). Nothing beyond the ceiling or the
 * offer is shown. Agent host is offered only where it was asked for
 * (`requested`: Octomerge Connect's sign-in) or is held (`ON_REQUEST_SCOPES`).
 */
import { useId, type ReactNode } from "react";
import { ShieldAlert } from "lucide-react";
import {
  CREDENTIAL_SCOPE_DESCRIPTIONS,
  CREDENTIAL_SCOPE_LABELS,
  CREDENTIAL_SCOPES,
  credentialAllows,
  isContractScope,
  isOnRequestScope,
  normalizeCredentialScopes,
  type CredentialScope,
} from "@ricsam/r5d-api/credential-scopes";
import { api } from "@/api/client";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { StatusBadge } from "@/app/settings/settings-ui";

const FULL = "full" satisfies CredentialScope;

/** A choice besides Full access: its scope, and the narrower scope it implies, if any. */
export type AccessChoice = { scope: CredentialScope; narrower: CredentialScope | null };

/** Whether `wider` implies `narrower`, Full access aside (it implies everything). */
const implies = (wider: CredentialScope, narrower: CredentialScope) => wider !== narrower && wider !== FULL && credentialAllows([wider], narrower);

/** The choices besides Full access, in vocabulary order: Browser, Remote
 * (whose narrower level is plain Remote), Agent host, and Chats and projects
 * (whose narrower level is its read-only scope). */
export const ACCESS_CHOICES: readonly AccessChoice[] = CREDENTIAL_SCOPES.filter(
  (scope) => scope !== FULL && !CREDENTIAL_SCOPES.some((other) => implies(other, scope)),
).map((scope) => ({ scope, narrower: CREDENTIAL_SCOPES.find((other) => implies(scope, other)) ?? null }));

/**
 * The option under a choice with two levels, by the choice's scope. `adds`:
 * the option turns the wider level on (Remote's With your secrets), and the
 * choice is checked at its narrower one; otherwise it narrows the choice
 * (Chats and projects' Read only). `row`: the choice's description while the option is
 * shown, so the option alone says what it adds.
 */
const CHOICE_OPTIONS: Partial<Record<CredentialScope, { label: string; adds: boolean; description?: string; row?: string; isNew?: boolean }>> = {
  "r5dctl:write": { label: "Read only", adds: false },
  "remote:secrets": {
    label: "With your secrets",
    adds: true,
    description: "Your environment variables and secret files, your projects' variables and git access go with its commands. Your account doesn't.",
    row: "Connect this machine as a remote: agents run commands and file tools here.",
    isNew: true,
  },
};
const optionOf = (choice: AccessChoice) => (choice.narrower ? (CHOICE_OPTIONS[choice.scope] ?? { label: CREDENTIAL_SCOPE_LABELS[choice.narrower], adds: false }) : null);

/** The scopes every server grants: all but those a contract step adds
 * (Remote with secrets, Agent host), which need a database that takes them. */
const ALWAYS_GRANTED: readonly CredentialScope[] = CREDENTIAL_SCOPES.filter((scope) => !isContractScope(scope));

/** What this server grants (the settings' `installation.grantableScopes`), null until they load. */
export function useKnownGrantableScopes(): readonly CredentialScope[] | null {
  const settings = api.getSettings.useQuery({ queryKey: ["getSettings"], queryData: {} });
  return settings.data?.status === 200 ? settings.data.payload.installation.grantableScopes : null;
}

/** What this server grants (the settings' `installation.grantableScopes`);
 * only what every server grants until they load. */
export function useGrantableScopes(): readonly CredentialScope[] {
  return useKnownGrantableScopes() ?? ALWAYS_GRANTED;
}

/**
 * What the person chose: Full access, and the other choices, each at the
 * scope chosen for it (r5dctl:write, or r5dctl:read with Read only; remote,
 * or remote:secrets with With your secrets). The other choices stay picked
 * while Full access is checked, so clearing it shows them again.
 */
export type AccessSelection = { full: boolean; picks: readonly CredentialScope[] };

/** A selection of `scopes`, such as what a client asked for. With
 * `expandFull`, Full access picks every other choice too, so clearing it keeps
 * them all: Change access starts from everything the credential allows. Not
 * Agent host, which Full access allows but no one asked for. */
export function accessSelection(scopes: readonly string[] | null | undefined, { expandFull = false }: { expandFull?: boolean } = {}): AccessSelection {
  const normalized = normalizeCredentialScopes(scopes ?? []);
  if (!normalized.includes(FULL)) return { full: false, picks: normalized };
  return { full: true, picks: expandFull ? ACCESS_CHOICES.map((choice) => choice.scope).filter((scope) => !isOnRequestScope(scope)) : [] };
}

type Level = "off" | "narrow" | "wide";
const RANK: Record<Level, number> = { off: 0, narrow: 1, wide: 2 };
const lower = (left: Level, right: Level): Level => (RANK[left] <= RANK[right] ? left : right);

/** The level of `choice` that `scopes` allow. */
function levelAllowed(choice: AccessChoice, scopes: readonly string[]): Level {
  if (credentialAllows(scopes, choice.scope)) return "wide";
  return choice.narrower && credentialAllows(scopes, choice.narrower) ? "narrow" : "off";
}

const levelScopes = (choice: AccessChoice, level: Level): CredentialScope[] =>
  level === "wide" ? [choice.scope] : level === "narrow" && choice.narrower ? [choice.narrower] : [];

/** `selection` with `choice` at `level`. */
function withLevel(selection: AccessSelection, choice: AccessChoice, level: Level): AccessSelection {
  return { ...selection, picks: [...selection.picks.filter((scope) => scope !== choice.scope && scope !== choice.narrower), ...levelScopes(choice, level)] };
}

export type AccessBounds = {
  /** What the credential allows already: kept checked. */
  floor?: readonly string[] | null;
  /** The most it may keep: nothing beyond it is offered. */
  ceiling?: readonly string[] | null;
  /** What this server grants at all (`useGrantableScopes`); everything when absent. */
  offered?: readonly string[] | null;
  /** What the signing-in client asked for: a scope offered only on request (Agent host) is offered when it was asked
   * for, or is held (the floor or the ceiling names it). */
  requested?: readonly string[] | null;
};

/** A choice as shown: its level, at least the floor's (`min`) and at most the ceiling's and the offer's (`max`). */
type ShownChoice = { choice: AccessChoice; level: Level; min: Level; max: Level };

/** The scopes a stored set names, as an offer reads them. */
const knownHeld = (scopes: readonly string[] | null | undefined): CredentialScope[] => normalizeCredentialScopes(scopes ?? []);

/** What a selection shows and grants within its bounds. `scopes` is what it
 * grants, the floor included: the smallest equivalent set, empty when nothing
 * is chosen. */
export function resolveAccess(selection: AccessSelection, { floor, ceiling, offered: grantable, requested }: AccessBounds = {}) {
  const held = [...knownHeld(floor), ...knownHeld(ceiling)];
  // What a credential holds already, its database took: offered whatever the server says.
  const offered = grantable ? [...grantable, ...held] : null;
  // Agent host: where it was asked for or is held, never as one more choice.
  const onRequest = [...held, ...knownHeld(requested)];
  const fullOffered = (!ceiling || credentialAllows(ceiling, FULL)) && (!offered || offered.includes(FULL));
  const fullLocked = !!floor && credentialAllows(floor, FULL);
  const fullChecked = fullLocked || (fullOffered && selection.full);
  const choices: ShownChoice[] = ACCESS_CHOICES.map((choice) => {
    const min: Level = floor ? levelAllowed(choice, floor) : "off";
    // An offer lists scopes one by one: it allows a level only by naming its scope.
    const offeredLevel: Level =
      isOnRequestScope(choice.scope) && !onRequest.includes(choice.scope)
        ? "off"
        : !offered
          ? "wide"
          : offered.includes(choice.scope)
            ? "wide"
            : choice.narrower && offered.includes(choice.narrower)
              ? "narrow"
              : "off";
    const max: Level = lower(ceiling ? levelAllowed(choice, ceiling) : "wide", offeredLevel);
    const picked = levelAllowed(choice, selection.picks);
    const level = RANK[picked] < RANK[min] ? min : RANK[picked] > RANK[max] ? max : picked;
    return { choice, level, min, max };
  });
  const scopes: CredentialScope[] = fullChecked ? [FULL] : normalizeCredentialScopes(choices.flatMap(({ choice, level }) => levelScopes(choice, level)));
  return { full: { offered: fullOffered || fullLocked, locked: fullLocked, checked: fullChecked }, choices, scopes };
}

/** Whether two sets grant the same. */
export function sameAccess(left: readonly string[], right: readonly string[]): boolean {
  return normalizeCredentialScopes(left).join(" ") === normalizeCredentialScopes(right).join(" ");
}

/**
 * The choices as checkboxes, each with what it allows. Full access comes last,
 * in its own amber box with `fullWarning`: it can do everything the account
 * can, so it must never look like one more small option.
 */
export function CredentialAccessChoices({
  legend,
  selection,
  onChange,
  floor,
  ceiling,
  offered,
  requested,
  disabled = false,
  fullWarning,
}: {
  /** The group's name for screen readers, such as "Access for this sign-in". */
  legend: string;
  selection: AccessSelection;
  onChange: (next: AccessSelection) => void;
  floor?: readonly string[] | null;
  ceiling?: readonly string[] | null;
  /** What this server grants (`useGrantableScopes`): pass the same to `resolveAccess`. */
  offered?: readonly string[] | null;
  /** What the signing-in client asked for: marked Requested. */
  requested?: readonly string[] | null;
  disabled?: boolean;
  /** Under Full access: what whoever holds the credential could do with it. */
  fullWarning: ReactNode;
}) {
  const id = useId();
  const shown = resolveAccess(selection, { floor, ceiling, offered, requested });
  const asked = normalizeCredentialScopes(requested ?? []);
  const askedFull = asked.includes(FULL);
  const fullId = `${id}-full`;
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-2">
      <legend className="sr-only">{legend}</legend>
      <ul className="min-w-0 divide-y overflow-hidden rounded-lg border bg-card">
        {shown.choices
          .filter(({ max }) => max !== "off")
          .map(({ choice, level, min, max }) => {
            const included = shown.full.checked;
            const checked = included || level !== "off";
            const option = optionOf(choice);
            // The level the option sets: the wider one for an option that adds, the narrower otherwise.
            const optionLevel: Level = option?.adds ? "wide" : "narrow";
            const baseLevel: Level = option?.adds ? "narrow" : "wide";
            // The option switches when neither bound decides it; one the
            // bounds force stays in view, checked, so the row says so.
            const switchable = !!option && min !== "wide" && max === "wide";
            const optionShown = !!option && !included && checked && (switchable || level === optionLevel);
            const rowId = `${id}-${choice.scope}`;
            const askedLevel = askedFull ? "off" : levelAllowed(choice, asked);
            // The row's own scope: its narrower one when its option adds to it (Remote).
            const rowScope = option?.adds && choice.narrower ? choice.narrower : choice.scope;
            // What the row allows: all of it under Full access; for a choice whose
            // option adds, the row's base while the option can say what it adds,
            // else the narrower scope it is limited to; otherwise its level's scope.
            const description = included
              ? CREDENTIAL_SCOPE_DESCRIPTIONS[choice.scope]
              : option?.adds
                ? (switchable || level === optionLevel) && option.row
                  ? option.row
                  : CREDENTIAL_SCOPE_DESCRIPTIONS[level === "wide" ? choice.scope : rowScope]
                : CREDENTIAL_SCOPE_DESCRIPTIONS[level === "narrow" && choice.narrower ? choice.narrower : choice.scope];
            return (
              <li key={choice.scope} className="flex min-w-0 gap-3 px-3 py-3">
                <Checkbox
                  id={rowId}
                  checked={checked}
                  disabled={included || min !== "off"}
                  aria-describedby={`${rowId}-description`}
                  className="mt-0.5"
                  onCheckedChange={(value) => onChange(withLevel(selection, choice, value === true ? lower(baseLevel, max) : "off"))}
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <label htmlFor={rowId} className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-sm font-medium">{CREDENTIAL_SCOPE_LABELS[rowScope]}</span>
                    {included ? (
                      <StatusBadge title="Full access includes it">Included</StatusBadge>
                    ) : min !== "off" ? (
                      <StatusBadge title="The machine's sign-in allows it already">Already allowed</StatusBadge>
                    ) : askedLevel !== "off" ? (
                      <StatusBadge tone="info" title="The signing-in client asked for it">
                        Requested
                      </StatusBadge>
                    ) : null}
                  </label>
                  <p id={`${rowId}-description`} className="text-xs text-muted-foreground">
                    {description}
                  </p>
                  {optionShown && option && choice.narrower ? (
                    <div className={cn("flex min-w-0 gap-2 pt-1", option.description && "mt-1 rounded-md bg-muted/40 px-2.5 py-2")}>
                      <Checkbox
                        id={`${rowId}-option`}
                        checked={level === optionLevel}
                        disabled={!switchable}
                        aria-describedby={option.description ? `${rowId}-option-description` : undefined}
                        className={cn(option.description && "mt-0.5")}
                        onCheckedChange={(value) => onChange(withLevel(selection, choice, value === true ? optionLevel : baseLevel))}
                      />
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <label htmlFor={`${rowId}-option`} className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                          <span className={cn(option.description && "font-medium")}>{option.label}</span>
                          {option.adds && askedLevel === "wide" ? (
                            <StatusBadge tone="info" title="The signing-in client asked for it">
                              Requested
                            </StatusBadge>
                          ) : option.isNew ? (
                            <StatusBadge tone="info">New</StatusBadge>
                          ) : null}
                        </label>
                        {option.description ? (
                          <p id={`${rowId}-option-description`} className="text-xs text-muted-foreground">
                            {option.description}
                          </p>
                        ) : null}
                      </div>
                    </div>
                  ) : null}
                </div>
              </li>
            );
          })}
      </ul>
      {shown.full.offered ? (
        <div
          className={cn(
            "flex min-w-0 gap-3 rounded-lg border px-3 py-3 transition-colors",
            shown.full.checked ? "border-amber-500/60 bg-amber-500/10" : "border-amber-500/30 bg-card",
          )}
        >
          <Checkbox
            id={fullId}
            checked={shown.full.checked}
            disabled={shown.full.locked}
            aria-describedby={`${fullId}-description ${fullId}-warning`}
            className="mt-0.5"
            onCheckedChange={(value) => onChange({ ...selection, full: value === true })}
          />
          <div className="min-w-0 flex-1 space-y-1">
            <label htmlFor={fullId} className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <ShieldAlert aria-hidden className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span className="text-sm font-semibold">{CREDENTIAL_SCOPE_LABELS.full}</span>
              {shown.full.locked ? (
                <StatusBadge title="The machine's sign-in allows it already">Already allowed</StatusBadge>
              ) : askedFull ? (
                <StatusBadge tone="warn" title="The signing-in client asked for it">
                  Requested
                </StatusBadge>
              ) : null}
            </label>
            <p id={`${fullId}-description`} className="text-xs text-muted-foreground">
              {CREDENTIAL_SCOPE_DESCRIPTIONS.full}
            </p>
            <p id={`${fullId}-warning`} className="text-xs font-medium text-amber-800 dark:text-amber-300">
              {fullWarning}
            </p>
          </div>
        </div>
      ) : null}
    </fieldset>
  );
}
