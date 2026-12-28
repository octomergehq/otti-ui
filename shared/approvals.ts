/**
 * Approvals: what an agent, an API key, a command-line tool or the desktop app asks to do that only the account's owner
 * lets happen, because it gives lasting access to the account: a new key, a new computer, a new person. The server
 * refuses such a request with `approval_required` and tells the owner, who confirms it's them and approves that one
 * request, or denies it. The same request sent again then goes through, once.
 *
 * The shapes the web app, the command-line tool and the server share.
 */
import { z } from "zod";

/** The request waits for the owner: the refusal's `approval` names it. */
export const APPROVAL_REQUIRED = "approval_required";
/** The owner denied it. */
export const APPROVAL_DENIED = "approval_denied";
/** Too many requests wait already. */
export const APPROVAL_LIMIT = "approval_limit";

/** `approved` counts until it expires or the request is sent again (`used`). */
export const APPROVAL_STATUSES = ["pending", "approved", "denied", "used", "expired"] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

/** Where a request's approval page is. */
export const approvalPath = (id: string) => `/approve/${encodeURIComponent(id)}`;

/** What a refused request says about its approval. */
export const approvalReferenceSchema = z.object({
  id: z.string(),
  status: z.enum(APPROVAL_STATUSES),
  /** The page where the owner decides. */
  url: z.string(),
  /** When a waiting request ends, or how long an approved one counts. */
  expiresAt: z.string(),
});
export type ApprovalReference = z.infer<typeof approvalReferenceSchema>;

const chatReferenceSchema = z.object({ id: z.string(), name: z.string().nullable(), path: z.string() });

/** A waiting request as lists name it: "The agent in Set up deploys asks to create the API key ci." */
export const approvalSummarySchema = z.object({
  id: z.string(),
  /** The question its page asks: "Create an API key?" */
  title: z.string(),
  /** What it does, after "asks to": "create the API key “ci” with Full access". */
  what: z.string(),
  /** Who asks, as a sentence starts: "The agent in “Set up deploys”". */
  asker: z.string(),
  chat: chatReferenceSchema.nullable(),
  createdAt: z.string(),
  expiresAt: z.string(),
});
export type ApprovalSummary = z.infer<typeof approvalSummarySchema>;

/** How the owner can confirm it's them: a code sent to their email, signing in again, a passkey. */
export const CONFIRMATION_METHODS = ["passkey", "code", "sign_in"] as const;
export type ConfirmationMethod = (typeof CONFIRMATION_METHODS)[number];

/** What a request's page shows. */
export const approvalViewSchema = approvalSummarySchema.extend({
  status: z.enum(APPROVAL_STATUSES),
  /** The request's facts, by name: "Access" "Full access". `path`: the page of what the value names. */
  rows: z.array(z.object({ name: z.string(), value: z.string(), path: z.string().optional() })),
  /** The computer the agent runs on, or the one the command-line tool or the desktop app is signed in on. */
  computer: z.string().nullable(),
  /** The person's message the agent was working on, while its chat still has it. `chat` when it is another chat's. */
  message: z
    .object({
      author: z.object({ name: z.string(), avatarUrl: z.string().nullable(), you: z.boolean() }),
      text: z.string(),
      sentAt: z.string(),
      chat: chatReferenceSchema.nullable(),
    })
    .nullable(),
  /** Who else may prompt the chat that asks, until when (null: until it is ended). */
  prompters: z.array(z.object({ name: z.string(), until: z.string().nullable() })),
  decidedAt: z.string().nullable(),
  /** It ended after it was approved: nobody sent it again within its hour. */
  unused: z.boolean(),
  /** How it can be confirmed here, the first one preferred, none while that can't be said; `email` is where a code goes,
   * shortened. `signedIn`: this browser signed in after the request was made, which confirms it where signing in does. */
  confirm: z.object({ methods: z.array(z.enum(CONFIRMATION_METHODS)), email: z.string().nullable(), signedIn: z.boolean() }),
});
export type ApprovalView = z.infer<typeof approvalViewSchema>;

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
  /** The person has to sign in again first. */
  signIn: "confirmation_sign_in_required",
} as const;

/** The request was decided, used or ended meanwhile. */
export const APPROVAL_NOT_WAITING = "approval_not_waiting";
