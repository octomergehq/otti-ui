/**
 * The account's workers as a composer's chips and notices show them: the chat's composer, the answer to the agent's
 * questions, a message's editor, Resume and an MCP App's message.
 *
 * Workers report all the time: the load of their host every few seconds, their slots with every command that starts or
 * ends. Nothing of that shows before a worker menu opens, and the menu reads it by itself while it is open
 * (`useWorkerMenu`). So it is left out here, and what a composer gets stays the same object, and renders nothing again,
 * until something it shows has changed. Of the slots it keeps that they are all in use, which a chip says.
 */
import { useQuery } from "@tanstack/react-query";
import { client, queryClient } from "@/api/client";
import { FEED_BACKUP_MS } from "@/lib/feed-backup";
import type { WorkerCapacityView } from "../../../contract";
import { promptWorkers, type PromptWorker } from "./worker-selection";

const WORKERS_KEY = ["getUserWorkers"] as const;
const NONE: PromptWorker[] = [];

type SlotUse = WorkerCapacityView["commands"];
const usedUp = (slots: SlotUse): SlotUse => (slots && slots.used >= slots.total ? { ...slots, used: slots.total } : null);

/** The slots of a kind that are all in use, and nothing else of a worker's capacity. */
function fullSlots(capacity: WorkerCapacityView | null | undefined): WorkerCapacityView | null {
  const commands = usedUp(capacity?.commands ?? null);
  const terminals = usedUp(capacity?.terminals ?? null);
  return capacity && (commands || terminals) ? { ...capacity, commands, terminals, reportedAt: null } : null;
}

type WorkersResponse = Awaited<ReturnType<typeof client.getUserWorkers>>;

function shownWorkers(response: WorkersResponse): PromptWorker[] {
  return promptWorkers(response.payload, queryClient.getQueryState(WORKERS_KEY) ?? "now").map((worker) => ({ ...worker, load: null, reportAge: null, capacity: fullSlots(worker.capacity) }));
}

/** `loaded`: the workers have been read, so that one that isn't among them is no longer the account's. */
export function usePromptWorkers() {
  const query = useQuery({ queryKey: WORKERS_KEY, queryFn: () => client.getUserWorkers({}), refetchInterval: FEED_BACKUP_MS, select: shownWorkers });
  // A read that fails brings nothing to select from, but from then on the last one ages: it is judged again at each.
  const failing = query.errorUpdatedAt > (queryClient.getQueryState(WORKERS_KEY)?.dataUpdatedAt ?? Infinity);
  const last = failing ? queryClient.getQueryData<WorkersResponse>(WORKERS_KEY) : undefined;
  return { workers: last ? shownWorkers(last) : (query.data ?? NONE), loaded: query.data !== undefined, isPending: query.isPending, isError: query.isError };
}
