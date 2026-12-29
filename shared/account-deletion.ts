/**
 * Settings → Delete account: what deleting the signed-in account would do and
 * what must change first (`getAccountDeletion`), and the answers of the
 * deletion itself (`POST /api/auth/delete-account`, which only a signed-in
 * browser may call). Shared by the contract, the server and the web app.
 */
import { z } from "zod";
import { billingPlanIdSchema } from "./billing";

/** What happens to a team the account is in: it goes with the account (no other member), another member becomes its
 * admin (it has no other who can sign in), or the account just leaves it. */
export const ACCOUNT_DELETION_TEAM_OUTCOMES = ["deleted", "admin_promoted", "left"] as const;
export type AccountDeletionTeamOutcome = (typeof ACCOUNT_DELETION_TEAM_OUTCOMES)[number];

/** One of the account's workers or remotes. A connected one deletes everything the server keeps on it (`deleted`); one
 * that is offline, or runs a version that can't, keeps those files (`stay`). */
export const accountDeletionMachineSchema = z.object({
  label: z.string(),
  kind: z.enum(["worker", "remote"]),
  connected: z.boolean(),
  files: z.enum(["deleted", "stay"]),
});
export type AccountDeletionMachine = z.infer<typeof accountDeletionMachineSchema>;

/** Running conversations the view names; the rest are counted. */
export const ACCOUNT_DELETION_RUNNING_LISTED = 20;

export const accountDeletionViewSchema = z.object({
  handle: z.string(),
  /** What refuses the deletion until the person changes it: a plan that still renews, the Team plan of a team that
   * would be deleted with the account and still renews, or the account being the installation's only administrator. */
  blockers: z.array(
    z.discriminatedUnion("code", [
      /** A subscription that renews: cancelled first, in Polar's portal (Settings → Billing). `plan` is null for a
       * product that is none of the plans. */
      z.object({ code: z.literal("plan_renews"), message: z.string(), plan: billingPlanIdSchema.nullable(), renewsAt: z.string().nullable() }),
      /** A team only this account is in, whose Team plan renews: the team goes with the account, so its plan is
       * cancelled first, on the team's Billing tab. */
      z.object({ code: z.literal("team_plan_renews"), message: z.string(), team: z.object({ slug: z.string(), name: z.string() }), renewsAt: z.string().nullable() }),
      /** A team only this account is in, with projects of its own: the team goes with the account, so they are deleted
       * first, on the team's Workers page. */
      z.object({ code: z.literal("team_projects"), message: z.string(), team: z.object({ slug: z.string(), name: z.string() }) }),
      z.object({ code: z.literal("team_repair"), message: z.string(), team: z.object({ slug: z.string(), name: z.string() }) }),
      z.object({ code: z.literal("last_administrator"), message: z.string() }),
    ]),
  ),
  /** Every project the account owns, oldest first; `deleting` when its deletion was accepted already. */
  projects: z.array(z.object({ id: z.string(), slug: z.string(), name: z.string(), deleting: z.boolean() })),
  conversations: z.object({
    /** The account's conversations, in its projects and its workspace. */
    total: z.number().int(),
    /** Those still running, which the deletion stops first: the first ACCOUNT_DELETION_RUNNING_LISTED, oldest first. */
    running: z.array(z.object({ id: z.string(), name: z.string().nullable(), path: z.string().nullable() })),
    runningTotal: z.number().int(),
  }),
  teams: z.array(
    z.object({
      slug: z.string(),
      name: z.string(),
      outcome: z.enum(ACCOUNT_DELETION_TEAM_OUTCOMES),
      /** With `admin_promoted`: who becomes the team's admin, its longest-standing other member. */
      promoted: z.object({ name: z.string().nullable(), handle: z.string().nullable() }).nullable(),
    }),
  ),
  /** The account's workers and remotes, by label. */
  machines: z.array(accountDeletionMachineSchema),
  /** A cancelled plan that runs until `endsAt`: deleting the account gives up the rest of it. Null without one. */
  endingPlan: z.object({ plan: billingPlanIdSchema, endsAt: z.string().nullable() }).nullable(),
  /** Where the account signs in, when that is r5d's sign-in broker: the deletion has it forget the person. Null for
   * another provider (a company's own sign-in) or an account of another issuer. */
  signIn: z.object({ host: z.string(), method: z.string().nullable() }).nullable(),
  /** Whether this installation offers Open LLM Router. It is a separate service with its own accounts: deleting an
   * account here never checks or deletes the person's account there, and the pages say only that. */
  routerOffered: z.boolean(),
});
export type AccountDeletionView = z.infer<typeof accountDeletionViewSchema>;

/** The confirmation: the account's handle, typed by the person (compared without regard to case). */
export const accountDeletionRequestSchema = z.object({ handle: z.string().trim().min(1).max(100) });

/** What `POST /api/auth/delete-account` answers. `continuing` (HTTP 202): steps remain, the browser repeats the same
 * request. `deleted`: the account is gone and this browser signed out; `filesStayOn` names the workers and remotes that
 * keep the files the server had there, `signIn` says whether the sign-in broker forgot the person, and `endSession`,
 * when present, is where the browser ends the provider's own session (it returns to `/?state=account-deleted`, which
 * shows ACCOUNT_DELETED_PATH). */
export const accountDeletionResultSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("continuing"),
    step: z.enum(["stopping", "machines", "projects"]),
    message: z.string(),
    remaining: z.object({ projects: z.number().int(), running: z.number().int(), machines: z.number().int() }),
  }),
  z.object({
    status: z.literal("deleted"),
    handle: z.string(),
    filesStayOn: z.array(z.string()),
    signIn: z.object({ host: z.string(), released: z.boolean() }).nullable(),
    endSession: z.string().optional(),
  }),
]);
export type AccountDeletionResult = z.infer<typeof accountDeletionResultSchema>;

/** The page a deleted account's browser shows, and the `state` the provider's sign-out returns with to lead there. */
export const ACCOUNT_DELETED_PATH = "/account-deleted";
export const ACCOUNT_DELETED_STATE = "account-deleted";
/** Whether `url` is the provider's sign-out bringing a deleted account's browser back: `/?state=account-deleted`. */
export function isAccountDeletedReturn(url: string | URL): boolean {
  const parsed = new URL(url);
  return parsed.pathname === "/" && parsed.searchParams.get("state") === ACCOUNT_DELETED_STATE;
}
/** What the deletion page leaves in sessionStorage for ACCOUNT_DELETED_PATH: the handle, the sign-in's outcome, the
 * machines that keep files, and the view's `routerOffered`. */
export const ACCOUNT_DELETED_STORAGE_KEY = "r5d.accountDeleted";
