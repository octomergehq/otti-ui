/**
 * What this computer's clients say while they start, for the setup inside the desktop app. The app's bridge gives each
 * client's state and its latest output, and only the output tells how far a start is, that the agents are being
 * downloaded, and that their sign-in waits for an approval. So the setup reads it here, by the lines the app and the
 * clients print, and shows nothing for a line it doesn't know.
 */
import { AGENT_KINDS, AGENT_LABELS, type AgentKind } from "../../../../shared/agent-hosts";

/** A client's output since its latest start, by the lines the app writes into it: what the client said since the app
 * started it, or since the app began to install the release it starts next. */
export function latestRun(log: string): string {
  const started = log.slice(Math.max(0, log.lastIndexOf("] Starting ")));
  const installs = /\n[^\n]*\] (?:Downloading|Installing) /.exec(started);
  return installs ? started.slice(installs.index) : started;
}

/** Whether the app began with a start it was asked for: until then it asks the person first. */
export function startBegan(log: string): boolean {
  const ended = log.split(/^.*\] The (?:worker|browser|connect) exited \(.*$/m).at(-1)!;
  return /\] (?:Downloading|Installing|Starting) /.test(ended);
}

/** `absent`: not found on this computer, so it isn't downloaded. */
export type AgentDownload = "waiting" | "downloading" | "installed" | "failed" | "absent";

export type ConnectProgress = {
  /** Each agent while they are installed; empty when nothing had to be. */
  agents: Partial<Record<AgentKind, AgentDownload>>;
  /** About how much each one's download is, in MB, once it began. */
  megabytes: Partial<Record<AgentKind, number>>;
  /** The code of the sign-in that waits for an approval, as the approval page shows it. */
  code: string | null;
  /** The name the computer connected under. */
  label: string | null;
};

/** The agent a line names, by the start of its name ("Antigravity's CLI" is Antigravity). */
const agentIn = (name: string): AgentKind | null => AGENT_KINDS.find((kind) => name.startsWith(AGENT_LABELS[kind])) ?? null;

export function connectProgress(log: string): ConnectProgress {
  const progress: ConnectProgress = { agents: {}, megabytes: {}, code: null, label: null };
  for (const line of latestRun(log).split("\n")) {
    const install = /^(Installing|Installed|Couldn't install) (.+)/.exec(line);
    const kind = install ? agentIn(install[2]!) : null;
    if (install && kind) {
      progress.agents[kind] = install[1] === "Installing" ? "downloading" : install[1] === "Installed" ? "installed" : "failed";
      const megabytes = /\(a (\d+) MB download/.exec(line)?.[1];
      if (install[1] === "Installing" && megabytes) progress.megabytes[kind] = Number(megabytes);
    }
    const absent = /^(.+?): not found on this computer/.exec(line);
    const missing = absent ? agentIn(absent[1]!) : null;
    if (missing) progress.agents[missing] = "absent";
    const code = /\/auth\?code=([A-Z0-9]{4}-[A-Z0-9]{4})\b/.exec(line);
    if (code) progress.code = code[1]!;
    const connected = /\b(?:Connected to|Registered again with) https?:\/\/\S+ as (\S+?)\.(?:\s|$)/.exec(line);
    if (connected) progress.label = connected[1]!;
    if (connected || /^Approved\./.test(line)) progress.code = null;
  }
  // They come one after another, in this order: the ones after the one under way wait.
  const current = AGENT_KINDS.findIndex((kind) => progress.agents[kind] === "downloading");
  if (current >= 0) for (const kind of AGENT_KINDS.slice(current + 1)) progress.agents[kind] ??= "waiting";
  return progress;
}

/** Whether a worker's words say that it found no Git to run. */
export const gitMissing = (text: string | null | undefined) =>
  /\/usr\/bin\/git\b[\s\S]{0,40}did not report a Git version|(?:spawn|ENOENT|EACCES)[^\n]*\/usr\/bin\/git|found no Git for Windows/i.test(text ?? "");
