/**
 * What happens to a machine's sign-in when one of its clients leaves it:
 * Disconnect and Forget (MachineSignOutDialog) and Remove
 * (worker-remove-dialog.tsx) ask it the same way.
 *
 * When the sign-in serves more than this client (other clients registered
 * with it, or otti on that machine), there is a choice between two ways, each
 * with what it changes: take away only the access this client needs, so the
 * rest of the machine stays signed in, or sign the whole machine out. A
 * client that is offline may also keep the sign-in as it is (otti's
 * `--keep-sign-in`), where the caller allows it (`keep`): it only leaves your
 * lists, so it could connect again with that sign-in. Clients that need the
 * same access can't lose it one at a time, such as a machine's remote under
 * its old and its new label: when the other ways would sign anything else
 * out, keeping the sign-in is chosen first. A sign-in that serves only this
 * client is simply revoked, and the list says what that signs out. An
 * enrollment's sign-in connects only its label, so it is revoked too.
 * What each way does is `machineSignOutPlan`
 * (`@ricsam/r5d-api/credential-uses`), which otti and the server follow too.
 * Generic over the client, a `MachineUse`.
 */
import { useEffect, useId, useState, type ReactNode } from "react";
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
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { cn } from "@/lib/utils";
import { useGrantableScopes } from "@/app/components/CredentialAccessChoices";
import { displayName, type MachineNamer, type MachineSignIn } from "./machine-sign-in";
import { remoteAccessLevel } from "./remote-access";

/** What happens to the sign-in: `only` the access this client needs goes (`machineSignOutPlan`'s "only"),
 * `keep` nothing changes (for a client that is offline: otti's `--keep-sign-in`), `whole` it is revoked. */
export type SignOutWay = "only" | "keep" | "whole";

/** Whether a plan signs out anything besides the client itself: another client of the sign-in, or otti on the machine. */
const signsOutOthers = (plan: MachineSignOutPlan) => plan.signedOut.length > 0 || plan.otti === "signed_out";

/** Whether the sign-in may stay as it is: it serves something besides `use`, another client registered with it or
 * otti on that machine. Forget and Remove offer it then, for a client that is offline; their texts say so too. */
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
  /** The way you picked; until then the one that fits the sign-in. */
  way: SignOutWay;
  choose: (way: SignOutWay) => void;
  /** Whether the sign-in serves more than this client, so that there is a choice; otherwise it is revoked. */
  choosing: boolean;
  /** What the chosen way does to the sign-in; null when it stays as it is (`keep`) or none is listed. */
  plan: MachineSignOutPlan | null;
  /** Each way, as otti's forget does them: `only` narrows when the rest of the machine still needs the sign-in. */
  only: MachineSignOutPlan | null;
  whole: MachineSignOutPlan | null;
  /** Whether keeping the sign-in is offered. */
  keepable: boolean;
};

/**
 * How `use`'s sign-in changes: the ways there are and the one chosen.
 * `keep`: whether this confirmation may leave the sign-in as it is (for a
 * client that is offline). `active`: false while the confirmation is closed,
 * which forgets a choice, so that each opening starts from the way that fits.
 */
export function useSignInChoice({ use, signIn, keep, active }: { use: MachineUse; signIn: MachineSignIn | null; keep: boolean; active: boolean }): SignInChoice {
  const [chosen, setChosen] = useState<SignOutWay | null>(null);
  useEffect(() => {
    if (!active) setChosen(null);
  }, [active]);
  // What this server grants: a remote that loses Full access keeps Remote with secrets only once its database takes it.
  const grantable = useGrantableScopes();
  const only = signIn ? machineSignOutPlan(signIn, use, "only", grantable) : null;
  const whole = signIn ? machineSignOutPlan(signIn, use, "whole") : null;
  const shared = only?.action === "narrow";
  // The sign-in can stay as it is when something else uses it. It comes first when the least the other ways
  // change signs anything else out: clients that need the same access lose it together.
  const keepable = keep && canKeepSignIn(signIn, use);
  const keepFirst = keepable && !!whole && signsOutOthers(shared && only ? only : whole);
  const offered = (candidate: SignOutWay) => (candidate === "only" ? shared : candidate === "keep" ? keepable : true);
  const way: SignOutWay = chosen && offered(chosen) ? chosen : keepFirst ? "keep" : shared ? "only" : "whole";
  return { way, choose: setChosen, choosing: shared || keepable, plan: way === "keep" ? null : way === "only" ? only : whole, only, whole, keepable };
}

/**
 * The sign-in part of a confirmation, for `signIn` (listed): with a choice,
 * an intro and the ways as radio cards; without one, what revoking it signs
 * out. `verb` starts the "only" way's title ("Disconnect", "Forget",
 * "Remove") and `gerund` the revoke's intro ("Disconnecting revokes that
 * sign-in:"); `leaving` is what the client does once its sign-in is revoked
 * ("disconnects now." or "can't reconnect."), and `gone` what can no longer
 * happen there (by default what agents can't do and where its chats go).
 * `lead` comes first in the intro, such as which sign-in it is
 * (`signInIntro`). Texts call `use` by its `name`, and other clients as
 * `nameOf` says. Its parts are siblings (a fragment), so that they follow the
 * caller's spacing.
 */
export function SignInChoices({
  use,
  signIn,
  choice,
  verb,
  gerund,
  leaving,
  gone,
  lead,
  nameOf,
  disabled = false,
}: {
  use: MachineUse;
  signIn: MachineSignIn;
  choice: SignInChoice;
  verb: string;
  gerund: string;
  leaving: string;
  gone?: string;
  lead?: ReactNode;
  nameOf?: MachineNamer;
  disabled?: boolean;
}) {
  const id = useId();
  const name = displayName(use, nameOf);
  const label = name(use);
  const kindAndName = (client: Pick<MachineUse, "kind" | "label">) => `${client.kind} ${name(client)}`;
  const { way, only, whole, keepable, choosing } = choice;
  const shared = only?.action === "narrow";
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

  const choices: Array<{ value: SignOutWay; title: string; body: ReactNode }> = [];
  if (keepable)
    choices.push({
      value: "keep",
      title: "Keep the sign-in",
      body: (
        <>
          <p>
            Takes nothing away; {signIn.name} keeps {describeCredentialScopes(signIn.scopes)}.
          </p>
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
            <li>
              <b>{label}</b> comes back if it connects with that sign-in again.
            </li>
          </ul>
        </>
      ),
    });
  if (shared && only)
    choices.push({
      value: "only",
      title: `${verb} only ${label}`,
      body: (
        <>
          <p>
            Takes away what it needs ({CREDENTIAL_SCOPE_LABELS[taken]}); {signIn.name} keeps {describeCredentialScopes(only.keeps)}.
          </p>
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
  choices.push({ value: "whole", title: "Sign the whole machine out", body: <div className="mt-0.5">{wholeList}</div> });
  return (
    <>
      <p className="text-[13px] text-muted-foreground">
        {leadText}
        That sign-in serves more than this machine&apos;s {use.kind}:
      </p>
      <RadioGroup value={way} onValueChange={(value) => choice.choose(value as SignOutWay)} aria-label={`How to ${verb.toLowerCase()} ${label}`} className="gap-2" disabled={disabled}>
        {choices.map((option) => (
          <label
            key={option.value}
            htmlFor={`${id}-${option.value}`}
            className={cn(
              "flex min-w-0 cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2.5 text-xs text-muted-foreground transition-colors [overflow-wrap:anywhere] hover:border-foreground/30 [&_b]:font-semibold [&_b]:text-foreground",
              way === option.value && "border-primary bg-primary/[0.04] ring-1 ring-primary/45",
            )}
          >
            <RadioGroupItem id={`${id}-${option.value}`} value={option.value} className="mt-px" />
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-semibold text-foreground">{option.title}</span>
              {option.body}
            </span>
          </label>
        ))}
      </RadioGroup>
    </>
  );
}
