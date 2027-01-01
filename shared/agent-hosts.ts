/**
 * Settings → Your agents and the server: a person's agent hosts, the computers
 * that run Octomerge Connect (or another connector) signed in to their account with
 * an agent host's sign-in, each with the agents it reported. The browser reads
 * and changes them through these routes, with its session only:
 *
 * - `GET /api/agent-hosts` → AgentHostsResponse
 * - `PATCH /api/agent-hosts/:id` AgentHostPatch → { host: AgentHostView }: its
 *   label, or whether a connected computer is kept awake while agents work
 *   there (409 `keep_awake_unavailable` for one that isn't connected or needs
 *   nothing).
 * - `POST /api/agent-hosts/order` AgentHostOrder → AgentHostsResponse
 * - `POST /api/agent-hosts/check` AgentHostsCheck → AgentHostsResponse: asks
 *   the connected computers (the named ones, or all) whose connector takes it
 *   to check their agents now, as Octomerge Connect does every few minutes by
 *   itself; the answer shows the checks under way (`agentsChecking`).
 * - `POST /api/agent-hosts/:id/install` AgentInstall → { host: AgentHostView }:
 *   asks a connected computer to download an agent that isn't there
 *   (`AgentReport.download`); its connector decides the version (409
 *   `agent_unavailable` when it isn't connected, or has nothing to download).
 * - `DELETE /api/agent-hosts/:id` → { deleted: true }: forgets the host and
 *   revokes its sign-in, so the computer has to be approved again.
 *
 * The model menu offers the agents through one connection the server keeps,
 * "Your agents": each agent's models once, whichever hosts have it, controlled
 * individually in Settings → Models. A turn runs on the first host in this
 * order that is connected and has the agent installed and signed in.
 */
/**
 * The connector protocol's version, its agents and what a connector reports, as Octomerge Connect's protocol.ts and
 * host-api.ts declare them: the server passes the reports on as connectors send them. They are declared again here so
 * that the web app doesn't import the connector, and the server checks at compile time that both declarations stay
 * the same.
 */
export const CONNECTOR_PROTOCOL_VERSION = 1;

/** The agent CLIs the connector protocol names. */
export type AgentKind = "claude-code" | "codex" | "antigravity";

/** What one of an agent's models offers beside its efforts, as the agent says for the account it is signed in to. */
export type ModelOptions = {
  /** The speeds beside the standard one: `fast`, with the agent's own words for it. */
  speeds?: Array<{ speed: "fast"; description?: string }>;
  /** OpenAI's Daybreak: `choice`, each turn chooses it or not; `always`, OpenAI keeps it on for this account. */
  daybreak?: "choice" | "always";
};

/** What a connector says about one agent on its computer. */
export type AgentReport = {
  kind: AgentKind;
  /** The agent's program is there and the connector can run it. */
  installed: boolean;
  /** The agent's own version, as its program reports it. */
  version?: string;
  /** Whether the agent is signed in, as its own status command says; null when it has none the connector can ask. */
  signedIn?: boolean | null;
  /** The models the connector offers for it, by the agent's own names (Claude Code's aliases, Antigravity's models). */
  models?: string[];
  /** What some of `models` offer beside their efforts, by the model's name; a model that offers nothing more is left out. */
  modelOptions?: Record<string, ModelOptions>;
  /** A short note for the person: why it isn't usable, what to run. Never a credential or an account's identity. */
  detail?: string;
  /**
   * The connector can download it when the person asks: it isn't installed, since it wasn't found on this computer, or
   * its last download failed (`failed`, and `detail` says why). `megabytes`: about how much; `running` while it does.
   */
  download?: { megabytes: number; running?: boolean; failed?: boolean };
};

/**
 * The connector program. `contentDigest` is the digest of the client release it was built from (a development build
 * has none); `commands` names the optional commands it takes beyond a turn's `start`, `input` and `cancel`.
 */
export type ConnectorInfo = { name: string; version: string; protocol: number; contentDigest?: string | null; commands?: string[] };

/** Whether a computer is kept awake while agents work there, as its switch has it, and since when it is now. */
export type KeepAwakeView = { on: boolean; awakeSince: string | null };

export const AGENT_HOSTS_PATH = "/api/agent-hosts";
export const AGENT_KINDS: readonly AgentKind[] = ["claude-code", "codex", "antigravity"];
export const AGENT_LABELS: Record<AgentKind, string> = { "claude-code": "Claude Code", codex: "Codex", antigravity: "Antigravity" };
/** Whose sign-in each agent uses, as Settings words it ("Signed in with Claude"). */
export const AGENT_ACCOUNTS: Record<AgentKind, string> = { "claude-code": "Claude", codex: "ChatGPT", antigravity: "Google" };
/** The command that signs each agent in, run by the person in a terminal on that computer: never wrapped. */
export const AGENT_SIGN_IN_COMMANDS: Record<AgentKind, string> = { "claude-code": "claude auth login", codex: "codex login", antigravity: "agy acp --login" };

/**
 * The command that signs an agent in on its computer, as Settings → Your agents shows it and a turn that failed
 * there names it: the one its connector names in the agent's note, which is Octomerge Connect's own copy, by its path, when
 * the agent isn't on the computer's PATH (`otti-connect status` names the same); else the agent's own command. Only
 * ever the agent's own sign-in, run by the person in a terminal there.
 */
export function agentSignInCommand(agent: AgentReport): string | undefined {
  const named = agent.detail ? /`([^`\n]{1,400})`/.exec(agent.detail)?.[1]?.trim() : undefined;
  return named || AGENT_SIGN_IN_COMMANDS[agent.kind];
}

/** The WSL distribution that a host runs in, which its connector names after its system: "linux x64 WSL Ubuntu". */
export const wslDistributionOf = (platform: string): string | null => /\sWSL ([A-Za-z0-9._-]{1,60})$/.exec(platform.trim())?.[1] ?? null;
/** Where somebody types that command on a host: Octomerge Connect names a program on Windows as PowerShell takes it, and one
 * in WSL as its Linux does. */
export const terminalOf = (platform: string) => wslDistributionOf(platform) ?? (/^win/i.test(platform.trim()) ? "PowerShell" : "a terminal");

const UPPERCASE_WORDS = new Set(["gpt", "ai", "acp", "sdk"]);

/**
 * A model as the agent names it, for reading: an alias or ID such as
 * `sonnet`, `gemini-4-neon` or `gemini-4-carbon` reads as "Sonnet",
 * "Gemini 4 Neon" or "Gemini 4 Carbon"; a name that isn't an ID (it has
 * capitals or spaces) stays as it is.
 */
export function agentModelName(name: string): string {
  if (!/^[a-z0-9][a-z0-9._-]*$/.test(name)) return name;
  return name
    .split(/[-_]/)
    .filter(Boolean)
    .map((word) => (UPPERCASE_WORDS.has(word) ? word.toUpperCase() : /^[a-z]/.test(word) && !/^o\d/.test(word) ? word[0]!.toUpperCase() + word.slice(1) : word))
    .join(" ");
}

/** The agent a model of Your agents runs, by its ID, as the server names them: `claude-code-<alias>`, `codex-<model>`, or `antigravity-<model>`. */
export function agentOfModel(modelId: string): AgentKind | null {
  if (/^codex(?:-|$)/.test(modelId)) return "codex";
  if (/^claude-code-/.test(modelId)) return "claude-code";
  return /^antigravity(?:-|$)/.test(modelId) ? "antigravity" : null;
}

/** A Claude model's ID as Claude's API names it, also with a date after it: `claude-opus-5-6`. */
const CLAUDE_MODEL_ID = /^claude-([a-z]{1,20})-(\d{1,2})(?:-(\d{1,2}))?(?:-\d{8})?$/;

/** Whether an answer's model has one of Claude's own IDs. Only these are recorded and named: a gateway in somebody's own
 * Claude Code settings can answer with a name of its own, which is nobody else's to read. */
export const isClaudeModelId = (id: unknown): id is string => typeof id === "string" && CLAUDE_MODEL_ID.test(id);

/** Such a model in short: "Opus 5.6". */
function claudeModelName(id: string): string {
  const [, family = "", major, minor] = CLAUDE_MODEL_ID.exec(id) ?? [];
  return `${agentModelName(family)} ${major}${minor ? `.${minor}` : ""}`;
}

/** How many versions a name lists, the newest ones, before it only counts the others. */
const NAMED_VERSIONS = 3;
const byVersion = new Intl.Collator("en", { numeric: true }).compare;

/** "Opus 5.6", "Opus 5.6 and Opus 5.7", "Opus 5.7, Opus 5.8, Opus 6 and 2 more". */
function versionsText(ran: Iterable<string>): string {
  const names = [...new Set(ran)].sort(byVersion);
  const listed = names.length > NAMED_VERSIONS ? [...names.slice(-NAMED_VERSIONS), `${names.length - NAMED_VERSIONS} more`] : names;
  return listed.length > 1 ? `${listed.slice(0, -1).join(", ")} and ${listed.at(-1)}` : (listed[0] ?? "");
}

/**
 * A model of Your agents named by its ID alone: "Claude Code · Opus" for
 * `claude-code-opus`, "Codex · GPT 6.2 Sol" for `codex-gpt-6.2-sol`. Null for
 * any other ID. A Claude Code alias runs a newer model with a newer Claude
 * Code: `ran` has the models that answered under it, by their own IDs, as its
 * records say, and names them ("Claude Code · Opus 5.6"), unless one of those
 * records doesn't say which it was.
 */
export function agentModelLabel(modelId: string, ran: Iterable<string | null | undefined> = []): string | null {
  const agent = agentOfModel(modelId);
  const model = agent && modelId.slice(agent.length + 1);
  if (!agent || !model) return null;
  const records = agent === "claude-code" ? [...new Set(ran)] : [];
  // A record from before they said it has nothing, or the alias.
  const said = records.filter(isClaudeModelId);
  const own = said.length && said.length === records.length ? versionsText(said.map(claudeModelName)) : agentModelName(model);
  return `${AGENT_LABELS[agent]} · ${own}`;
}

export type AgentHostView = {
  id: string;
  label: string;
  platform: string;
  connector: ConnectorInfo;
  /**
   * Whether its connector is the release this Octomerge targets (the version
   * it publishes, or a production build of the same content) or the version
   * the connect command installs: false shows "Update available". Null when
   * this Octomerge has no release of the connector to compare with, or the
   * connector isn't Octomerge Connect.
   */
  connectorCurrent: boolean | null;
  /** Heard from within the last minute. */
  connected: boolean;
  lastSeenAt: string;
  createdAt: string;
  /** Its place in the order turns try hosts in, from 0. */
  position: number;
  /** As its connector reported them, with Claude Code's models named by the version they run there where it is known ("Opus 5.6"). */
  agents: AgentReport[];
  /** Whether its connector checks its agents when asked (`POST /api/agent-hosts/check`): Settings offers Check again. */
  checksAgents: boolean;
  /** When its connector last reported its agents after checking them; null before it did. */
  agentsCheckedAt: string | null;
  /** A check asked for in the last half minute that its connector hasn't answered yet. */
  agentsChecking: boolean;
  /**
   * Whether the computer is kept awake while agents work there: `on`, its own setting as last asked for here;
   * `awakeSince`, since when it is kept awake now. Null while it isn't connected, for a computer that doesn't go to
   * sleep by itself and for a connector that doesn't look after it.
   */
  keepAwake: KeepAwakeView | null;
};

export type AgentHostsResponse = {
  /**
   * Whether this server connects agent hosts at all: it grants their sign-in
   * (the `agents` scope) only once its database takes it. Until then the page
   * says so instead of offering the command.
   */
  available: boolean;
  hosts: AgentHostView[];
  /**
   * The versions Octomerge tests: the connector's, as the connect command
   * installs it (production's npm `latest`, the build of the release this
   * server targets that people install; elsewhere the release it targets),
   * and each agent's.
   */
  tested: { connector: string | null; agents: Record<AgentKind, string> };
  /** The command that starts Octomerge Connect against this Octomerge, to show on the page. */
  connectCommand: string;
};

export type AgentHostPatch = { label?: string; keepAwake?: boolean };
export type AgentHostOrder = { hostIds: string[] };
/** The agent to download on a computer that doesn't have it. */
export type AgentInstall = { kind: AgentKind };
/** The hosts to ask for a check of their agents; all of them without `hostIds`. */
export type AgentHostsCheck = { hostIds?: string[] };
