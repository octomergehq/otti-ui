/**
 * The calls behind "Confirm it's you" on a page, and the account's passkeys. Everything here is a browser's: the
 * desktop app's window has no browser session, so its page opens these in the browser.
 */
import { api, client, queryClient } from "@/api/client";
import { WAITING_KEY } from "@/app/approvals/approvals";
import type { ConfirmationAnswer, ConfirmationRequest, Passkey, PasskeyAnswer } from "../../../shared/confirmation";
import type { PasskeyQuestions } from "./passkey-answer";
import { keepProof } from "./proof";

export const sendConfirmationCode = async (request: ConfirmationRequest) => (await client.sendConfirmationCode({ body: { ask: request.ask } })).payload;
/** Where a page's confirmation gets the passkey's question. */
export const pageQuestions = (request: ConfirmationRequest): PasskeyQuestions => ({
  ask: async () => (await client.askConfirmationPasskey({})).payload,
  openSheet: async () => (await client.openConfirmationSheet({ body: { ask: request.ask } })).payload.ticket,
});
/** Hands the answer in: the page holds its proof from then on. */
export async function confirmIdentity(answer: ConfirmationAnswer): Promise<void> {
  keepProof((await client.confirmIdentity({ body: answer })).payload);
}

const PASSKEYS_KEY = ["getPasskeys"] as const;
/** What the messages about the account's passkeys have in common: the next one replaces the last. */
export const PASSKEY_TOASTS = "passkeys";

export function usePasskeys() {
  return api.getPasskeys.useQuery({ queryKey: [...PASSKEYS_KEY], queryData: {} });
}
/** Reads the passkeys again, whether their removal waits, and the session, which says how the account confirms. */
async function refresh(): Promise<void> {
  await Promise.all([PASSKEYS_KEY, WAITING_KEY, ["auth", "session"]].map((queryKey) => queryClient.invalidateQueries({ queryKey: [...queryKey] })));
}

export const askNewPasskey = async () => (await client.askNewPasskey({})).payload;
/** Sends a change of the passkeys. The page then shows how they are, also when the answer got lost. */
async function change<T>(send: () => Promise<T>): Promise<T> {
  try {
    return await send();
  } finally {
    await refresh();
  }
}
export const addPasskey = (answer: PasskeyAnswer): Promise<Passkey> => change(async () => (await client.addPasskey({ body: { answer } })).payload);
export const removePasskey = (passkeyId: string): Promise<void> => change(async () => void (await client.removePasskey({ params: { passkeyId } })));

export const sendPasskeyResetCode = async () => (await client.sendPasskeyResetCode({})).payload;
/** Starts the removal of lost passkeys. */
export const requestPasskeyReset = (code: string): Promise<void> => change(async () => void (await client.requestPasskeyReset({ body: { code } })));
/** Stops it. False when it came too late: the passkeys are gone. */
export const keepPasskeys = (): Promise<boolean> => change(async () => (await client.keepPasskeys({})).payload.kept);
