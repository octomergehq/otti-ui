/**
 * Asks the person's passkey, where it can be asked: the browser itself, or the iPhone app's sheet, since a web view can't.
 */
import { startAuthentication, startRegistration, WebAuthnError, type PublicKeyCredentialCreationOptionsJSON, type PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/browser";
import { apiErrorCode, apiErrorMessage } from "@/api/api-error";
import { phone } from "@/app/phone/bridge";
import { CONFIRMATION_ERRORS, PASSKEY_SHEET, type ConfirmationAnswer, type PasskeyAnswer } from "../../../shared/confirmation";

/** Where a confirmation gets its question: the passkey's, for this browser, or a ticket for the app's sheet. */
export type PasskeyQuestions = { ask: () => Promise<unknown>; openSheet: () => Promise<string> };

/** Why the app's sheet asked no passkey, in the app's words. */
class SheetFailure extends Error {}

/** Asks the person's passkey and hands its answer to `submit`. Nothing happens when they close the app's sheet. */
export async function confirmWithPasskey(questions: PasskeyQuestions, submit: (answer: ConfirmationAnswer) => Promise<void>): Promise<void> {
  if (!phone) {
    const made = await startAuthentication({ optionsJSON: (await questions.ask()) as PublicKeyCredentialRequestOptionsJSON });
    return submit({ passkey: made as unknown as PasskeyAnswer });
  }
  const ticket = await questions.openSheet();
  const sheet = await phone.signIn({ provider: PASSKEY_SHEET, method: ticket, confirm: true });
  if (sheet.state === "cancelled") return;
  try {
    // The app knows only sign-ins, so it reports the end of this sheet as a failed one: whether the passkey confirmed it
    // is the server's to say, for the ticket.
    await submit({ sheet: ticket });
  } catch (cause) {
    // It didn't, and the person didn't close the sheet: it never opened. The app says why, also when the server can't be
    // reached.
    if (sheet.state === "failed" && sheet.error && (apiErrorCode(cause) === CONFIRMATION_ERRORS.sheet || answerLost(cause))) throw new SheetFailure(sheet.error);
    throw cause;
  }
}

/** Has the browser make a passkey. */
export async function makePasskey(question: unknown): Promise<PasskeyAnswer> {
  return (await startRegistration({ optionsJSON: question as PublicKeyCredentialCreationOptionsJSON })) as unknown as PasskeyAnswer;
}

/** Whether a request failed on its way: nobody here knows what the server made of it. */
export const answerLost = (cause: unknown): boolean => cause instanceof TypeError;

/** Why it didn't work: the server's words, the phone app's, that the connection failed or that the device has the
 * account's passkey already, or `fallback` for the browser's other reasons, which a person can't use. */
export function passkeyErrorText(cause: unknown, fallback: string): string {
  if (apiErrorCode(cause)) return apiErrorMessage(cause, fallback);
  if (cause instanceof SheetFailure) return cause.message;
  if (answerLost(cause)) return "Check your connection and try again.";
  return cause instanceof WebAuthnError && cause.code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED" ? "This device already has your passkey." : fallback;
}
