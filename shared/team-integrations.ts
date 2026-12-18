/**
 * Team integrations: read-only team API keys, the team
 * event feed and webhooks. Names shared by the server, the web app and the
 * docs; the TypeScript client (@ricsam/r5d-api) declares the same wire types.
 */

/** The one scope a team API key has: what a member of its team reads. */
export const TEAM_API_KEY_SCOPE = "team:read";
/** A team API key: `otti_team_<20 hex>_<64 hex>`. A key created as
 * `r5d_team_…`, before the keys took Octomerge's names, keeps working. */
export const TEAM_API_KEY_PREFIX = "otti_team_";
export const TEAM_API_KEY_PREFIXES = [TEAM_API_KEY_PREFIX, "r5d_team_"] as const;
export const TEAM_API_KEY_PATTERN = /^(?:otti_team_|r5d_team_)([a-f0-9]{20})_([a-f0-9]{64})$/;
export const TEAM_API_KEY_NAME_MAX_LENGTH = 100;

/**
 * A shared session's status as integrations see it, derived from its runtime
 * state:
 * - `running`: the agent works, waits for a timer, a subagent or a model
 *   provider, or pauses for maintenance, a worker update or automatic
 *   recovery;
 * - `waiting_for_input`: the agent asked its owner a question or for
 *   environment values;
 * - `completed`: the last run completed;
 * - `failed`: a model request failed, or an interrupted run could not be
 *   recovered automatically;
 * - `stopped`: stopped by its owner, or its run was interrupted;
 * - `idle`: nothing ran yet.
 * `provisioning` is never reported any more: it was a launched session whose
 * launch had not started it, from releases that created a launch's session
 * before its branch. A launched session now exists once its branch does, its
 * first message on the way. The feed's events keep it
 * for their retention.
 */
export const TEAM_SESSION_STATUSES = ["provisioning", "running", "waiting_for_input", "completed", "failed", "stopped", "idle"] as const;
export type TeamSessionStatus = (typeof TEAM_SESSION_STATUSES)[number];
/** Statuses after which nothing happens until someone acts. */
export const SETTLED_TEAM_SESSION_STATUSES: readonly TeamSessionStatus[] = ["waiting_for_input", "completed", "failed", "stopped"];

/**
 * The feed's events: a session the team can now read
 * (`session.shared`), sessions it can no longer read (`share.revoked`), a
 * session's new status (`session.status`), a session's new work items or name
 * without a new status (`session.updated`), a branch's pull request
 * (`branch.review_request`), a branch archived or unarchived for the team
 * (`branch.archived`, `branch.unarchived`), and a conversation archived
 * or unarchived for the team (`session.archived`, `session.unarchived`). An
 * owner's own archive and a member's own choices are never team events.
 */
export const TEAM_EVENT_TYPES = [
  "session.shared", "share.revoked", "session.status", "session.updated", "branch.review_request", "branch.archived", "branch.unarchived",
  "session.archived", "session.unarchived",
] as const;
export type TeamEventType = (typeof TEAM_EVENT_TYPES)[number];
/** Why a team can no longer read sessions (`share.revoked`). */
export const TEAM_REVOCATION_REASONS = ["revoked", "member_removed", "deleted", "unavailable"] as const;
export type TeamRevocationReason = (typeof TEAM_REVOCATION_REASONS)[number];
/** What happened to a branch's pull or merge request (`branch.review_request`). */
export const TEAM_REVIEW_ACTIONS = ["opened", "updated", "reopened", "closed", "merged"] as const;
export type TeamReviewAction = (typeof TEAM_REVIEW_ACTIONS)[number];

/** Events are kept this long; a cursor older than that reports `truncated`. */
export const TEAM_EVENT_RETENTION_DAYS = 30;
/** The longest a feed request waits for an event (`wait`, seconds). */
export const TEAM_EVENT_MAX_WAIT_SECONDS = 30;
export const TEAM_EVENT_PAGE_LIMIT = 100;

/** Webhook deliveries: the signature header, `sha256=<hex HMAC of the body>` (`@ricsam/r5d-api/team-webhooks`; each
 * delivery carries it also as `x-r5d-signature-256`, its earlier name). */
export const TEAM_WEBHOOK_SIGNATURE_HEADER = "x-octomerge-signature-256";
/** Delays after each failed attempt; the attempt after the last delay is the last. */
export const TEAM_WEBHOOK_RETRY_DELAYS_SECONDS = [30, 120, 600, 1800, 3600, 3 * 3600, 6 * 3600] as const;
export const TEAM_WEBHOOK_MAX_ATTEMPTS = TEAM_WEBHOOK_RETRY_DELAYS_SECONDS.length + 1;
export const TEAM_WEBHOOK_SECRET_MIN_LENGTH = 16;
export const TEAM_WEBHOOK_SECRET_MAX_LENGTH = 200;
export const TEAM_WEBHOOKS_PER_TEAM = 10;

/** Delay before attempt `attempts + 1`, or null when `attempts` were the last. */
export function teamWebhookRetryDelaySeconds(attempts: number): number | null {
  return attempts >= 1 && attempts < TEAM_WEBHOOK_MAX_ATTEMPTS ? TEAM_WEBHOOK_RETRY_DELAYS_SECONDS[attempts - 1]! : null;
}
