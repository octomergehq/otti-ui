/**
 * What a connected worker can't publish, such as the commits of a project whose
 * history is over its limit, each with why and what helps: under its row in
 * Settings → Workers, in its details there, and in its settings dialog. Nothing
 * for a worker that publishes everything.
 */
import { cn } from "@/lib/utils";
import { refusedText, type WorkerRefusal } from "@/app/chat/worker-selection";
import { formatDateTime } from "@/app/settings/settings-ui";
import { LinkedText } from "./LinkedText";

export function WorkerRefusals({
  worker,
  limit,
  onMore,
  className,
}: {
  worker: { live: boolean; refusals?: WorkerRefusal[] };
  /** How many show, before a button leads to the rest (`onMore`). */
  limit?: number;
  onMore?: () => void;
  className?: string;
}) {
  // What a disconnected worker last reported may be over.
  const refusals = worker.live ? (worker.refusals ?? []) : [];
  if (!refusals.length) return null;
  const shown = refusals.slice(0, limit ?? refusals.length);
  const more = refusals.length - shown.length;
  return (
    <ul role="status" aria-label="Not published" className={cn("space-y-1 text-xs text-amber-700 [overflow-wrap:anywhere] dark:text-amber-400", className)}>
      {shown.map((refusal) => (
        <li key={`${refusal.projectId}:${refusal.branchName}`} title={`Since ${formatDateTime(refusal.since)}`}>
          <span className="font-medium">{refusedText(refusal)}.</span> <LinkedText text={refusal.message} />
        </li>
      ))}
      {more ? (
        <li>
          <button type="button" className="underline underline-offset-2" onClick={onMore}>
            Show {more} more
          </button>
        </li>
      ) : null}
    </ul>
  );
}
