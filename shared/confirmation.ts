/**
 * "Confirm it's you": before what gives lasting access to the account, shows a saved secret or deletes the account, the
 * person proves that it's them, with a passkey or a code sent to their email. The page asks where it is, and what it was
 * doing goes on. The page then holds a proof (`CONFIRMATION_HEADER`) that counts for two hours, in that page only: a
 * reload or another tab asks again. An installation whose own sign-in does ask the person has them sign in again instead
 * (`sign_in`, src/app/recent-sign-in.tsx).
 *
 * The shapes the web app and the server share.
 */
import { z } from "zod";

/** The code of a refusal that waits for the person to confirm it's them on the page; its `confirmation` says how. */
export const CONFIRMATION_REQUIRED = "confirmation_required";
/** The request header that carries a page's proof. */
export const CONFIRMATION_HEADER = "x-otti-confirmation";
/** How long a confirmation counts. */
export const CONFIRMATION_SECONDS = 2 * 60 * 60;

export const CONFIRMATION_METHODS = ["passkey", "code", "sign_in"] as const;
export type ConfirmationMethod = (typeof CONFIRMATION_METHODS)[number];

/** How an account confirms it's its owner here, the first one preferred; `email` is where a code goes, shortened. */
export const confirmationWaysSchema = z.object({ methods: z.array(z.enum(CONFIRMATION_METHODS)), email: z.string().nullable() });
export type ConfirmationWays = z.infer<typeof confirmationWaysSchema>;

/** What a refusal asks to have confirmed: `what` is the action, after "to": "create an API key". `ask` is the same in the
 * server's own words, signed: the page hands it back for the code's email and the phone app's sheet, which say it. */
export const confirmationRequestSchema = confirmationWaysSchema.extend({ what: z.string(), ask: z.string() });
export type ConfirmationRequest = z.infer<typeof confirmationRequestSchema>;
/** What a refusal says that waits for the person to confirm it's them. */
export const confirmationText = (what: string) => `Confirm it's you to ${what}.`;

/** A page's proof, and until when it counts. */
export const confirmationProofSchema = z.object({ token: z.string(), until: z.string() });
export type ConfirmationProof = z.infer<typeof confirmationProofSchema>;

/** The digits of an emailed code. */
export const CONFIRMATION_CODE_LENGTH = 6;
/** A typed code without its spaces, or null when it isn't one. */
export function parseConfirmationCode(typed: string): string | null {
  const digits = typed.replace(/[\s-]/g, "");
  return new RegExp(`^\\d{${CONFIRMATION_CODE_LENGTH}}$`).test(digits) ? digits : null;
}

/** Why a confirmation wasn't taken, in the API's `code`. */
export const CONFIRMATION_ERRORS = {
  /** Another code than the one sent. */
  codeWrong: "confirmation_code_wrong",
  /** No code waits: it expired, was used, or was tried too often. */
  codeGone: "confirmation_code_gone",
  /** Too many codes were asked for: try later. */
  codeLimit: "confirmation_code_limit",
  /** The email couldn't be sent. */
  codeUnsent: "confirmation_code_unsent",
  /** The passkey didn't confirm it: another one, or the question had run out. */
  passkey: "confirmation_passkey_refused",
  /** The phone app's sheet closed before the passkey confirmed it. */
  sheet: "confirmation_sheet_unconfirmed",
  /** The sheet's time was up. */
  sheetOver: "confirmation_sheet_over",
  /** The person has to sign in again first. */
  signIn: "confirmation_sign_in_required",
} as const;

/** What a passkey answers, as the browser gives it (WebAuthn's JSON): the server checks it. */
export const passkeyAnswerSchema = z
  .object({
    id: z.string().min(1).max(2_048),
    rawId: z.string().min(1).max(2_048),
    type: z.literal("public-key"),
    response: z.record(z.string(), z.unknown()),
    clientExtensionResults: z.record(z.string(), z.unknown()).optional(),
    authenticatorAttachment: z.string().max(40).nullish(),
  })
  .refine((value) => JSON.stringify(value).length <= 32_768, "The passkey's answer is too long");
export type PasskeyAnswer = z.infer<typeof passkeyAnswerSchema>;
/** What the browser asks a passkey (WebAuthn's options, as JSON). */
export const passkeyQuestionSchema = z.object({ challenge: z.string() }).passthrough();

/** What the person proves it with, exactly one: the emailed code, a passkey's answer, or the ticket of the phone app's
 * sheet, in which their passkey confirmed it. */
export const confirmationAnswerSchema = z.union([
  z.object({ code: z.string().max(20) }).strict(),
  z.object({ passkey: passkeyAnswerSchema }).strict(),
  z.object({ sheet: z.string().min(1).max(100) }).strict(),
]);
export type ConfirmationAnswer = z.infer<typeof confirmationAnswerSchema>;

/** The `provider` that opens the phone app's sheet on the passkey instead of a sign-in; its `method` is the ticket. */
export const PASSKEY_SHEET = "passkey";

/** One of the account's passkeys, as Settings lists it. `synced`: a password manager keeps it beyond this device. */
export const passkeySchema = z.object({ id: z.string(), name: z.string(), synced: z.boolean(), createdAt: z.string(), lastUsedAt: z.string().nullable() });
export type Passkey = z.infer<typeof passkeySchema>;
/** The way back from lost passkeys: when all of them are removed, unless the person keeps them. */
export const passkeyResetSchema = z.object({ requestedAt: z.string(), dueAt: z.string() });
export type PasskeyReset = z.infer<typeof passkeyResetSchema>;
/** How long lost passkeys still count after the person said so, in hours. */
export const PASSKEY_RESET_HOURS = 24;
/** Where Settings lists the passkeys. */
export const PASSKEYS_PATH = "/settings/passkeys";
