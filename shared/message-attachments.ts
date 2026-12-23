import { z } from "zod";

/** Session-owned uploads attached explicitly to one message; prompt text is never metadata. */
export const messageAttachmentsSchema = z.array(z.object({
  filename: z.string().min(1).max(200).regex(/^[a-z0-9.-]+$/i).refine(name => name !== "." && name !== ".."),
  /** The upload receipt's owner, independent of subsequent conversation handoffs. */
  worker: z.object({ label: z.string().min(1).max(63), resourceId: z.string().min(1).max(256) }).optional(),
})).max(32);
export type MessageAttachment = z.infer<typeof messageAttachmentsSchema>[number];

/** The name a file gets when its folder already has one of that name: `notes-2.md`, `notes-3.md`, within the 200 characters a filename has. */
export function suffixedFilename(name: string, suffix: number | string): string {
  const dot = name.lastIndexOf(".");
  const extension = dot > 0 ? name.slice(dot) : "";
  const end = `-${suffix}${extension}`;
  return `${(dot > 0 ? name.slice(0, dot) : name).slice(0, Math.max(1, 200 - end.length))}${end}`;
}
