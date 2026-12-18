/**
 * A command line as a shell with syntax highlighting draws it (fish, zsh-syntax-highlighting), for a command's
 * terminal (process-terminal.tsx): its words by their part in the command. A heuristic, never a parser: it reads
 * words, quotes, `$` expansions and operators, and nothing else.
 */
export type ShellTokenKind =
  /** A command's name: the first word of a command after its assignments, and the command `exec`, `sudo`, `env`, `time` or `nohup` runs. */
  | "command"
  | "argument"
  /** An argument that starts with `-`. */
  | "flag"
  /** A quoted string, single or double. */
  | "string"
  /** `$NAME`, `${…}`, `$(…)`. */
  | "variable"
  /** `NAME=` before a command (or after `export`); its value follows as an argument. */
  | "assignment"
  /** `&&`, `||`, `|`, `;`, `&`, redirections. */
  | "operator"
  /** `#` at a word's start, to the line's end. */
  | "comment"
  | "space";

export type ShellToken = { kind: ShellTokenKind; text: string };

const TOKEN = /\s+|#.*$|&&|\|\||[0-9]?>&[0-9]|[0-9]?>>|[0-9]?>|<<<|<<-?|[;|&<]|'[^']*'?|"(?:[^"\\]|\\.)*"?|\$\([^)]*\)?|\$\{[^}]*\}?|\$[A-Za-z_][A-Za-z0-9_]*|\$[0-9#?@*$!-]|[^\s'"$&|;<>#]+|[#$]/g;
const SEPARATOR = /^(?:&&|\|\||[;|&])$/;
const REDIRECTION = /^(?:[0-9]?>&[0-9]|[0-9]?>>|[0-9]?>|<<<|<<-?|<)$/;
const PREFIX_COMMANDS = new Set(["exec", "sudo", "env", "time", "nohup", "command", "xargs"]);

/**
 * One line of a command, highlighted. `expectCommand`: whether the line starts a command (the first line does; a line
 * continued after `\` or an operator carries on its previous line's state, `highlightShellLines`).
 */
export function highlightShellLine(line: string, state: { expectCommand: boolean } = { expectCommand: true }): ShellToken[] {
  const tokens: ShellToken[] = [];
  let word: string[] = [];
  let lastCommand = "";
  const flush = () => {
    if (!word.length) return;
    const text = word.join("");
    const assignment = /^[A-Za-z_][A-Za-z0-9_]*=/.exec(text);
    let role: ShellTokenKind;
    if (assignment && (state.expectCommand || lastCommand === "export" || lastCommand === "env")) role = "assignment";
    else if (state.expectCommand) {
      role = "command";
      lastCommand = text;
      state.expectCommand = PREFIX_COMMANDS.has(text);
    } else role = /^-[^\s]/.test(text) ? "flag" : "argument";
    word.forEach((piece, index) => {
      if (role === "assignment" && index === 0) {
        const name = assignment![0];
        tokens.push({ kind: "assignment", text: name });
        if (piece.length > name.length) tokens.push({ kind: "argument", text: piece.slice(name.length) });
      } else if (piece.startsWith("'") || piece.startsWith('"')) tokens.push({ kind: "string", text: piece });
      else if (piece.startsWith("$") && piece.length > 1) tokens.push({ kind: "variable", text: piece });
      else tokens.push({ kind: role === "assignment" ? "argument" : role, text: piece });
    });
    word = [];
  };
  for (const token of line.match(TOKEN) ?? []) {
    if (/^\s+$/.test(token)) {
      flush();
      tokens.push({ kind: "space", text: token });
    } else if (token.startsWith("#") && !word.length) {
      tokens.push({ kind: "comment", text: token });
    } else if (SEPARATOR.test(token)) {
      flush();
      tokens.push({ kind: "operator", text: token });
      state.expectCommand = true;
      lastCommand = "";
    } else if (REDIRECTION.test(token)) {
      flush();
      tokens.push({ kind: "operator", text: token });
    } else word.push(token);
  }
  flush();
  return tokens;
}

/** A line of a command over several lines: its tokens, or `null` for a line of a heredoc's body, which is data. */
export type ShellLine = ShellToken[] | null;

/**
 * Every line of a command: a line continued with `\` or after an operator goes on with its command, and the body of
 * a heredoc (`<<'EOF'` … `EOF`) is left as it is.
 */
export function highlightShellLines(command: string): ShellLine[] {
  const lines = command.split("\n");
  const state = { expectCommand: true };
  const result: ShellLine[] = [];
  let heredoc: { end: string; tabs: boolean } | null = null;
  for (const line of lines) {
    if (heredoc) {
      result.push(null);
      if ((heredoc.tabs ? line.replace(/^\t+/, "") : line) === heredoc.end) heredoc = null;
      continue;
    }
    const tokens = highlightShellLine(line, state);
    result.push(tokens);
    const opener = /(?<!<)<<(-?)\s*(['"]?)([A-Za-z_][A-Za-z0-9_]*)\2/.exec(line);
    if (opener) heredoc = { end: opener[3]!, tabs: opener[1] === "-" };
    // A line continued with `\` or ending in an operator goes on; any other line ends its command.
    const trimmed = line.trimEnd();
    if (!trimmed.endsWith("\\") && !/(?:&&|\|\||\|)$/.test(trimmed)) state.expectCommand = true;
  }
  return result;
}
