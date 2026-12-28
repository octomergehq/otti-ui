/**
 * "Confirm it's you", over the page whose call waits for it (questions.ts): the person's passkey, or the code sent to
 * their email. The call goes on once it is confirmed. Rendered once, by the app's layout.
 */
import { useState, useSyncExternalStore } from "react";
import { Fingerprint, Loader2, ShieldCheck } from "lucide-react";
import { askForRecentSignIn } from "@/app/recent-sign-in-requests";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { ConfirmationAnswer, ConfirmationRequest } from "../../../shared/confirmation";
import { ConfirmCode } from "./ConfirmCode";
import { confirmIdentity, pageQuestions, sendConfirmationCode } from "./confirmation";
import { LostPasskey } from "./LostPasskey";
import { confirmWithPasskey, passkeyErrorText, type PasskeyQuestions } from "./passkey-answer";
import { openQuestion, subscribeToQuestion } from "./questions";

export function ConfirmDialog() {
  const open = useSyncExternalStore(subscribeToQuestion, openQuestion, () => null);
  return (
    <Dialog open={open !== null} onOpenChange={(next) => !next && open?.settle(false)}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-md">{open ? <Question key={open.request.ask} request={open.request} settle={open.settle} /> : null}</DialogContent>
    </Dialog>
  );
}

function Question({ request, settle }: { request: ConfirmationRequest; settle: (confirmed: boolean) => void }) {
  const [lost, setLost] = useState(false);
  if (lost) return <LostPasskey onClose={() => settle(false)} />;
  const cancel = (
    <Button type="button" variant="ghost" onClick={() => settle(false)}>
      Cancel
    </Button>
  );
  return (
    <>
      <DialogHeader className="text-left">
        <DialogTitle className="flex items-center gap-2">
          <ShieldCheck aria-hidden className="size-5 text-muted-foreground" />
          Confirm it's you
        </DialogTitle>
        <DialogDescription>To {request.what}.</DialogDescription>
      </DialogHeader>
      {request.methods[0] === "passkey" ? (
        <ConfirmPasskey
          label="Use your passkey"
          questions={pageQuestions(request)}
          submit={async (answer) => {
            await confirmIdentity(answer);
            settle(true);
          }}
          aside={
            <>
              {request.methods.includes("sign_in") ? (
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  className="h-auto px-0 text-muted-foreground"
                  onClick={() => {
                    settle(false);
                    askForRecentSignIn({ what: request.what });
                  }}
                >
                  Sign in again instead
                </Button>
              ) : (
                <Button type="button" variant="link" size="sm" className="h-auto px-0 text-muted-foreground" onClick={() => setLost(true)}>
                  I lost my passkey
                </Button>
              )}
              {cancel}
            </>
          }
        />
      ) : (
        <ConfirmCode
          send={() => sendConfirmationCode(request)}
          submit={async (code) => {
            await confirmIdentity({ code });
            settle(true);
          }}
          aside={cancel}
        />
      )}
    </>
  );
}

/** The button that asks the passkey, with why it didn't confirm it. */
export function ConfirmPasskey({
  label,
  questions,
  submit,
  aside,
  disabled = false,
}: {
  label: string;
  questions: PasskeyQuestions;
  submit: (answer: ConfirmationAnswer) => Promise<void>;
  aside?: React.ReactNode;
  disabled?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ask = async () => {
    setBusy(true);
    setError(null);
    try {
      await confirmWithPasskey(questions, submit);
    } catch (cause) {
      setError(passkeyErrorText(cause, "Your passkey didn't confirm it. Try again."));
    }
    setBusy(false);
  };
  return (
    <div className="space-y-3">
      <Button type="button" className="h-11 w-full" disabled={busy || disabled} onClick={() => void ask()}>
        {busy ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <Fingerprint aria-hidden className="size-4" />}
        {label}
      </Button>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {aside ? <div className="flex min-h-9 items-center justify-between gap-3">{aside}</div> : null}
    </div>
  );
}
