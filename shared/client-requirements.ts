/**
 * What a machine needs for Octomerge's clients, as Settings, the
 * setup checklist, the connect dialogs and the setup briefing (`/setup.md`)
 * say it. The CLIs' launchers (`otti`, `otti-worker`, `otti-browser`) are
 * Node.js scripts, so `node` must be on PATH also when Bun installed them; a
 * worker and a browser run on Bun, a worker on Bun 1.4 or newer, which it
 * checks when it starts (r5d-worker's bun-version.ts); and a worker runs only
 * `/usr/bin/git` (r5d-worker's git-version.ts), so a newer Git elsewhere on
 * PATH does not count. On Windows it runs Git for Windows, wherever that is.
 */
import { WORKER_MINIMUM_BUN_TEXT, WORKER_MINIMUM_GIT_TEXT } from "@ricsam/r5d-api/worker-state";

/** Bun, which installs the CLIs and runs a browser. */
export const BUN_REQUIREMENT = "Bun 1.3+";
/** The Bun a worker runs on (`WORKER_MINIMUM_BUN`). */
export const WORKER_BUN_REQUIREMENT = `Bun ${WORKER_MINIMUM_BUN_TEXT}+`;
/** Node.js with npm, which runs the CLIs' launchers and installs automatic updates. */
export const NODE_REQUIREMENT = "Node.js 18+ with npm";
export const WORKER_GIT_REQUIREMENT = `Git ${WORKER_MINIMUM_GIT_TEXT}+ as /usr/bin/git, or Git for Windows`;
/** What a worker machine needs, one requirement each: the Add worker dialog's chips. */
export const WORKER_REQUIREMENTS = [WORKER_BUN_REQUIREMENT, NODE_REQUIREMENT, WORKER_GIT_REQUIREMENT] as const;
/** The same in a sentence. */
export const WORKER_PREREQUISITES = `${WORKER_BUN_REQUIREMENT}, ${NODE_REQUIREMENT}, and ${WORKER_GIT_REQUIREMENT}`;
/** What the computer that runs a browser needs: the Connect a browser dialog's chips. */
export const BROWSER_REQUIREMENTS = ["Google Chrome", BUN_REQUIREMENT, NODE_REQUIREMENT] as const;
