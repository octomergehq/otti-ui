/** The way back from lost passkeys, inside a dialog: a code by email has them removed a day later. */
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PASSKEY_RESET_HOURS, type PasskeyReset } from "../../../shared/confirmation";
import { useWaiting } from "@/app/approvals/approvals";
import { requestPasskeyReset, sendPasskeyResetCode } from "./confirmation";
import { ConfirmCode } from "./ConfirmCode";

/** "Monday, 28 December at 14:05", in the person's own words for it. */
export const resetMoment = (reset: PasskeyReset) =>
  new Date(reset.dueAt).toLocaleString(undefined, { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

export function LostPasskeyDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-md">{open ? <LostPasskey onClose={onClose} /> : null}</DialogContent>
    </Dialog>
  );
}

export function LostPasskey({ onClose }: { onClose: () => void }) {
  // As it is now: another page or device of theirs may stop it meanwhile.
  const { passkeyReset: reset } = useWaiting();
  const [step, setStep] = useState<"ask" | "code">("ask");
  // It ended meanwhile, kept or done: nothing is left to say here.
  const told = useRef(false);
  useEffect(() => {
    if (reset) told.current = true;
    else if (told.current) onClose();
  }, [reset]);
  const close = (label: string) => (
    <Button type="button" variant="ghost" onClick={onClose}>
      {label}
    </Button>
  );
  return (
    <>
      <DialogHeader className="text-left">
        <DialogTitle>{reset ? "Your passkeys will be removed" : "Lost your passkey?"}</DialogTitle>
        <DialogDescription>
          {reset
            ? `On ${resetMoment(reset)}. From then on a code by email confirms it's you.`
            : `Look for it in iCloud, Google or your password manager first. If it's gone, a code by email removes your passkeys after ${PASSKEY_RESET_HOURS} hours.`}
        </DialogDescription>
      </DialogHeader>
      {reset ? (
        <div className="flex justify-end">{close("Close")}</div>
      ) : step === "code" ? (
        <ConfirmCode
          send={sendPasskeyResetCode}
          submit={async (code) => {
            await requestPasskeyReset(code);
            setStep("ask");
          }}
          aside={close("Cancel")}
        />
      ) : (
        <div className="flex justify-end gap-2">
          {close("Cancel")}
          <Button type="button" onClick={() => setStep("code")}>
            Send a code
          </Button>
        </div>
      )}
    </>
  );
}
