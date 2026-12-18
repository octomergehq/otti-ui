/**
 * Disconnect or Forget a machine's client, asked
 * first. Disconnect signs it out: its sign-in is revoked, so it can't come
 * back on its own. Forget, for a machine that is offline, also takes it off
 * your lists (`forget`, the kind's own server call) before its sign-in goes.
 * Workers and remotes have Remove instead of Forget
 * (src/app/chat/worker-remove-dialog.tsx); browsers keep it.
 *
 * What happens to the sign-in is SignInChoices.tsx's, which Remove shares:
 * when the sign-in serves more than this client, take away only the access
 * this client needs or sign the whole machine out, and for Forget a third
 * way, keeping the sign-in as it is (otti's `--keep-sign-in`), chosen first
 * when the other ways would sign anything else out. Generic over the client,
 * a `MachineUse`.
 */
import { useState, type ReactNode } from "react";
import { Info, Loader2 } from "lucide-react";
import { describeCredentialScopes } from "@ricsam/r5d-api/credential-scopes";
import type { MachineUse } from "@ricsam/r5d-api/credential-uses";
import { apiErrorMessage } from "@/api/api-error";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { displayName, narrowSignIn, refreshMachineLists, revokeSignIn, type MachineNamer, type MachineSignIn } from "./machine-sign-in";
import { Consequence, SignInChoices, signInIntro, useSignInChoice } from "./SignInChoices";

export type SignOutAction = "disconnect" | "forget";

/**
 * The confirmation. `action` opens it (null closes it); `signIn` is the
 * client's sign-in (null when none is listed: Forget then only forgets).
 * `forget`: what takes the client off your lists (Forget only), run before
 * its sign-in changes: the kind's server call, with whatever the caller's
 * own part of the confirmation (`children`, shown before the buttons, such as
 * a choice) asked for. `againHint`: how to use it again, such as where the
 * Add dialog is. Texts call `use` by its `name`, and other clients as
 * `nameOf` says.
 */
export function MachineSignOutDialog({
  use,
  action,
  signIn,
  onOpenChange,
  forget,
  againHint,
  onDone,
  nameOf,
  children,
}: {
  use: MachineUse;
  action: SignOutAction | null;
  signIn: MachineSignIn | null;
  onOpenChange: (open: boolean) => void;
  forget?: () => Promise<unknown>;
  againHint?: ReactNode;
  onDone?: () => void;
  nameOf?: MachineNamer;
  children?: ReactNode;
}) {
  const label = displayName(use, nameOf)(use);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const forgetting = action === "forget";
  // Only Forget may keep the sign-in: a client that disconnects must lose it.
  const choice = useSignInChoice({ use, signIn, keep: forgetting, active: action !== null });
  const { way, plan, choosing } = choice;
  const verb = forgetting ? "Forget" : "Disconnect";
  const possible = forgetting ? !!forget : !!signIn;

  const confirm = async () => {
    if (busy || !possible) return;
    setBusy(true);
    setError(null);
    try {
      if (forgetting) await forget!();
      if (signIn && plan) {
        if (plan.action === "narrow") await narrowSignIn(signIn, plan.keeps);
        else await revokeSignIn(signIn);
      }
      toast(
        forgetting ? `Forgot ${label}` : `Disconnected ${label}`,
        signIn
          ? {
              description: !plan
                ? `Its sign-in “${signIn.name}” is unchanged.`
                : plan.action === "narrow"
                  ? `${signIn.name} keeps ${describeCredentialScopes(plan.keeps)}.`
                  : `Revoked the sign-in “${signIn.name}”.`,
            }
          : undefined,
      );
      refreshMachineLists();
      onOpenChange(false);
      onDone?.();
    } catch (cause) {
      setError(apiErrorMessage(cause, forgetting ? `Could not forget ${label}.` : `Could not disconnect ${label}.`));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AlertDialog open={action !== null} onOpenChange={(open) => !busy && onOpenChange(open)}>
      {/* One column no wider than the panel: a long name wraps instead of widening it; a panel taller than the screen scrolls. */}
      <AlertDialogContent className="max-h-[calc(100dvh-2rem)] grid-cols-[minmax(0,1fr)] overflow-y-auto sm:max-w-[480px]">
        <AlertDialogHeader className="text-left">
          <AlertDialogTitle className="text-[16.5px] [overflow-wrap:anywhere]">
            {verb} {label}?
          </AlertDialogTitle>
          <AlertDialogDescription className="text-[13px] [overflow-wrap:anywhere]">
            {!signIn
              ? forgetting
                ? "Its sign-in isn't listed: it may have been revoked already. This takes it off your lists."
                : "Its sign-in isn't listed, so there is nothing to revoke here: Settings → CLI & API lists your sign-ins."
              : signInIntro(signIn)}
          </AlertDialogDescription>
        </AlertDialogHeader>

        {forgetting ? (
          <ul className="flex flex-col gap-1.5">
            <Consequence icon={Info}>
              It leaves your lists. Chats keep the history of what ran there; its registration and update history is deleted.
            </Consequence>
          </ul>
        ) : null}

        {signIn ? (
          <SignInChoices
            use={use}
            signIn={signIn}
            choice={choice}
            verb={verb}
            gerund={forgetting ? "Forgetting" : "Disconnecting"}
            leaving={forgetting ? "can't reconnect." : "disconnects now."}
            nameOf={nameOf}
            disabled={busy}
          />
        ) : null}

        {children}

        {/* A kept sign-in needs no new one: the Keep choice says how the client comes back. */}
        {againHint && way !== "keep" ? (
          <ul className="flex flex-col gap-1.5">
            <Consequence icon={Info}>{againHint}</Consequence>
          </ul>
        ) : null}

        {error ? (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
          <Button
            type="button"
            variant="destructive"
            // A long name wraps inside the button rather than pushing it out of the panel.
            className="h-auto min-h-9 min-w-0 shrink whitespace-normal text-center [overflow-wrap:anywhere]"
            disabled={busy || !possible}
            onClick={() => void confirm()}
          >
            {busy ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
            {choosing && way === "whole" ? "Sign the machine out" : `${verb} ${label}`}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
