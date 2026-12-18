import { z } from "zod";

/** Deliberately excludes workspace heads, members, requests, results and errors. */
export const sessionTransferSchema = z.object({
  id: z.string().max(200),
  phase: z.enum(["publish", "hydrate", "confirmed", "unknown"]),
  target: z.string().max(200).nullable(),
  previousWorker: z.string().max(200).nullable(),
  inputDelivery: z.boolean().optional(),
  deliveries: z.array(z.object({
    step: z.enum(["publish", "hydrate"]),
    actionId: z.string().max(200),
    delivery: z.enum(["not_recorded", "queued", "delivered", "admitted", "acknowledged"]),
    state: z.enum(["not_recorded", "pending", "completed", "rejected", "unknown"]),
  })).max(2),
});
export type SessionTransfer = z.infer<typeof sessionTransferSchema>;
const label = (value: unknown) => typeof value === "string" && value.length <= 200 && !/[\x00-\x1f\x7f]/.test(value) ? value : null;
export function projectSessionTransfer(metadata: unknown): SessionTransfer | null {
  const pending = (metadata as { product?: { pendingWorker?: Record<string, unknown> } } | null)?.product?.pendingWorker;
  if (!pending || typeof pending !== "object" || !label(pending.id)) return null;
  return {
    id: label(pending.id)!,
    phase: ["publish", "hydrate", "confirmed"].includes(String(pending.phase)) ? pending.phase as SessionTransfer["phase"] : "unknown",
    target: label(pending.label), previousWorker: label(pending.previousWorker), deliveries: [],
    ...(typeof pending.deliveredInputNodeId === "string" ? { inputDelivery: true } : {}),
  };
}
/** A move of a chat to another worker while it runs, as the chat shows it: the
 * step it is at. A move runs to its end in the request that started it, and
 * the chat's next access settles one whose process stopped, so
 * there is nothing to retry; the chat takes input again once it finishes. */
export function sessionTransferMessage(transfer: SessionTransfer): string {
  const target = transfer.target ? `'${transfer.target}'` : "the other worker";
  const step = transfer.phase === "publish"
    ? `${transfer.previousWorker ? `'${transfer.previousWorker}'` : "the current worker"} is synchronizing its workspace`
    : transfer.phase === "hydrate" ? `${target} is loading the workspace`
    : transfer.phase === "confirmed" ? "finishing" : "in progress";
  return `Moving this chat to ${transfer.target ? `worker ${target}` : "another worker"}: ${step}. The chat takes messages again once the move finishes.`;
}
