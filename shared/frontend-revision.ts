/** Where an open tab asks which frontend build the web process serves. */
export const FRONTEND_REVISION_PATH = "/api/frontend-revision";

/** The app document's meta tag that names the restore its web process found when it started (`restore` below). */
export const RESTORE_META_NAME = "r5d-restore";

/** The answer at `FRONTEND_REVISION_PATH`: the public build label compiled into the served bundle,
 * which changes with every revision but is not the revision. The field keeps
 * the name `revision`: open tabs of earlier releases read it to learn that they should reload. `restore` labels the
 * newest restore of the database that the process found when it started, as opaque as the build label, null before
 * any: a tab whose document names another reloads, since what it holds was taken back. */
export type FrontendRevisionAnswer = { revision: string; restore: string | null };
