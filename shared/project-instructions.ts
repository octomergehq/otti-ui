import { PROJECT_INSTRUCTIONS_BYTES } from "./agent-skills";

/**
 * A project's private AGENTS.md: the user's instructions for one
 * project that its repository must not hold, such as where its private
 * deployment material lives. It is a file of the account workspace outside
 * every checkout, keyed by the project's ID so that a rename leaves it where it
 * is: `project-instructions/<project ID>/AGENTS.md`. It is never in Git and
 * synchronizes like the account AGENTS.md. Every conversation in the project
 * receives it as a system prompt section of its own, beside the account's and
 * the repository's AGENTS.md.
 *
 * "Private" means private from the repository, not secret: the system prompt
 * holds it, and teammates reading a shared conversation see that.
 */
export const PROJECT_INSTRUCTIONS_ROOT = "project-instructions";

/** How much of it a system prompt holds, and the most a save from Settings or
 * the CLI writes: a repository's root AGENTS.md's bound, 32 KiB of UTF-8. */
export const PRIVATE_INSTRUCTIONS_BYTES = PROJECT_INSTRUCTIONS_BYTES;

/** A project ID as a path segment: what storage accepts as a repository ID. */
const PROJECT_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/;

/** The folder of a project's private AGENTS.md: `project-instructions/<project ID>`. */
export function projectInstructionsDirectory(projectId: string): string {
  if (!PROJECT_ID.test(projectId)) throw new Error("A project ID is no path segment of its private AGENTS.md");
  return `${PROJECT_INSTRUCTIONS_ROOT}/${projectId}`;
}

/** A project's private AGENTS.md, as a workspace path: `project-instructions/<project ID>/AGENTS.md`. */
export const projectInstructionsPath = (projectId: string) => `${projectInstructionsDirectory(projectId)}/AGENTS.md`;

/** Whether `path` is a project's private AGENTS.md. */
export function isProjectInstructionsPath(path: string): boolean {
  const match = /^project-instructions\/([^/]+)\/AGENTS\.md$/.exec(path);
  return !!match && PROJECT_ID.test(match[1]!);
}

/** The UTF-8 size of `content`, which a save of the file may not take past `PRIVATE_INSTRUCTIONS_BYTES`. */
export const privateInstructionsBytes = (content: string) => new TextEncoder().encode(content).length;
