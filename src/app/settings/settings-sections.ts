/**
 * The pages of account Settings, grouped as the index and the desktop
 * navigation show them, onboarding first. Each page has its own route under
 * `/settings/<page>` (`src/routes/settings/`). A page that only some
 * installations have (`requires`) is listed only there: Billing where billing
 * is on, Privacy where the funnel's analytics are recorded, Sign-in methods
 * where the account signs in through r5d's broker.
 * Usage is the Account group's first page and Delete account its last.
 * Your agents follows Models: the agents people bring
 * from their own computers, which the model menu offers beside the models.
 * This computer, the Machines group's first page, is listed only inside the
 * desktop app (src/app/desktop): the computer's worker, browser and the app.
 * Sidebar is the one page outside `/settings`: the chats stay beside it.
 */
import { Bell, BookText, Bot, Cable, CreditCard, Fingerprint, Gauge, GitBranch, Globe, KeyRound, Laptop, LogIn, Monitor, PanelLeft, Plug, ShieldCheck, Sparkles, SunMoon, Terminal, UserRoundCheck, UserX, type LucideIcon } from "lucide-react";
import { api } from "@/api/client";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { authClient } from "@/platform-lib/auth-client";
import { PRODUCT_NAME } from "@/app/product-name";
import { inDesktop } from "@/app/desktop/bridge";
import { offersPlans } from "@/app/billing/plan-offers";
import { ALL_AGENTS_TEXT } from "./agents/agent-names";

export type SettingsPageId =
  | "models"
  | "agents"
  | "instructions"
  | "secrets"
  | "mcp-servers"
  | "this-computer"
  | "workers"
  | "browser"
  | "usage"
  | "billing"
  | "appearance"
  | "sidebar"
  | "notifications"
  | "sign-in-methods"
  | "passkeys"
  | "sessions"
  | "privacy"
  | "delete-account"
  | "git"
  | "cli"
  | "connected-apps";

export type SettingsPath =
  | typeof APP_ROUTE_PATHS.settingsModels
  | typeof APP_ROUTE_PATHS.settingsAgents
  | typeof APP_ROUTE_PATHS.settingsInstructions
  | typeof APP_ROUTE_PATHS.settingsSecrets
  | typeof APP_ROUTE_PATHS.settingsMcpServers
  | typeof APP_ROUTE_PATHS.settingsThisComputer
  | typeof APP_ROUTE_PATHS.settingsWorkers
  | typeof APP_ROUTE_PATHS.settingsBrowser
  | typeof APP_ROUTE_PATHS.settingsUsage
  | typeof APP_ROUTE_PATHS.settingsBilling
  | typeof APP_ROUTE_PATHS.settingsAppearance
  | typeof APP_ROUTE_PATHS.sidebar
  | typeof APP_ROUTE_PATHS.settingsNotifications
  | typeof APP_ROUTE_PATHS.settingsSignInMethods
  | typeof APP_ROUTE_PATHS.settingsPasskeys
  | typeof APP_ROUTE_PATHS.settingsSessions
  | typeof APP_ROUTE_PATHS.settingsPrivacy
  | typeof APP_ROUTE_PATHS.settingsDeleteAccount
  | typeof APP_ROUTE_PATHS.settingsGit
  | typeof APP_ROUTE_PATHS.settingsCli
  | typeof APP_ROUTE_PATHS.settingsConnectedApps;

/** What an installation offers that some pages need: `billing`, `getSettings().installation.billing`; `analytics`,
 * `getSettings().usageAnalytics.offered`; `selfDeletion`, `getSettings().installation.selfDeletion` (elsewhere only an
 * administrator deletes accounts); `signInMethods`, the session's `signInMethods` (the account signs in through
 * r5d's broker); `desktop`, the web app runs inside the desktop app. */
export type SettingsRequirement = "billing" | "analytics" | "selfDeletion" | "signInMethods" | "desktop";
/** `keywords`: what else of the page the settings search finds, in lower case. */
export type SettingsPageInfo = { id: SettingsPageId; title: string; path: SettingsPath; icon: LucideIcon; summary: string; keywords?: readonly string[]; requires?: SettingsRequirement };
export type SettingsGroup = { id: string; title: string; pages: SettingsPageInfo[] };

/** Inside the desktop app only: in a browser no list has it (the route says it's part of the app). */
const THIS_COMPUTER_PAGE: SettingsPageInfo = {
  id: "this-computer",
  title: "This computer",
  path: APP_ROUTE_PATHS.settingsThisComputer,
  icon: Monitor,
  summary: "The desktop app, and this computer's worker and browser",
  keywords: typeof navigator !== "undefined" && navigator.userAgent.includes("Macintosh") ? ["macos vms", "virtual machines"] : undefined,
  requires: "desktop",
};

export const SETTINGS_GROUPS: SettingsGroup[] = [
  {
    id: "agents",
    title: "Agents",
    pages: [
      { id: "models", title: "Models", path: APP_ROUTE_PATHS.settingsModels, icon: Sparkles, summary: "The AI connections and models your agents use" },
      { id: "agents", title: "Your agents", path: APP_ROUTE_PATHS.settingsAgents, icon: Bot, summary: `${ALL_AGENTS_TEXT} from your computers` },
      { id: "instructions", title: "Instructions", path: APP_ROUTE_PATHS.settingsInstructions, icon: BookText, summary: "Your account AGENTS.md" },
      { id: "secrets", title: "Secrets & variables", path: APP_ROUTE_PATHS.settingsSecrets, icon: KeyRound, summary: "Secrets, environment variables, and files for commands" },
      { id: "mcp-servers", title: "MCP servers", path: APP_ROUTE_PATHS.settingsMcpServers, icon: Plug, summary: "Remote tools for agents" },
    ],
  },
  {
    id: "machines",
    title: "Machines",
    pages: [
      ...(inDesktop ? [THIS_COMPUTER_PAGE] : []),
      { id: "workers", title: "Workers", path: APP_ROUTE_PATHS.settingsWorkers, icon: Laptop, summary: "Machines that run your agents' commands" },
      { id: "browser", title: "Browser", path: APP_ROUTE_PATHS.settingsBrowser, icon: Globe, summary: "The Chrome profile agents control" },
    ],
  },
  {
    id: "account",
    title: "Account",
    pages: [
      { id: "usage", title: "Workspace & limits", path: APP_ROUTE_PATHS.settingsUsage, icon: Gauge, summary: "Files, storage and agents against your limits" },
      { id: "billing", title: "Billing", path: APP_ROUTE_PATHS.settingsBilling, icon: CreditCard, summary: "Your plan, payments and invoices", requires: "billing" },
      { id: "appearance", title: "Appearance", path: APP_ROUTE_PATHS.settingsAppearance, icon: SunMoon, summary: "Light, dark or system color mode" },
      // Beside the chats, not in their place: the page shows what it changes.
      { id: "sidebar", title: "Sidebar", path: APP_ROUTE_PATHS.sidebar, icon: PanelLeft, summary: "How your chats are laid out", keywords: ["inbox", "sections", "layout"] },
      { id: "notifications", title: "Notifications", path: APP_ROUTE_PATHS.settingsNotifications, icon: Bell, summary: "Emails and phones" },
      {
        id: "sign-in-methods",
        title: "Sign-in methods",
        path: APP_ROUTE_PATHS.settingsSignInMethods,
        icon: UserRoundCheck,
        summary: "Google, Apple and GitHub",
        requires: "signInMethods",
      },
      { id: "passkeys", title: "Passkeys", path: APP_ROUTE_PATHS.settingsPasskeys, icon: Fingerprint, summary: "Confirm it's you with Face ID, a fingerprint or a security key", keywords: ["touch id", "windows hello", "two-factor", "2fa", "webauthn"] },
      { id: "sessions", title: "Sign-in sessions", path: APP_ROUTE_PATHS.settingsSessions, icon: LogIn, summary: "Log out here or everywhere" },
      { id: "privacy", title: "Privacy", path: APP_ROUTE_PATHS.settingsPrivacy, icon: ShieldCheck, summary: `Help improve ${PRODUCT_NAME}: usage analytics`, requires: "analytics" },
      { id: "delete-account", title: "Delete account", path: APP_ROUTE_PATHS.settingsDeleteAccount, icon: UserX, summary: "Delete your account and everything in it", requires: "selfDeletion" },
    ],
  },
  {
    id: "developer",
    title: "Developer",
    pages: [
      { id: "git", title: "Git", path: APP_ROUTE_PATHS.settingsGit, icon: GitBranch, summary: "Identity, attribution and git hosts" },
      { id: "cli", title: "CLI & API", path: APP_ROUTE_PATHS.settingsCli, icon: Terminal, summary: "Signed-in devices and API keys" },
      { id: "connected-apps", title: "Connected apps", path: APP_ROUTE_PATHS.settingsConnectedApps, icon: Cable, summary: "ChatGPT, Claude and other apps over MCP" },
    ],
  },
];

export const SETTINGS_PAGES: SettingsPageInfo[] = SETTINGS_GROUPS.flatMap((group) => group.pages);

export function settingsPage(id: SettingsPageId): SettingsPageInfo {
  return SETTINGS_PAGES.find((page) => page.id === id)!;
}

/** The groups with the pages this installation has. A page that needs something is left out until the settings say it's there. */
export function visibleSettingsGroups(offers: Partial<Record<SettingsRequirement, boolean>>): SettingsGroup[] {
  return SETTINGS_GROUPS.map((group) => ({ ...group, pages: group.pages.filter((page) => !page.requires || offers[page.requires] === true) })).filter((group) => group.pages.length > 0);
}

/** `visibleSettingsGroups` for this installation, from the settings and the session the app has read (no request of its
 * own once they are cached). Pass `enabled = false` while a hidden sidebar tab is inactive so idle shells stay quiet. */
export function useVisibleSettingsGroups(enabled = true): SettingsGroup[] {
  const settings = api.getSettings.useQuery({ queryKey: ["getSettings"], queryData: {}, enabled });
  const session = authClient.useSession();
  const payload = settings.data?.status === 200 ? settings.data.payload : null;
  return visibleSettingsGroups({
    billing: payload?.installation.billing && offersPlans,
    analytics: payload?.usageAnalytics.offered,
    selfDeletion: payload?.installation.selfDeletion,
    signInMethods: session.data ? session.data.signInMethods !== null : undefined,
    desktop: inDesktop,
  });
}
