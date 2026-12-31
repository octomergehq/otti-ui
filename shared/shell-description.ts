import { z } from "zod";

/** The longest label a shell command has, in characters. An agent is asked for about 40, so this only bounds a text that
 * is no label. The server keeps a little more of a description, so that a label cut here says so. */
export const SHELL_DESCRIPTION_MAX_LENGTH = 160;

/** The label a shell description shows as: one line (line breaks and runs of
 * whitespace become one space), whole. What shows it cuts it to the room it
 * has; here only a text over the longest length is cut, with an ellipsis.
 * Empty when the description holds no text. */
export function shellDescriptionLabel(value: string): string {
  const line = value.replace(/\s+/g, " ").trim();
  return line.length > SHELL_DESCRIPTION_MAX_LENGTH ? `${line.slice(0, SHELL_DESCRIPTION_MAX_LENGTH - 1).trimEnd()}…` : line;
}

/** The description as the model is told about it. No limit it could be
 * refused for: a refused shell call costs the agent a step to repeat, so a
 * long or multi-line description is shortened instead. */
export const SHELL_DESCRIPTION_JSON_SCHEMA = {
  type: "string",
  description: "Short human-readable purpose of the command, shown in the chat instead of the command: one line of about 40 characters (a longer one is shortened). For example: Check TypeScript types.",
} as const;

/** The model's short, human-readable label, never part of the executed
 * command: any text with a visible character, parsed to the label it shows as. */
export const ShellDescription = z.string().transform(shellDescriptionLabel).pipe(z.string().min(1, "Give the command a short description."));
