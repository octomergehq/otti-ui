/**
 * Reads again what the change feed names, one read of a query at a time.
 *
 * `invalidateQueries` alone lets go of a running read and starts another. The one let go goes on all the same: the server
 * works it out for nobody, and in Chrome, which sends the requests for one address one after the other across all of a
 * person's tabs, it stands in line before the others. Where changes come faster than answers that line only grew, and a
 * list came the better part of a minute late. So a change that comes while a query is read lets that read end and show, and
 * then the query is read once more, however many changes came meanwhile: a tab has one read of a query under way at most,
 * and asks a slow server less often.
 *
 * A read that hangs doesn't hold the changes up: past `READ_LIMIT_MS` a change starts another one.
 *
 * What lets go of a read on purpose stays in charge: a change the user makes stops the reads that would undo it
 * (`cancelQueries`), and reads again itself once the server has it. A query that is read for the first time is left alone,
 * as `invalidateQueries` leaves it.
 */
import type { Query, QueryClient, QueryKey } from "@tanstack/react-query";

/** How long a change waits for the read under way. A read that waits for those of a dozen other tabs ends well before. */
const READ_LIMIT_MS = 20_000;

export function createQueryRefresher(client: QueryClient) {
  const cache = client.getQueryCache();
  /** The queries that changed since their running read began. */
  const changed = new Set<Query>();
  /** When a query's latest read began. */
  const began = new WeakMap<Query, number>();
  const read = (query: Query) => void client.invalidateQueries({ queryKey: query.queryKey, exact: true });
  const stop = cache.subscribe((event) => {
    const query = event.query as Query;
    if (event.type === "updated" && event.action.type === "fetch") began.set(query, Date.now());
    if (!changed.has(query)) return;
    if (event.type === "removed") changed.delete(query);
    if (event.type !== "updated") return;
    const { type } = event.action;
    // Another read has begun since, which has the change.
    if (type === "fetch") changed.delete(query);
    else if (query.state.fetchStatus === "idle") {
      changed.delete(query);
      // Not one that somebody stopped: they read it again themselves.
      if (type === "success" || type === "error") queueMicrotask(() => read(query));
    }
  });
  return {
    refresh(keys: Iterable<QueryKey>) {
      const queries = new Set<Query>();
      for (const queryKey of keys) for (const query of cache.findAll({ queryKey: [...queryKey] })) queries.add(query);
      for (const query of queries) {
        if (query.state.fetchStatus === "idle") read(query);
        else if (query.state.data === undefined) continue;
        else if (Date.now() - (began.get(query) ?? Date.now()) > READ_LIMIT_MS) read(query);
        else changed.add(query);
      }
    },
    stop() {
      stop();
      changed.clear();
    },
  };
}
