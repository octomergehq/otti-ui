/**
 * What chips show of the sessions they mention: each
 * chip asks for its session by ID, a full ID or a short one (`d5b47412`),
 * and the asks of one moment go to the server together
 * (`resolveSessionMentions`). The server answers only what the signed-in user
 * reads now, so a session they can't read resolves to null and its chip says
 * so; a short ID resolves to the one session they read that it starts, and to
 * null when there is none or more than one. The `@` list primes the session
 * it inserts, so a new chip shows at once.
 */
import { useQuery } from "@tanstack/react-query";
import { client, queryClient } from "@/api/client";
import { getMobileChatHeaderSessionName } from "@/app/components/MobileChatHeader";

export type SessionMention = Extract<Awaited<ReturnType<typeof client.resolveSessionMentions>>, { status: 200 }>["payload"]["sessions"][number];

const sessionMentionKey = (sessionId: string) => ["sessionMention", sessionId] as const;
/** How long a chip keeps what it read: a share revoked meanwhile shows when it reads again. */
const STALE_MS = 60_000;
/** The asks of one render go out together. */
const BATCH_MS = 10;
/** The server's limit per request (SESSION_MENTION_MAX_IDS). */
const MAX_IDS = 50;

type Waiter = { resolve: (session: SessionMention | null) => void; reject: (error: unknown) => void };
let waiting = new Map<string, Waiter[]>();
let timer: ReturnType<typeof setTimeout> | null = null;

function flush() {
  timer = null;
  const batch = waiting;
  waiting = new Map();
  const ids = [...batch.keys()];
  for (let start = 0; start < ids.length; start += MAX_IDS) {
    const chunk = ids.slice(start, start + MAX_IDS);
    client.resolveSessionMentions({ query: { ids: chunk.join(",") } }).then(
      (response) => {
        const found = new Map(response.status === 200 ? response.payload.sessions.map((session) => [session.id, session]) : []);
        // A short ID asks for the session the server found that it starts.
        const shortIds = new Map(response.status === 200 ? Object.entries(response.payload.shortIds) : []);
        for (const id of chunk) for (const waiter of batch.get(id) ?? []) waiter.resolve(found.get(shortIds.get(id) ?? id) ?? null);
      },
      (error: unknown) => {
        for (const id of chunk) for (const waiter of batch.get(id) ?? []) waiter.reject(error);
      },
    );
  }
}

function loadSessionMention(sessionId: string): Promise<SessionMention | null> {
  return new Promise((resolve, reject) => {
    waiting.set(sessionId, [...(waiting.get(sessionId) ?? []), { resolve, reject }]);
    timer ??= setTimeout(flush, BATCH_MS);
  });
}

/** The mentioned session as the signed-in user reads it: null when they can't. */
export function useSessionMention(sessionId: string) {
  return useQuery({ queryKey: sessionMentionKey(sessionId), queryFn: () => loadSessionMention(sessionId), enabled: !!sessionId, staleTime: STALE_MS, retry: 1 });
}

/** A session the `@` list just inserted: its chip needs no request. */
export function primeSessionMention(session: SessionMention): void {
  queryClient.setQueryData(sessionMentionKey(session.id), session);
}

/** What the reader may read of the session changed (they deleted it): its chips ask again. */
export function refreshSessionMention(sessionId: string): void {
  void queryClient.invalidateQueries({ queryKey: sessionMentionKey(sessionId) });
}

/** A chip's tooltip: whose session it is, in which team it is shared, and its name. */
export function sessionMentionTitle(session: SessionMention): string {
  const name = getMobileChatHeaderSessionName(session);
  return session.own ? `Your chat: ${name}` : session.teamChat ? `${session.owner.name}'s chat: ${name}` : `${session.owner.name}'s chat, shared in ${session.team?.name ?? "your team"}: ${name}`;
}
