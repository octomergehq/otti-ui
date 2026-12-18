/**
 * A connect dialog's sign-in step (CommandSteps.tsx): the client's `auth`
 * command paired with the dialog (PairedSignIn.tsx), and under it the
 * sign-in it starts, approved in place by picking the code the terminal
 * shows, with the same decision Settings shows. Generic: "Add a worker or
 * remote" passes `useDevicePairing({ client: "r5d-worker", remote })` and
 * "Connect a browser" `{ client: "r5d-browser" }`; in a panel of a page (the
 * onboarding's Worker step) it says so (`where`). `pairingProgress(pairing)`
 * says how far the command got, for the steps' check marks and the footer.
 */
import { pairedCommand, PairedSignInApproval, type DevicePairing } from "@/app/components/PairedSignIn";
import { CommandBlock } from "./CommandSteps";

export function PairedCommand({
  command,
  pairing,
  label = "sign-in command",
  where = "dialog",
}: {
  command: string;
  pairing: DevicePairing;
  label?: string;
  /** What the command is paired with, while the pairing is made. */
  where?: "dialog" | "page";
}) {
  const paired = pairedCommand(command, pairing);
  return (
    <>
      <CommandBlock command={paired} label={label} placeholder={`Pairing the sign-in command with this ${where}…`} loading={!paired} />
      <PairedSignInApproval pairing={pairing} variant="inline" />
    </>
  );
}
