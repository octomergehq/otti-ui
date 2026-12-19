/**
 * What happens to a machine's sign-in when one of its clients is shut down or
 * removed: the Shut down or remove forms of workers and remotes
 * (worker-remove-dialog.tsx) and of browsers (browser-shutdown-dialog.tsx)
 * ask it the same way.
 *
 * The ways, from what changes least: keep the sign-in as it is (otti's
 * `--keep-sign-in`), so the client connects again when it starts with it;
 * take away only the access this client needs, so the rest of the machine
 * stays signed in (offered when the sign-in serves more than this client:
 * other clients registered with it, or otti on that machine); or revoke it,
 * which signs the whole machine out. Keeping it is offered where the caller
 * allows it (`keep`: a client that can't be asked to stop only stops once its
 * sign-in changes), and chosen first for a shutdown (`preferKeep`) and when
 * anything else uses the sign-in. Clients that need the same access can't
 * lose it one at a time, such as a machine's remote under its old and its new
 * label. An enrollment's sign-in connects only its label, so taking away its
 * access revokes it. What each way does is `machineSignOutPlan`
 * (`@ricsam/r5d-api/credential-uses`), which otti and the server follow too.
 * Generic over the client, a `MachineUse`.
 */
import { useEffect, useState, type ReactNode } from "react";
import { Info, Power, SquareTerminal } from "lucide-react";
import { CREDENTIAL_CLIENT_LABELS, CREDENTIAL_SCOPE_LABELS, describeCredentialScopes } from "@ricsam/r5d-api/credential-scopes";
import {
  LOSS_TEXT,
  MACHINE_NEEDS,
  machineSignOutPlan,
  otherUses,
  ottiUses,
  type CredentialUseKind,
  type MachineSignOutPlan,
  type MachineUse,
  type SignInAccess,
} from "@ricsam/r5d-api/credential-uses";
import { useGrantableScopes } from "@/app/components/CredentialAccessChoices";
import { ChoiceCards, type ChoiceCard } from "./ChoiceCards";
import { displayName, type MachineNamer, type MachineSignIn } from "./machine-sign-in";
import { remoteAccessLevel } from "./remote-access";

/** What happens to the sign-in: `only` the access this client needs goes (`machineSignOutPlan`'s "only"),
 * `keep` nothing changes (otti's `--keep-sign-in`), `whole` it is revoked. */
export type SignOutWay = "only" | "keep" | "whole";

/** Whether the sign-in serves something besides `use`: another client registered with it, or otti on that machine. */
export const canKeepSignIn = (signIn: SignInAccess | null, use: Pick<MachineUse, "kind" | "label">) =>
  !!signIn && (otherUses(signIn, use).length > 0 || ottiUses(signIn));

/** What the client can no longer do once it is signed out, by kind. */
const GONE: Record<CredentialUseKind, string> = {
  worker: "Agents can't run there, and its chats wait for it or move to another worker.",
  remote: "Agents can't run commands there.",
  browser: "Agents can't use it.",
};

/** "It is signed in as “MacBook”." or "It uses the API key “ci”.": which sign-in a confirmation is about. */
export const signInIntro = (signIn: MachineSignIn) => (signIn.type === "api_key" ? `It uses the API key “${signIn.name}”.` : `It is signed in as “${signIn.name}”.`);

/** One line of what a confirmation changes, with its icon; `<b>` in it names things. Put them in a `<ul>`. */
export function Consequence({ icon: Icon, children }: { icon: typeof Info; children: ReactNode }) {
  return (
    <li className="flex items-start gap-[9px] text-[12.5px] leading-[1.45] text-muted-foreground [&_b]:font-semibold [&_b]:text-foreground">
      <Icon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
      <span className="min-w-0 [overflow-wrap:anywhere]">{children}</span>
    </li>
  );
}

/** The ways a confirmation offers for `use`'s sign-in, and the one chosen. */
export type SignInChoice = {
  /** The way you picked; until then the one that fits. */
  way: SignOutWay;
  choose: (way: SignOutWay) => void;
  /** Whether there is a choice; otherwise the sign-in is revoked. */
  choosing: boolean;
  /** What the chosen way does to the sign-in; null when it stays as it is (`keep`) or none is listed. */
  plan: MachineSignOutPlan | null;
  /** Each way, as otti's does them: `only` narrows when the rest of the machine still needs the sign-in. */
  only: MachineSignOutPlan | null;
  whole: MachineSignOutPlan | null;
  /** Whether keeping the sign-in is offered. */
  keepable: boolean;
  /** Whether anything besides this client uses the sign-in (`canKeepSignIn`). */
  shared: boolean;
};

/**
 * How `use`'s sign-in changes: the ways there are and the one chosen. `keep`:
 * whether this confirmation may leave the sign-in as it is. `preferKeep`:
 * keeping it comes first (a shutdown); otherwise it does when anything else
 * uses the sign-in, and else taking away this client's access does. `active`:
 * false while the confirmation is closed, which forgets a choice, so that
 * each opening starts from the way that fits.
 */
export function useSignInChoice({
  use,
  signIn,
  keep,
  active,
  preferKeep = false,
}: {
  use: MachineUse;
  signIn: MachineSignIn | null;
  keep: boolean;
  active: boolean;
  preferKeep?: boolean;
}): SignInChoice {
  const [chosen, setChosen] = useState<SignOutWay | null>(null);
  useEffect(() => {
    if (!active) setChosen(null);
  }, [active]);
  // What this server grants: a remote that loses Full access keeps Remote with secrets only once its database takes it.
  const grantable = useGrantableScopes();
  const only = signIn ? machineSignOutPlan(signIn, use, "only", grantable) : null;
  const whole = signIn ? machineSignOutPlan(signIn, use, "whole") : null;
  const narrows = only?.action === "narrow";
  const shared = canKeepSignIn(signIn, use);
  const keepable = keep && !!signIn;
  const offered = (candidate: SignOutWay) => (candidate === "only" ? narrows : candidate === "keep" ? keepable : true);
  const fitting: SignOutWay = keepable && (preferKeep || shared) ? "keep" : narrows ? "only" : "whole";
  const way: SignOutWay = chosen && offered(chosen) ? chosen : fitting;
  return { way, choose: setChosen, choosing: narrows || keepable, plan: way === "keep" ? null : way === "only" ? only : whole, only, whole, keepable, shared };
}

/**
 * The sign-in part of a confirmation, for `signIn` (listed): with a choice,
 * an intro and the ways as radio cards; without one, what revoking it signs
 * out. `gerund` starts the revoke's intro ("Removing revokes that sign-in:");
 * `leaving` is what the client does once its sign-in is revoked
 * ("disconnects now." or "can't reconnect."), and `gone` what can no longer
 * happen there (by default what agents can't do and where its chats go).
 * `keepNote` says when the client comes back with a kept sign-in. `lead`
 * comes first in the intro, such as which sign-in it is (`signInIntro`).
 * Texts call `use` by its `name`, and other clients as `nameOf` says. Its
 * parts are siblings (a fragment), so that they follow the caller's spacing.
 */
export function SignInChoices({
  use,
  signIn,
  choice,
  gerund,
  leaving,
  gone,
  keepNote,
  lead,
  nameOf,
  disabled = false,
}: {
  use: MachineUse;
  signIn: MachineSignIn;
  choice: SignInChoice;
  gerund: string;
  leaving: string;
  gone?: string;
  keepNote: ReactNode;
  lead?: ReactNode;
  nameOf?: MachineNamer;
  disabled?: boolean;
}) {
  const name = displayName(use, nameOf);
  const label = name(use);
  const kindAndName = (client: Pick<MachineUse, "kind" | "label">) => `${client.kind} ${name(client)}`;
  const { way, only, whole, keepable, choosing, shared } = choice;
  const narrows = only?.action === "narrow";
  // What it takes away: what it needs, and for a remote its level (Full access, Remote with secrets or Remote).
  const taken = (use.kind === "remote" ? remoteAccessLevel(signIn.scopes)?.scope : null) ?? MACHINE_NEEDS[use.kind];
  // What else the sign-in serves: other clients registered with it, and otti on the machine.
  const others = otherUses(signIn, use);
  const ottiThere = ottiUses(signIn);
  const leadText = lead ? <>{lead} </> : null;

  const wholeList = (
    <ul className="flex flex-col gap-1.5">
      <Consequence icon={Power}>
        <b>{label}</b> ({use.kind}) {leaving} {gone ?? GONE[use.kind]}
      </Consequence>
      {(whole?.signedOut ?? []).map((other) => (
        <Consequence key={`${other.kind}:${other.label}`} icon={Power}>
          <b>{kindAndName(other)}</b> {other.live ? "disconnects too." : "can't reconnect either."}
        </Consequence>
      ))}
      {whole?.otti === "signed_out" ? (
        <Consequence icon={SquareTerminal}>
          <b>{CREDENTIAL_CLIENT_LABELS.r5dctl}</b> on {signIn.name} is signed out too.
        </Consequence>
      ) : null}
    </ul>
  );

  if (!choosing)
    return (
      <div className="flex flex-col gap-1.5">
        <p className="text-[13px] text-muted-foreground">
          {leadText}
          {gerund} revokes that sign-in:
        </p>
        {wholeList}
      </div>
    );

  const choices: Array<ChoiceCard<SignOutWay>> = [];
  if (keepable)
    choices.push({
      value: "keep",
      title: "Keep the sign-in",
      body: (
        <>
          <span className="block">
            Takes nothing away; {signIn.name} keeps {describeCredentialScopes(signIn.scopes)}.
          </span>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            {others.map((other) => (
              <li key={`${other.kind}:${other.label}`}>
                <b>{kindAndName(other)}</b> stays signed in.
              </li>
            ))}
            {ottiThere ? (
              <li>
                <b>{CREDENTIAL_CLIENT_LABELS.r5dctl}</b> on {signIn.name} stays signed in.
              </li>
            ) : null}
            <li>{keepNote}</li>
          </ul>
        </>
      ),
    });
  if (narrows && only)
    choices.push({
      value: "only",
      title: `Take away only ${label}'s access`,
      body: (
        <>
          <span className="block">
            Takes away what it needs ({CREDENTIAL_SCOPE_LABELS[taken]}); {signIn.name} keeps {describeCredentialScopes(only.keeps)}.
          </span>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            {only.losses.map((scope) => (
              <li key={scope}>{LOSS_TEXT[scope]}</li>
            ))}
            {only.signedOut.map((other) => (
              <li key={`${other.kind}:${other.label}`}>
                <b>{kindAndName(other)}</b> disconnects too.
              </li>
            ))}
            {only.restricted.map((other) => (
              <li key={`${other.kind}:${other.label}`}>
                <b>{kindAndName(other)}</b> becomes restricted: none of your credentials reach it.
              </li>
            ))}
            {only.keepSecrets.map((other) => (
              <li key={`${other.kind}:${other.label}`}>
                <b>{kindAndName(other)}</b> keeps your secrets, but not Full access: {CREDENTIAL_CLIENT_LABELS.r5dctl} no longer works in its commands.
              </li>
            ))}
          </ul>
        </>
      ),
    });
  choices.push({ value: "whole", title: shared ? "Sign the whole machine out" : "Revoke the sign-in", body: <span className="mt-0.5 block">{wholeList}</span> });
  return (
    <>
      <p className="text-[13px] text-muted-foreground">
        {leadText}
        {shared ? <>That sign-in serves more than this machine&apos;s {use.kind}:</> : "What happens to that sign-in:"}
      </p>
      <ChoiceCards value={way} onChange={choice.choose} label={`What happens to ${label}'s sign-in`} options={choices} disabled={disabled} />
    </>
  );
}
