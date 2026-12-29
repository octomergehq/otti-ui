/**
 * What a person names when they delete something from a chat. The server takes exactly that, with what can't stand
 * without it: a tool call's result, a question's answers.
 */
import { z } from "zod";

const itemId = z.string().min(1).max(256);
/** A tool call, a notice or a result inside a fold: its item and its place there (`ChatOutlinePart`). */
const part = z.object({ itemId, index: z.number().int().min(0).max(100_000) }).strict();

export const chatDeletionSchema = z.discriminatedUnion("kind", [
  /** A message, the agent's with the tool calls it made in it; a question with its answers; a notice. */
  z.object({ kind: z.literal("item"), itemId }).strict(),
  /** One tool call, by the step that made it. */
  z.object({ kind: z.literal("call"), itemId, toolCallId: z.string().min(1).max(512) }).strict(),
  /** All that is folded under one line of the transcript, from its first part to its last. */
  z.object({ kind: z.literal("work"), first: part, last: part }).strict(),
]);
export type ChatDeletion = z.infer<typeof chatDeletionSchema>;
