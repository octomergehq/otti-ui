/**
 * The public product manual: the public repository octomergehq/octomerge
 * (its `docs/`), which Mintlify publishes. Settings explains each page in one
 * sentence and links here for the rest, and Manual in the sidebar's Help opens
 * its home page. Page slugs follow the manual's `docs/docs.json`, by hand;
 * anchors are the slugs Mintlify gives headings ("Choose a default worker" ->
 * `choose-a-default-worker`), so a manual change that renames a linked page or
 * heading needs its link updated here.
 *
 * Its address is the edition's, which the server compiles into the web app's
 * build: https://docs.octomerge.dev.
 * A build without it links to the site's Mintlify address.
 */
declare const __R5D_USER_DOCS_ORIGIN__: string | undefined;

export const USER_DOCS_ORIGIN: string = typeof __R5D_USER_DOCS_ORIGIN__ === "string" ? __R5D_USER_DOCS_ORIGIN__ : "https://r5d-dev.mintlify.site";

/** Pages of the manual, as its `docs/docs.json` lists them. */
export type UserDocsPage =
  | "index"
  | "get-started/sign-in"
  | "get-started/desktop"
  | "get-started/add-worker"
  | "get-started/worker-container"
  | "get-started/cloud-server"
  | "get-started/add-remote"
  | "get-started/macos-worker"
  | "get-started/windows-worker"
  | "get-started/browser"
  | "get-started/browser-container"
  | "get-started/mcp-servers"
  | "get-started/connect-apps"
  | "cli/otti"
  | "cli/api-client"
  | "platform/shell-environment"
  | "platform/git-remotes"
  | "platform/workspace-chats"
  | "platform/claims"
  | "platform/agent-instructions-and-skills"
  | "platform/launch-links"
  | "platform/teams"
  | "platform/publish-chats"
  | "platform/integrations"
  | "platform/persistence"
  | "platform/artifact-storage"
  | "platform/deployment"
  | "platform/ghcr"
  | "platform/open-llm-router"
  | "platform/your-agents"
  | "platform/archiving"
  | "platform/usage"
  | "guides/boat-dev-worker";

/** A manual page, at a heading when `anchor` names one; `index` is the manual's home page. */
export function userDocsUrl(page: UserDocsPage, anchor?: string): string {
  const path = page === "index" ? "/" : `/${page}`;
  return `${USER_DOCS_ORIGIN}${path}${anchor ? `#${anchor}` : ""}`;
}
