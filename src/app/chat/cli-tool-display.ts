/**
 * The own tool calls of an agent of Your agents in the chat: Claude Code's,
 * Codex's and Antigravity's tools, recorded as `cli_<tool>` calls with the
 * result the agent reported (`cli_tool`). Their inputs are the agent's own
 * shapes: untrusted display data, read field by field.
 */
import type { ToolDisplayIcon, ToolDisplayMeta } from "./tool-call-display";

export const isCliToolName = (name: string) => name.startsWith("cli_");

const LABELS: Record<string, string> = {
  commandExecution: "Command",
  fileChange: "File change",
  mcpToolCall: "MCP tool",
  webSearch: "Web search",
  imageGeneration: "Image generation",
  imageView: "Image",
  collabAgentToolCall: "Agent",
};

const ICONS: Record<string, ToolDisplayIcon> = {
  Bash: "terminal",
  BashOutput: "terminal",
  KillShell: "terminal",
  commandExecution: "terminal",
  run_command: "terminal",
  Read: "file-text",
  read_file: "file-text",
  imageView: "image",
  Write: "file-code",
  write_file: "file-code",
  Edit: "pencil",
  MultiEdit: "pencil",
  NotebookEdit: "pencil",
  fileChange: "pencil",
  edit_file: "pencil",
  Grep: "search",
  Glob: "search",
  ToolSearch: "search",
  WebSearch: "globe",
  WebFetch: "globe",
  webSearch: "globe",
  search_web: "globe",
  Task: "layers",
  Agent: "layers",
  collabAgentToolCall: "layers",
  invoke_subagent: "layers",
  mcpToolCall: "layers",
  TodoWrite: "check-circle",
  Skill: "clipboard-check",
};

/** The input field a call is known by: its command, file, pattern, address or query. */
function cliToolDetail(input: unknown): string | undefined {
  if (!input || typeof input !== "object" || Array.isArray(input)) return undefined;
  const record = input as Record<string, unknown>;
  if (typeof record.command === "string" && record.command.trim()) return firstLine(unwrapShell(record.command));
  for (const key of ["file_path", "path", "notebook_path", "pattern", "url", "query", "description", "skill", "subject"]) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return firstLine(value);
  }
  if (Array.isArray(record.changes)) {
    const paths = record.changes.map((change) => (change && typeof change === "object" ? (change as { path?: unknown }).path : undefined)).filter((path): path is string => typeof path === "string");
    if (paths.length) return paths.length > 1 ? `${paths[0]} and ${paths.length - 1} more` : paths[0];
  }
  if (typeof record.server === "string" && typeof record.tool === "string") return `${record.server}.${record.tool}`;
  return undefined;
}

export function cliToolMeta(call: { name: string; input: unknown }, streaming: boolean): ToolDisplayMeta {
  const tool = call.name.slice("cli_".length) || "tool";
  const detail = cliToolDetail(call.input);
  return { variant: "inline", icon: ICONS[tool] ?? "terminal", label: LABELS[tool] ?? tool, ...(detail ? { detail } : {}), animateIcon: streaming };
}

function firstLine(text: string): string {
  return text.trim().split("\n")[0]!.slice(0, 200);
}

/** The words of a shell command line, with its quotes and escapes resolved; null for one this reader doesn't follow. */
function shellWords(line: string): string[] | null {
  const words: string[] = [];
  let word = "";
  let inWord = false;
  for (let index = 0; index < line.length; index++) {
    const char = line[index]!;
    if (char === "'") {
      const end = line.indexOf("'", index + 1);
      if (end < 0) return null;
      word += line.slice(index + 1, end);
      index = end;
      inWord = true;
    } else if (char === '"') {
      let end = index + 1;
      for (; end < line.length && line[end] !== '"'; end++) {
        const next = line[end + 1];
        if (line[end] === "\\" && next !== undefined && "\"\\$`\n".includes(next)) {
          if (next !== "\n") word += next;
          end++;
        } else word += line[end];
      }
      if (end >= line.length) return null;
      index = end;
      inWord = true;
    } else if (char === "\\") {
      if (index + 1 < line.length) word += line[++index];
      inWord = true;
    } else if (/\s/.test(char)) {
      if (inWord) words.push(word);
      word = "";
      inWord = false;
    } else {
      word += char;
      inWord = true;
    }
  }
  if (inWord) words.push(word);
  return words;
}

/** Codex runs a command through the user's shell (`/bin/zsh -lc '…'`): the command is what it runs. */
function unwrapShell(command: string): string {
  const words = shellWords(command.trim());
  return words && words.length === 3 && /(?:^|\/)(?:ba|z|da|k)?sh$/.test(words[0]!) && /^-l?c$/.test(words[1]!) ? words[2]! : command;
}

const field = (input: unknown, key: string): string | undefined => {
  const value = input && typeof input === "object" && !Array.isArray(input) ? (input as Record<string, unknown>)[key] : undefined;
  return typeof value === "string" && value.trim() ? firstLine(value) : undefined;
};

/**
 * How one of a CLI's own calls reads in its row: the verb once it is done and
 * while it runs, what it acted on, and whether that is code.
 */
export function cliToolSummary(call: { name: string; input: unknown }): { past: string; present: string; argument?: string; code: boolean; note?: string } {
  const tool = call.name.slice("cli_".length) || "tool";
  const detail = cliToolDetail(call.input);
  switch (tool) {
    case "Bash":
    case "commandExecution":
    case "run_command": {
      // The whole command: the row shows its first line and marks the rest.
      const command = field(call.input, "command") !== undefined ? unwrapShell(String((call.input as Record<string, unknown>).command)).trim().slice(0, 2_000) : undefined;
      // Claude Code's background command returns as soon as it started; its notice comes later.
      const background = (call.input as Record<string, unknown> | null)?.run_in_background === true;
      return background
        ? { past: "Started", present: "Starting", ...(command ? { argument: command } : {}), code: true, note: "in the background" }
        : { past: "Ran", present: "Running", ...(command ? { argument: command } : {}), code: true };
    }
    case "Read":
    case "read_file":
      return { past: "Read", present: "Reading", ...(detail ? { argument: detail } : {}), code: true };
    case "Write":
    case "write_file":
      return { past: "Wrote", present: "Writing", ...(detail ? { argument: detail } : {}), code: true };
    case "Edit":
    case "MultiEdit":
    case "NotebookEdit":
    case "edit_file":
      return { past: "Edited", present: "Editing", ...(detail ? { argument: detail } : {}), code: true };
    case "fileChange":
      return { past: "Changed", present: "Changing", ...(detail ? { argument: detail } : {}), code: true };
    case "Grep":
      return { past: "Searched for", present: "Searching for", ...(detail ? { argument: detail } : {}), code: true };
    case "Glob":
      return { past: "Listed", present: "Listing", ...(detail ? { argument: detail } : {}), code: true };
    case "WebSearch":
    case "webSearch":
    case "search_web":
      return { past: "Searched the web for", present: "Searching the web for", ...(detail ? { argument: detail } : {}), code: false };
    case "WebFetch":
      return { past: "Fetched", present: "Fetching", ...(detail ? { argument: detail } : {}), code: true };
    case "ToolSearch":
      return { past: "Looked up tools", present: "Looking up tools", ...(detail ? { argument: detail } : {}), code: true };
    case "Task":
    case "Agent":
    case "collabAgentToolCall":
    case "invoke_subagent":
      return { past: "Ran a sub-agent", present: "Running a sub-agent", ...(detail ? { argument: detail } : {}), code: false };
    case "TodoWrite":
      return { past: "Updated the to-do list", present: "Updating the to-do list", code: false };
    case "BashOutput":
    case "KillShell": {
      const shell = field(call.input, "bash_id") ?? field(call.input, "shell_id");
      return tool === "BashOutput"
        ? { past: "Read the output of", present: "Reading the output of", ...(shell ? { argument: shell } : {}), code: true }
        : { past: "Stopped", present: "Stopping", ...(shell ? { argument: shell } : {}), code: true };
    }
    default:
      return { past: `Used ${LABELS[tool] ?? tool}`, present: `Using ${LABELS[tool] ?? tool}`, ...(detail ? { argument: detail } : {}), code: true };
  }
}

/** A CLI call's result as its row ends: failed, with its exit code when it has one. */
export function cliToolOutcome(output: unknown): { failed: boolean; text?: string } {
  if (!output || typeof output !== "object" || Array.isArray(output)) return { failed: false };
  const record = output as Record<string, unknown>;
  if (typeof record.exitCode === "number" && record.exitCode !== 0) return { failed: true, text: `exit ${record.exitCode}` };
  return record.isError === true ? { failed: true, text: "failed" } : { failed: false };
}
