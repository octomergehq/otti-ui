/**
 * One storage limit, as the server and the app share it: an
 * account's synchronized workspace and its conversations share its workspace's bytes limit where a plan or an
 * administrator sets it. At the limit agents take no new work (the run gate's HTTP 402 `storage_full`, whose message
 * links Settings → Workspace & limits), and from 80% Settings warns, as it does of the workspace's own limits.
 */

/** Settings → Workspace & limits, which lists what holds an account's storage: the refusal links its Conversations section. */
export const USAGE_SETTINGS_PATH = "/settings/usage";

/** The run gate's refusal of an account whose storage is full, beside billing's `plan_required`. */
export const STORAGE_FULL_CODE = "storage_full";
