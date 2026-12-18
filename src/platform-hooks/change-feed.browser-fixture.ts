/**
 * A stand-in for `/api/events/user` in browser fixtures: a bounded SSE
 * stream that opens like the server's (heartbeat, retry, hello) and lets a
 * test announce changes the way the server's change feed would.
 */
import { CATALOG_QUERY_FAMILIES } from "./user-events-subscription";
import type { ChangeFeedQueryKey } from "../../shared/change-feed";

export function createChangeFeedFixture(options: { lifetimeMs?: number; heartbeatMs?: number } = {}) {
  const lifetimeMs = options.lifetimeMs ?? 25_000;
  const heartbeatMs = options.heartbeatMs ?? 5_000;
  const encoder = new TextEncoder();
  const streams = new Map<ReadableStreamDefaultController<Uint8Array>, () => void>();
  let version = 0;
  let revision = Date.now() * 1000;
  let opened = 0;
  const frame = (type: string, data: unknown) => encoder.encode(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
  const entry = () => ({ family: "fixture", scope: "", fingerprint: String(version), keys: CATALOG_QUERY_FAMILIES.map((family) => [family]) });
  return {
    /** Streams opened so far (initial connection and reconnects). */
    get opened() {
      return opened;
    },
    handle(request: Request): Response | null {
      if (new URL(request.url).pathname !== "/api/events/user") return null;
      let end = () => {};
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          opened++;
          const heartbeat = setInterval(() => controller.enqueue(encoder.encode("event: heartbeat\ndata: {}\n\n")), heartbeatMs);
          end = () => {
            clearInterval(heartbeat);
            clearTimeout(lifetime);
            if (!streams.delete(controller)) return;
            try {
              controller.close();
            } catch {
              /* The reader already cancelled. */
            }
          };
          const lifetime = setTimeout(end, lifetimeMs);
          streams.set(controller, end);
          controller.enqueue(encoder.encode("event: heartbeat\ndata: {}\n\nretry: 1000\n\n"));
          controller.enqueue(frame("hello", { type: "hello", protocol: 1, revision: ++revision, entries: [entry()] }));
        },
        cancel: () => end(),
      });
      return new Response(body, { headers: { "content-type": "text/event-stream", "cache-control": "no-cache" } });
    },
    /** Announces a change to every open stream, as the server's feed would. */
    invalidate(keys: ChangeFeedQueryKey[]) {
      version++;
      const event = { type: "invalidate", revision: ++revision, keys, changes: [{ ...entry(), keys }] };
      for (const controller of streams.keys()) controller.enqueue(frame("invalidate", event));
    },
    close() {
      for (const end of [...streams.values()]) end();
    },
  };
}
