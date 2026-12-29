/**
 * One result of the search page, as a web search shows a page: where the
 * session is (its project and branch, Chats, or a teammate's), its name, which opens it at its best match, and that
 * match's snippet with the searched words in bold; then up to two more of its matches, each opening the chat at
 * itself, and all of them on request (`SessionMatches`, the same search narrowed to the session).
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "@richie-router/react";
import {
  Archive,
  Bot,
  ChevronRight,
  CornerDownRight,
  FolderGit2,
  Loader2,
  MessageSquareText,
  MessagesSquare,
  Server,
  TriangleAlert,
  UserRound,
  Wrench,
} from "lucide-react";
import { client } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { cn } from "@/lib/utils";
import type { ConversationSearchHitView, SessionSearchResultView } from "../../../contract";
import { matchFilters, type SearchState } from "./search-state";
import { sessionLinkProps, type SearchSessionPlace } from "./search-links";

/** A snippet with the searched words in bold (`highlights`, the server's ranges in it). */
export function HighlightedSnippet({ text, highlights }: { text: string; highlights: ReadonlyArray<readonly [number, number]> }) {
  const parts: ReactNode[] = [];
  let at = 0;
  for (const [start, end] of highlights) {
    if (start < at || end > text.length || end <= start) continue;
    if (start > at) parts.push(text.slice(at, start));
    parts.push(
      <b key={start} className="font-semibold text-foreground">
        {text.slice(start, end)}
      </b>,
    );
    at = end;
  }
  if (at < text.length) parts.push(text.slice(at));
  return <>{parts}</>;
}

/** When, as a results page says it: \"just now\", \"5 minutes ago\", \"3 hours ago\", \"Yesterday\", \"3 days ago\", then the date. */
export function whenText(value: string, now = Date.now()): string {
  const time = new Date(value).getTime();
  if (!Number.isFinite(time)) return "";
  const minutes = Math.round((now - time) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.round(hours / 24);
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  const date = new Date(time);
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", ...(date.getFullYear() !== new Date(now).getFullYear() ? { year: "numeric" } : {}) });
}

const fullTime = (value: string) => new Date(value).toLocaleString();

/** Who or what a match is: who wrote it, else the session's person (\"You\" in the user's own), another agent's or a
 * worker's message, the agent's reply, a tool call by its tool, an error. */
function matchAuthor(hit: ConversationSearchHitView, owner: string | null): { icon: ReactNode; label: string } {
  const icon = (Icon: typeof UserRound, className?: string) => <Icon className={cn("size-3.5 shrink-0", className)} aria-hidden="true" />;
  if (hit.kind === "tool") return { icon: icon(Wrench), label: hit.toolName ?? "Tool call" };
  if (hit.kind === "error") return { icon: icon(TriangleAlert, "text-amber-600 dark:text-amber-400"), label: hit.toolName ? `${hit.toolName} error` : "Error" };
  if (hit.author === "assistant") return { icon: icon(MessageSquareText), label: "Agent" };
  if (hit.author === "agent") return { icon: icon(Bot), label: "Another agent" };
  if (hit.author === "worker") return { icon: icon(Server), label: "A worker" };
  return { icon: icon(UserRound), label: hit.writer ? (hit.writer.you ? "You" : hit.writer.name) : (owner ?? "You") };
}

/** A match's snippet as a line shows it: without the tool's name a tool call's text starts with (its line names the
 * tool), and, with `lead`, cut to start at most about `lead` characters before its first bold word, so that a line too
 * short for the whole snippet still shows it; its bold ranges moved with it. */
function focusedSnippet(hit: ConversationSearchHitView, lead: number | null): { text: string; highlights: Array<[number, number]> } {
  let text = hit.snippet;
  let ranges = hit.highlights.map(([start, end]): [number, number] => [start, end]);
  const cut = (from: number, prefix: string) => {
    text = `${prefix}${text.slice(from)}`;
    ranges = ranges
      .map(([start, end]): [number, number] => [start - from + prefix.length, end - from + prefix.length])
      .filter(([start, end]) => start >= prefix.length && end > start);
  };
  if (hit.kind === "tool" && hit.toolName && text.startsWith(`${hit.toolName} `)) cut(hit.toolName.length + 1, "");
  const first = ranges[0];
  if (lead !== null && first && first[0] > lead + 8) {
    let from = first[0] - lead;
    const space = text.indexOf(" ", from);
    if (space !== -1 && space < first[0]) from = space + 1;
    if (/[\uDC00-\uDFFF]/.test(text[from] ?? "")) from -= 1;
    cut(from, "…");
  }
  return { text, highlights: ranges };
}

/** A match's snippet, set in the code font for a tool call (its input, field by field). */
function MatchSnippet({ hit, lead = null, className }: { hit: ConversationSearchHitView; lead?: number | null; className?: string }) {
  const { text, highlights } = focusedSnippet(hit, lead);
  return (
    <span className={cn(hit.kind === "tool" && "font-mono text-[0.8125rem]", className)}>
      <HighlightedSnippet text={text} highlights={highlights} />
    </span>
  );
}

/** One more match of a session: who or what, when, and its snippet on a line (under them on a phone), opening the chat
 * at it. */
function MatchLine({ hit, place, owner }: { hit: ConversationSearchHitView; place: SearchSessionPlace; owner: string | null }) {
  const author = matchAuthor(hit, owner);
  return (
    <li>
      <Link
        {...sessionLinkProps(place, hit.link)}
        className="group/match flex min-w-0 flex-wrap items-baseline gap-x-2 rounded-md px-2 py-1 text-sm text-muted-foreground transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 sm:flex-nowrap"
      >
        <span className="flex shrink-0 items-center gap-1.5 self-center text-xs font-medium text-foreground/80">
          {author.icon}
          {author.label}
        </span>
        <time dateTime={hit.createdAt} title={fullTime(hit.createdAt)} className="shrink-0 text-xs tabular-nums">
          {whenText(hit.createdAt)}
        </time>
        <MatchSnippet
          hit={hit}
          lead={24}
          className="min-w-0 basis-full line-clamp-2 [overflow-wrap:anywhere] group-hover/match:text-foreground/90 sm:flex-1 sm:basis-auto sm:line-clamp-1"
        />
      </Link>
    </li>
  );
}

/** Every match of a session, newest first, 20 at a time: the search's own words and filters, narrowed to it. */
function SessionMatches({ state, place, owner }: { state: SearchState; place: SearchSessionPlace; owner: string | null }) {
  const [hits, setHits] = useState<ConversationSearchHitView[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);

  const load = (after: string | null) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError(null);
    void client
      .r5dctlConversationSearch({
        query: { q: state.q.trim(), session: place.id, limit: 20, ...matchFilters(state), ...(after ? { cursor: after } : {}) },
        abortSignal: controller.signal,
      })
      .then((response) => {
        if (controller.signal.aborted || response.status !== 200) return;
        setHits((current) => {
          const seen = new Set(current.map((hit) => `${hit.nodeId}\u0000${hit.part}`));
          return [...current, ...response.payload.results.filter((hit) => !seen.has(`${hit.nodeId}\u0000${hit.part}`))];
        });
        setCursor(response.payload.nextCursor);
      })
      .catch((cause) => {
        if (!controller.signal.aborted) setError(apiErrorMessage(cause, "Could not load the matches. Try again."));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
  };

  useEffect(() => {
    load(null);
    return () => request.current?.abort();
    // The search is the page's: a new one replaces this list (its key).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="mt-1 -ml-2 space-y-1">
      {hits.length ? (
        <ul className="space-y-0.5" aria-label="Matches">
          {hits.map((hit) => (
            <MatchLine key={`${hit.nodeId}:${hit.part}`} hit={hit} place={place} owner={owner} />
          ))}
        </ul>
      ) : null}
      {error ? (
        <p role="alert" className="px-2 text-sm text-destructive">
          {error}{" "}
          <button type="button" className="cursor-pointer underline underline-offset-2" onClick={() => load(cursor)}>
            Retry
          </button>
        </p>
      ) : loading ? (
        <p role="status" className="flex items-center gap-2 px-2 text-xs text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
          Loading matches…
        </p>
      ) : cursor ? (
        <button type="button" onClick={() => load(cursor)} className="cursor-pointer px-2 text-xs font-medium text-cyan-700 hover:underline dark:text-cyan-400">
          Show more matches
        </button>
      ) : null}
    </div>
  );
}

/** Where a session is, as a results page names a page's site: its project and branch, No project, or a teammate's. */
function Breadcrumb({ result, projectLabel }: { result: SessionSearchResultView; projectLabel: string }) {
  const Icon = result.shared ? FolderGit2 : result.projectId ? FolderGit2 : MessagesSquare;
  return (
    <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
      <span
        aria-hidden="true"
        className="flex size-6 shrink-0 items-center justify-center rounded-full border border-border bg-muted/60 text-muted-foreground"
      >
        <Icon className="size-3.5" />
      </span>
      <span className="min-w-0 truncate">
        <span className="font-medium text-foreground/85">{projectLabel}</span>
        {result.branchName ? (
          <>
            <ChevronRight className="mx-0.5 inline size-3 align-[-2px]" aria-hidden="true" />
            <span className="font-mono text-[0.6875rem]">{result.branchName}</span>
          </>
        ) : null}
      </span>
      {result.archived ? (
        <span className="ml-1 inline-flex shrink-0 items-center gap-1 rounded-full border border-border px-1.5 py-px text-[0.625rem] font-medium uppercase tracking-wide">
          <Archive className="size-2.5" aria-hidden="true" />
          Archived
        </span>
      ) : null}
    </div>
  );
}

export function SessionResult({
  result,
  state,
  projectLabel,
  position,
}: {
  result: SessionSearchResultView;
  state: SearchState;
  projectLabel: string;
  position: number;
}) {
  const [showAll, setShowAll] = useState(false);
  const place: SearchSessionPlace = { id: result.id, projectId: result.projectId, branchName: result.branchName, shared: result.shared };
  const owner = result.shared ? (result.shared.teamChat ? `Someone in ${result.shared.teamName}` : result.shared.owner.name) : null;
  const [best, ...more] = result.hits;
  const titleId = `search-result-${position}`;
  const shown = result.hits.length;
  const name = result.name?.trim() || "Untitled chat";
  const parent = result.parent;
  return (
    <li className="min-w-0" aria-labelledby={titleId}>
      <Breadcrumb result={result} projectLabel={projectLabel} />
      <h3 id={titleId} className="mt-1 text-lg leading-snug font-medium">
        <Link
          {...sessionLinkProps(place, best?.link ?? null)}
          className="rounded-sm text-cyan-800 decoration-cyan-800/40 underline-offset-[3px] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 dark:text-cyan-300 dark:decoration-cyan-300/40"
        >
          {name}
        </Link>
      </h3>
      {parent || result.shared ? (
        <p className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
          {parent ? (
            <span className="inline-flex min-w-0 items-center gap-1">
              <CornerDownRight className="size-3 shrink-0" aria-hidden="true" />
              Sub-agent of
              <Link
                {...sessionLinkProps({ id: parent.id, projectId: parent.projectId, branchName: parent.branchName, shared: parent.shared })}
                className="max-w-[18rem] truncate font-medium text-foreground/80 hover:underline"
              >
                {parent.name?.trim() || "Untitled chat"}
              </Link>
            </span>
          ) : null}
          {parent && result.shared ? <span aria-hidden="true">·</span> : null}
          {result.shared ? (
            <span className="inline-flex min-w-0 items-center gap-1">
              {result.shared.owner.avatarUrl ? <img src={result.shared.owner.avatarUrl} alt="" className="size-3.5 shrink-0 rounded-full" /> : null}
              {result.shared.teamChat ? (
                <span className="font-medium text-foreground/80">{result.shared.teamName}&apos;s own</span>
              ) : (
                <>
                  Shared by <span className="font-medium text-foreground/80">{result.shared.owner.name}</span> in{" "}
                  <span className="font-medium text-foreground/80">{result.shared.teamName}</span>
                </>
              )}
            </span>
          ) : null}
        </p>
      ) : null}
      {best ? (
        <p className="mt-1 line-clamp-3 text-sm leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
          <span className="text-foreground/70">
            <time dateTime={best.createdAt} title={fullTime(best.createdAt)}>
              {whenText(best.createdAt)}
            </time>
            {" · "}
            {matchAuthor(best, owner).label}
            {" — "}
          </span>
          <MatchSnippet hit={best} />
        </p>
      ) : (
        <p className="mt-1 text-sm text-muted-foreground">
          {result.idMatch ? "Found by its ID" : result.nameMatch ? "Its name matches" : "It matches"}
          {" · updated "}
          <time dateTime={result.updatedAt} title={fullTime(result.updatedAt)}>
            {whenText(result.updatedAt).replace(/^Yesterday$/, "yesterday")}
          </time>
        </p>
      )}
      {showAll ? (
        <SessionMatches state={state} place={place} owner={owner} />
      ) : more.length ? (
        <ul className="mt-1 -ml-2 space-y-0.5" aria-label="More matches">
          {more.map((hit) => (
            <MatchLine key={`${hit.nodeId}:${hit.part}`} hit={hit} place={place} owner={owner} />
          ))}
        </ul>
      ) : null}
      {result.matches > shown && !showAll ? (
        <button
          type="button"
          onClick={() => setShowAll(true)}
          className="mt-1 cursor-pointer text-xs font-medium text-cyan-700 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 dark:text-cyan-400"
        >
          Show all {result.matches} matches
        </button>
      ) : null}
    </li>
  );
}
