/**
 * This page's proof that its person confirmed it's them (shared/confirmation.ts). In memory only: a reload, another tab
 * and whatever else is signed in as them confirms it again.
 */
import { serverNow } from "@/platform-lib/server-clock";
import { CONFIRMATION_HEADER, type ConfirmationProof } from "../../../shared/confirmation";

let proof: ConfirmationProof | null = null;

export function keepProof(next: ConfirmationProof | null): void {
  proof = next;
}

/** The proof's header, for a request to this server. */
export const proofHeaders = (): Record<string, string> => (proof && Date.parse(proof.until) > serverNow() ? { [CONFIRMATION_HEADER]: proof.token } : {});
