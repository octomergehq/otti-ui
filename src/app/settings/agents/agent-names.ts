/**
 * The names Settings → Your agents uses for agent hosts: Octomerge Connect, the
 * open-source connector, and the headings of the manual's page about it that
 * the page links; the protocol it speaks, named
 * after the product; and each agent with the company that makes it, whose
 * mark identifies it (referential use, never combined with the product's or
 * Octomerge Connect's own marks).
 */
import { AGENT_HOST_CLIENT, CREDENTIAL_CLIENT_LABELS } from "@ricsam/r5d-api/credential-scopes";
import { MODEL_MAKER_NAMES, type ModelMaker } from "../../../../shared/model-maker";
import { AGENT_KINDS, AGENT_LABELS, agentModelName, CONNECTOR_PROTOCOL_VERSION, wslDistributionOf, type AgentKind } from "../../../../shared/agent-hosts";
export { agentModelName };
import { PRODUCT_NAME } from "@/app/product-name";
import type { DocsTarget } from "../settings-ui";
import { shortVersion, systemName, wslName } from "../machines/client-info";

/** Octomerge Connect: the connector the page offers, by its name and the device sign-in's client name it reports (`HOST_API_CLIENT`). */
export const OTTI_CONNECT = { name: CREDENTIAL_CLIENT_LABELS[AGENT_HOST_CLIENT], client: AGENT_HOST_CLIENT } as const;

/**
 * The manual's page about Your agents and Octomerge Connect (`docs/platform/your-agents.mdx` in octomergehq/octomerge),
 * at the headings the page links, by the slugs Mintlify gives them. The page links the manual, never Octomerge Connect's
 * repository.
 */
const YOUR_AGENTS_PAGE = "platform/your-agents";
export const YOUR_AGENTS_DOCS = {
  page: { page: YOUR_AGENTS_PAGE },
  connect: { page: YOUR_AGENTS_PAGE, anchor: "connect-a-computer" },
  docker: { page: YOUR_AGENTS_PAGE, anchor: "run-it-in-docker-on-an-always-on-computer" },
  updates: { page: YOUR_AGENTS_PAGE, anchor: "updates" },
} as const satisfies Record<string, DocsTarget>;

/** The open protocol connectors speak, and its version. */
export const CONNECTOR_PROTOCOL = { name: `${PRODUCT_NAME} connector protocol`, version: CONNECTOR_PROTOCOL_VERSION } as const;

/** The company that makes each agent: its mark stands next to the agent's name. */
export const AGENT_MAKERS: Record<AgentKind, ModelMaker> = { "claude-code": "anthropic", codex: "openai", antigravity: "google" };

/** An agent's name; a kind this app doesn't know yet reads as its ID. */
export const agentLabel = (kind: AgentKind): string => AGENT_LABELS[kind] ?? kind;

/** "A", "A and B", "A, B and C". */
export function listText(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

/** "Claude Code, Codex and Antigravity". */
export const ALL_AGENTS_TEXT = listText(AGENT_KINDS.map(agentLabel));
/** "Anthropic, OpenAI and Google", in the agents' order. */
export const ALL_MAKERS_TEXT = listText(AGENT_KINDS.map((kind) => MODEL_MAKER_NAMES[AGENT_MAKERS[kind]]));

/** The agents in the protocol's order; kinds this app doesn't know last, by name. */
export function byAgentOrder<T extends { kind: AgentKind }>(items: readonly T[]): T[] {
  const rank = (kind: AgentKind) => {
    const index = AGENT_KINDS.indexOf(kind);
    return index === -1 ? AGENT_KINDS.length : index;
  };
  return [...items].sort((left, right) => rank(left.kind) - rank(right.kind) || left.kind.localeCompare(right.kind));
}

/** "macOS arm64" for the connector's "darwin arm64", and "Ubuntu (WSL)" for a host in a PC's Linux. */
export function platformText(platform: string): string {
  const wsl = wslDistributionOf(platform);
  if (wsl) return wslName(wsl);
  const [system = "", ...rest] = platform.trim().split(/\s+/);
  return [systemName(system) ?? system, ...rest].filter(Boolean).join(" ");
}

const isWindows = (platform: string) => /^win/i.test(platform.trim());

/** What stands before a command in a host's terminal (`terminalOf`, shared/agent-hosts.ts). */
export const promptOf = (platform: string) => (isWindows(platform) ? ">" : "$");

/** Whether this browser runs on Windows: people mostly connect the computer they look at the page on. */
const windowsHere = () => typeof navigator !== "undefined" && isWindows(navigator.platform);

/**
 * The command that connects a computer, as a terminal of this one takes it. Windows' PowerShell doesn't run npm's script
 * for `npx` (`npx.ps1`) before somebody allows scripts there, and runs `npx.cmd`, as the Command Prompt does.
 */
export const connectCommandHere = (command: string) => (windowsHere() ? command.replace(/^npx(?=\s)/, "npx.cmd") : command);

/** Where somebody types that command on a computer like this one. */
export const terminalHere = () => (windowsHere() ? "PowerShell" : "a terminal");

/** What the agents download on a computer like this one, or in the Linux of a PC, in MB: the lightest alone, and all three
 * together. Antigravity's program for Windows isn't packed. */
export const agentsDownloadHere = (inWsl = false) => (windowsHere() && !inWsl ? { least: 180, most: 610 } : { least: 100, most: 470 });

/** Whether a host is a server rather than a Mac, PC or laptop (a laptop's mark). */
export const isServerPlatform = (platform: string) => /^linux\b/i.test(platform.trim()) && !wslDistributionOf(platform);

/** Whether a host runs Octomerge Connect, rather than another connector. */
export const runsOttiConnect = (connector: { name: string }) => connector.name === OTTI_CONNECT.client || connector.name === OTTI_CONNECT.name;

/**
 * "Octomerge Connect v0.0.196", or another connector by the name and version it reports. Octomerge Connect's versions are the
 * CLI releases' (`0.0.196-prod.<stamp>.g<revision>`, `0.0.196-rev.g<revision>`), so the page shortens them as it does
 * the workers' and browsers' (`shortVersion`) and keeps the whole version for a title (`connectorTitle`).
 */
export function connectorText(connector: { name: string; version: string }): string {
  const ottiConnect = runsOttiConnect(connector);
  const version = ottiConnect && connector.version ? shortVersion(connector.version) : connector.version;
  return [ottiConnect ? OTTI_CONNECT.name : connector.name, version].filter(Boolean).join(" ");
}

/** The connector line's title: Octomerge Connect's whole version, or what any other connector is. */
export function connectorTitle(connector: { name: string; version: string }): string {
  return runsOttiConnect(connector)
    ? [OTTI_CONNECT.name, connector.version].filter(Boolean).join(" ")
    : `A connector other than ${OTTI_CONNECT.name}`;
}
