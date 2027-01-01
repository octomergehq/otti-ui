import { z } from "zod";

/** The longest name a file has. */
export const FILENAME_MAX_LENGTH = 200;
/** As many files as a message takes. */
export const MESSAGE_FILES_MAX = 32;

/** Session-owned uploads attached explicitly to one message; prompt text is never metadata. */
export const messageAttachmentsSchema = z.array(z.object({
  filename: z.string().min(1).max(FILENAME_MAX_LENGTH).regex(/^[a-z0-9.-]+$/i).refine(name => name !== "." && name !== ".."),
  /** The upload receipt's owner, independent of subsequent conversation handoffs. */
  worker: z.object({ label: z.string().min(1).max(63), resourceId: z.string().min(1).max(256) }).optional(),
})).max(MESSAGE_FILES_MAX);
export type MessageAttachment = z.infer<typeof messageAttachmentsSchema>[number];

/** A name with `suffix` before its extension, no longer than a file's name is: its start gives way. */
function filenameWith(name: string, suffix: string): string {
  const dot = name.lastIndexOf(".");
  const end = `${suffix}${dot > 0 ? name.slice(dot) : ""}`.slice(0, FILENAME_MAX_LENGTH - 1);
  return `${(dot > 0 ? name.slice(0, dot) : name).slice(0, FILENAME_MAX_LENGTH - end.length)}${end}`;
}
/** The name a file gets when its folder already has one of that name: `notes-2.md`, `notes-3.md`. */
export const suffixedFilename = (name: string, suffix: number | string): string => filenameWith(name, `-${suffix}`);
/** A name as long as a file's may be: a longer one keeps its start and its extension. */
export const shortenedFilename = (name: string): string => (name.length > FILENAME_MAX_LENGTH ? filenameWith(name, "") : name);
