/**
 * The emailed code: sends one, then takes its digits and submits them by itself once all are typed. The browser and the
 * phone offer the code from the email where they can (`one-time-code`).
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { REGEXP_ONLY_DIGITS } from "input-otp";
import { Loader2, Mail } from "lucide-react";
import { apiErrorCode, apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { CONFIRMATION_CODE_LENGTH, CONFIRMATION_ERRORS } from "../../../shared/confirmation";

/** The server's words, or that the request didn't get through. */
const failureText = (cause: unknown, failed: string) => (cause instanceof TypeError ? `${failed} Check your connection and try again.` : apiErrorMessage(cause, `${failed} Try again.`));

/** `aside` stands beside "Send a new code": the way out. */
export function ConfirmCode({ send, submit, aside }: { send: () => Promise<{ email: string; uncertain: boolean }>; submit: (code: string) => Promise<void>; aside?: ReactNode }) {
  const [sent, setSent] = useState<{ email: string; uncertain: boolean } | null>(null);
  const sentTo = sent?.email ?? null;
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<"sending" | "checking" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);

  const sendCode = async () => {
    setBusy("sending");
    setError(null);
    setCode("");
    try {
      setSent(await send());
    } catch (cause) {
      setError(failureText(cause, "The code couldn't be sent."));
    }
    setBusy(null);
  };
  // One code is sent as this opens; React's development mode mounts twice.
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    void sendCode();
  }, []);
  useEffect(() => {
    if (sentTo && !busy) field.current?.focus();
  }, [sentTo, busy]);

  const check = async (typed: string) => {
    if (busy) return;
    setBusy("checking");
    setError(null);
    try {
      await submit(typed);
    } catch (cause) {
      setError(failureText(cause, "The code couldn't be checked."));
      if (apiErrorCode(cause) === CONFIRMATION_ERRORS.codeWrong || apiErrorCode(cause) === CONFIRMATION_ERRORS.codeGone) setCode("");
    }
    setBusy(null);
  };

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">{sent ? `Type the code sent to ${sent.email}.${sent.uncertain ? " If no email comes, send a new code." : ""}` : busy === "sending" ? "Sending a code to your email…" : null}</p>
      {sentTo ? (
        <InputOTP
          ref={field}
          maxLength={CONFIRMATION_CODE_LENGTH}
          pattern={REGEXP_ONLY_DIGITS}
          inputMode="numeric"
          autoComplete="one-time-code"
          aria-label="Code"
          aria-invalid={error ? true : undefined}
          value={code}
          disabled={busy !== null}
          onChange={setCode}
          onComplete={(typed: string) => void check(typed)}
          // Else the library widens the field past its box for a password manager's badge, and a dialog around it scrolls.
          pushPasswordManagerStrategy="none"
        >
          <InputOTPGroup className="w-full">
            {Array.from({ length: CONFIRMATION_CODE_LENGTH }, (_, index) => (
              <InputOTPSlot key={index} index={index} className="h-12 min-w-0 flex-1 text-lg tabular-nums" aria-invalid={error ? true : undefined} />
            ))}
          </InputOTPGroup>
        </InputOTP>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <div className="flex min-h-9 items-center justify-between gap-3">
        <Button type="button" variant="link" size="sm" className="h-auto px-0 text-muted-foreground has-[>svg]:px-0" disabled={busy !== null} onClick={() => void sendCode()}>
          {busy ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <Mail aria-hidden className="size-4" />}
          {busy === "checking" ? "Checking" : busy === "sending" ? "Sending" : sent ? "Send a new code" : "Send a code"}
        </Button>
        {aside}
      </div>
    </div>
  );
}
