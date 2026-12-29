/**
 * A team's own workers and chats (https://docs.octomerge.dev/platform/teams), shared by the server and the web app.
 *
 * The team has an account of its own that its workers, secrets, projects and chats belong to. Its members act for it:
 * a request for one of its chats or projects names it by its path, and one for the team's account as a whole (its
 * workers, its secrets) goes to the same route under `teamAccountPath`.
 */

/** Where the team's account answers what `/api` answers for one's own: `/api/teams/acme/account/user/workers`. */
export const teamAccountPath = (slug: string) => `/api/teams/${encodeURIComponent(slug)}/account`;
/** The team and the rest of such a path. */
export const TEAM_ACCOUNT_PATH = /^\/api\/teams\/([^/]+)\/account(\/.+)$/;

/** The refusal of what only an admin of the team does. */
export const TEAM_ADMIN_REQUIRED = "team_admin_required";
/** The refusal of what isn't possible for a team's account, whoever asks. */
export const TEAM_ACTION_UNAVAILABLE = "team_action_unavailable";
/** A message for a team's chat names no model of its writer's own. */
export const TEAM_MODEL_REQUIRED = "team_model_required";
/** A read of something of a team's own in the desktop app's window, which opens the team's chats and projects in the browser.
 * The app asks for much of it by itself, for rows and menus, so it goes on without an answer and says nothing. */
export const TEAM_IN_BROWSER = "team_in_browser";
/** The team has no worker set up. */
export const TEAM_ACCOUNT_MISSING = "team_account_missing";

/** A team's own project or worker, as the lists that hold them beside a person's own name the team. */
export type OwningTeam = { slug: string; name: string; role: "admin" | "member" };
