import { z } from "zod";

/** Session-owned uploads attached explicitly to one message; prompt text is never metadata. */
export const messageAttachmentsSchema = z.array(z.object({
  filename: z.string().min(1).max(200).regex(/^[a-z0-9.-]+$/i).refine(name => name !== "." && name !== ".."),
  /** The upload receipt's owner, independent of subsequent conversation handoffs. */
  worker: z.object({ label: z.string().min(1).max(63), resourceId: z.string().min(1).max(256) }).optional(),
})).max(32);
export type MessageAttachment = z.infer<typeof messageAttachmentsSchema>[number];
