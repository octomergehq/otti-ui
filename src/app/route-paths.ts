export const APP_ROUTE_PATHS = {
  newProject: "/project/new" as const,
  newChat: "/chat/new" as const,
  home: "/" as const,
  // The setup checklist.
  onboarding: "/onboarding" as const,
  // Sign-in: choosing a sign-in provider when the installation has several.
  signIn: "/signin" as const,
  // Sign-up: a newcomer chooses their handle, then waits here until admitted.
  welcome: "/welcome" as const,
  waitlist: "/waitlist" as const,
  // What a browser shows once its account deleted itself, signed out.
  accountDeleted: "/account-deleted" as const,
  settings: "/settings" as const,
  // Settings pages, listed in `src/app/settings/settings-sections.ts`.
  settingsModels: "/settings/models" as const,
  // Your agents: the agent hosts that run Octomerge Connect, their agents and the order turns try them in.
  settingsAgents: "/settings/agents" as const,
  settingsInstructions: "/settings/instructions" as const,
  settingsSecrets: "/settings/secrets" as const,
  settingsMcpServers: "/settings/mcp-servers" as const,
  settingsWorkers: "/settings/workers" as const,
  settingsBrowser: "/settings/browser" as const,
  settingsAppearance: "/settings/appearance" as const,
  settingsNotifications: "/settings/notifications" as const,
  // Sign-in methods: Google, Apple and GitHub, where the account signs in through r5d's broker.
  settingsSignInMethods: "/settings/sign-in-methods" as const,
  settingsPasskeys: "/settings/passkeys" as const,
  settingsSessions: "/settings/sessions" as const,
  settingsGit: "/settings/git" as const,
  settingsCli: "/settings/cli" as const,
  // Connected apps: ChatGPT, Claude and other apps connected to the account over MCP.
  settingsConnectedApps: "/settings/connected-apps" as const,
  // This computer, inside the desktop app only (src/app/desktop): its worker, browser and Octomerge Connect, the app's settings,
  // updates and about.
  settingsThisComputer: "/settings/this-computer" as const,
  // Help improve r5d, where the installation records the funnel's analytics.
  settingsPrivacy: "/settings/privacy" as const,
  // Usage: files, storage and agents against the account's limits, first in Settings' Account group.
  settingsUsage: "/settings/usage" as const,
  // Billing: the plans, Polar's checkout return and Settings → Billing, where billing is on.
  plans: "/plans" as const,
  billingReturn: "/billing/return" as const,
  settingsBilling: "/settings/billing" as const,
  // Delete account, last in Settings' Account group.
  settingsDeleteAccount: "/settings/delete-account" as const,
  // The sidebar's layouts, and the sections of the user's own: beside the chats, which show every change.
  sidebar: "/sidebar" as const,
  skills: "/skills" as const,
  schedules: "/schedules" as const,
  // Queued jobs: the account's work queues, beside Scheduled jobs.
  queues: "/queues" as const,
  // Archived projects and branches.
  archived: "/archived" as const,
  // All projects: every project, the archived ones too, found by name.
  projects: "/projects" as const,
  // All chats: the session table across every project and the workspace chats.
  sessions: "/sessions" as const,
  // Search: the sessions whose conversations hold a text, a result page
  // of them, `?q=` the search and the other parameters its filters and page (src/app/search/search-state.ts).
  search: "/search" as const,
  // All branches: live branches across every live project.
  branches: "/branches" as const,
  // Token & model usage stats and cost parameters.
  usage: "/usage" as const,
  launch: "/launch" as const,
  teams: "/teams" as const,
  // The team page's tabs: Active is /t/$team (the splat route), then Archive, Files, Workers, Members and shares,
  // Integrations, and, where billing is on, Billing.
  teamArchive: "/t/$team/archive" as const,
  // Every file the team opens.
  teamFiles: "/t/$team/files" as const,
  // The team's own workers, projects, secrets and Git access, and adding a project of the team's.
  teamWorkers: "/t/$team/workers" as const,
  teamNewProject: "/t/$team/workers/new-project" as const,
  teamMembers: "/t/$team/members" as const,
  teamIntegrations: "/t/$team/integrations" as const,
  teamBilling: "/t/$team/billing" as const,
  teamSession: "/t/$team/s/$sessionId" as const,
  // A conversation's file in a team, on a page of its own: ?path=… names it, at the newest version shared with the team.
  teamSessionFile: "/t/$team/s/$sessionId/file" as const,
  // A conversation published to the web: anyone with the link reads it, signed in or not.
  publicSession: "/p/$sessionId" as const,
  // Octomerge Wrapped: the owner's year as a story (`?year=`), and a shared one anyone with the link
  // sees, signed in or not. Both fill the window.
  wrapped: "/wrapped" as const,
  wrappedShare: "/wrapped/$shareId" as const,
  // A project's page: it opens at Branches, its canonical address; Sessions and Settings
  // are its other views.
  project: "/project/$projectId" as const,
  projectSettings: "/project/$projectId/settings" as const,
  projectSettingsSection: "/project/$projectId/settings/$section" as const,
  // A project's Branches page: every branch, and what was put away (#put-away).
  projectBranches: "/project/$projectId/branches" as const,
  // A project's Chats page: the session table of the project, where the project's page opens.
  projectSessions: "/project/$projectId/sessions" as const,
  deviceAuthorization: "/auth" as const,
  // A request that waits for the account's owner: an agent's, an API key's or a program's.
  approval: "/approve/$approvalId" as const,
  // The page that authorizes the desktop app, which the app opens in the browser.
  desktopAuthorization: "/auth/desktop/$requestId" as const,
  // The MCP server's consent page: an app's authorization request, which /oauth/authorize sends here.
  mcpAuthorization: "/auth/connect/$authorizationId" as const,
  workspaceChat: "/workspace/chat/$sessionId" as const,
  workspaceChatText: "/workspace/chat/$sessionId/text" as const,
  // A file of the chat in a tab of its own: ?path=…&node=… for a file link, ?artifact=…&worker=… for an artifact.
  workspaceChatFile: "/workspace/chat/$sessionId/file" as const,
  branchRoot: "/b/$projectId/$branchName" as const,
  branchChat: "/b/$projectId/$branchName/chat/$sessionId" as const,
  branchChatText: "/b/$projectId/$branchName/chat/$sessionId/text" as const,
  branchChatFile: "/b/$projectId/$branchName/chat/$sessionId/file" as const,
  branchCode: "/b/$projectId/$branchName/code" as const,
  branchGit: "/b/$projectId/$branchName/git" as const,
  branchShell: "/b/$projectId/$branchName/shell" as const,
  // Branch settings: an overview and section pages, as project settings.
  branchSettings: "/b/$projectId/$branchName/settings" as const,
  branchSettingsSection: "/b/$projectId/$branchName/settings/$section" as const,
} as const;

export const APP_BRANCH_CHILD_PATHS = {
  code: "/code" as const,
  git: "/git" as const,
  shell: "/shell" as const,
  settings: "/settings" as const,
  chat: "/chat/$sessionId" as const,
  chatText: "/chat/$sessionId/text" as const,
} as const;

function normalizeRoutePath(path: string): string {
  if (!path || path === "/") {
    return "/";
  }

  const normalized = path.startsWith("/") ? path : `/${path}`;
  return normalized.endsWith("/") ? normalized.slice(0, -1) : normalized;
}

export function resolveRoutePath(pathTemplate: string, params: Record<string, string | undefined>): string | null {
  try {
    return normalizeRoutePath(
      pathTemplate.replace(/\$([A-Za-z0-9_]+)/g, (_match, key: string) => {
        const value = params[key];
        if (!value) {
          throw new Error(`Missing route param: ${key}`);
        }
        return encodeURIComponent(value);
      }),
    );
  } catch {
    return null;
  }
}

export function isRoutePathActive(
  currentPath: string,
  pathTemplate: string,
  params: Record<string, string | undefined>,
  options?: { fuzzy?: boolean },
): boolean {
  const resolvedPath = resolveRoutePath(pathTemplate, params);
  if (!resolvedPath) {
    return false;
  }

  const normalizedCurrent = normalizeRoutePath(currentPath);
  if (!options?.fuzzy) {
    return normalizedCurrent === resolvedPath;
  }

  if (resolvedPath === "/") {
    return normalizedCurrent === "/";
  }

  return normalizedCurrent === resolvedPath || normalizedCurrent.startsWith(`${resolvedPath}/`);
}
