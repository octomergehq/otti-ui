import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Loader2, X } from "lucide-react";
import { useBackCloses } from "@/app/navigation/use-app-history";
import { useChatSearchControl } from "./chat-search-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  CHAT_SEARCH_DEFAULT_LIMIT,
  CHAT_SEARCH_MAX_QUERY_LENGTH,
  type ChatSearchPage,
  type ChatSearchResult,
} from "../../../shared/chat-search";
import { readJsonResponse } from "../../../shared/http-response";
import { describeMessageOrigin } from "../../../shared/message-origin";
import { useNamesWorkers } from "./chat-access";

export type ChatSearchSelection = ChatSearchResult & { navigation: number };

export function SearchSnippet({ result }: { result: ChatSearchResult }) {
  return (
    <>
      {result.snippet.slice(0, result.matchStart)}
      <mark className="rounded bg-yellow-200 text-black">{result.snippet.slice(result.matchStart, result.matchEnd)}</mark>
      {result.snippet.slice(result.matchEnd)}
    </>
  );
}

/** Search is server-side: neither unloaded history nor other branches need to be downloaded. */
export function ChatSearch({
  sessionId,
  onNavigate,
  onSelection,
  onSearchStart,
  basePath = "/api/sessions",
  className = "sticky top-[calc(3rem+var(--sticky-notice-height))] z-30",
}: {
  sessionId: string;
  onNavigate: (id: string, signal: AbortSignal) => Promise<boolean>;
  onSelection: (result: ChatSearchSelection | null) => void;
  onSearchStart?: () => void;
  /** The session routes' base path: a team member searches through the team's. */
  basePath?: string;
  /** Where the panel sits: under the chat page's top bar (and a notice stuck under it, index.css) by default; Latest's preview puts it above its transcript. */
  className?: string;
}) {
  const { open, closeSearch, fieldRef: input } = useChatSearchControl();
  // A teammate's read names no worker.
  const workers = useNamesWorkers();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ChatSearchResult[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [jumpError, setJumpError] = useState<string | null>(null);
  const [jumping, setJumping] = useState(false);
  const [active, setActive] = useState(-1);
  const [retry, setRetry] = useState(0);
  const request = useRef<AbortController | null>(null);
  const navigation = useRef<AbortController | null>(null);
  const sequence = useRef(0);
  const term = query.trim();

  const clearSelection = useCallback(() => {
    navigation.current?.abort();
    setJumping(false);
    setJumpError(null);
    setActive(-1);
    onSelection(null);
  }, [onSelection]);

  const close = useCallback(() => {
    request.current?.abort();
    clearSelection();
    closeSearch();
  }, [clearSelection, closeSearch]);
  // On a phone Back closes it, where the transcript is.
  useBackCloses(open, close);

  useEffect(() => {
    if (open) input.current?.focus({ preventScroll: true });
  }, [input, open]);

  const fetchPage = useCallback(
    async (q: string, after: string | null, signal: AbortSignal) => {
      const params = new URLSearchParams({ q, limit: String(CHAT_SEARCH_DEFAULT_LIMIT) });
      if (after) params.set("cursor", after);
      const response = await fetch(`${basePath}/${encodeURIComponent(sessionId)}/search?${params}`, {
        signal,
        credentials: "same-origin",
      });
      if (!response.ok) throw new Error("Could not search this chat. Please try again.");
      return readJsonResponse<ChatSearchPage>(response);
    },
    [basePath, sessionId],
  );

  useEffect(() => {
    request.current?.abort();
    clearSelection();
    setResults([]);
    setCursor(null);
    setError(null);
    setLoading(open && !!term);
    if (!open || !term) return;
    const controller = new AbortController();
    request.current = controller;
    const timer = setTimeout(() => {
      void fetchPage(term, null, controller.signal)
        .then((page) => {
          if (controller.signal.aborted) return;
          setResults(page.results);
          setCursor(page.nextCursor);
        })
        .catch((error) => {
          if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "Search failed");
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [clearSelection, fetchPage, open, retry, term]);

  useEffect(
    () => () => {
      request.current?.abort();
      navigation.current?.abort();
    },
    [],
  );

  const select = async (index: number) => {
    const result = results[index];
    if (!result) return;
    navigation.current?.abort();
    const controller = new AbortController();
    navigation.current = controller;
    setActive(index);
    setJumping(true);
    setJumpError(null);
    onSelection(null);
    onSearchStart?.();
    try {
      const loaded = await onNavigate(result.id, controller.signal);
      if (controller.signal.aborted) return;
      if (!loaded) throw new Error("Navigation changed. Select the result again.");
      onSelection({ ...result, navigation: ++sequence.current });
    } catch (error) {
      if (!controller.signal.aborted) setJumpError(error instanceof Error ? error.message : "Could not load this message. Try again.");
    } finally {
      if (!controller.signal.aborted) setJumping(false);
    }
  };

  const more = async () => {
    if (!cursor || loading) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError(null);
    try {
      const page = await fetchPage(term, cursor, controller.signal);
      if (controller.signal.aborted) return;
      setResults((current) => {
        const ids = new Set(current.map((result) => result.id));
        return [...current, ...page.results.filter((result) => !ids.has(result.id))];
      });
      setCursor(page.nextCursor);
    } catch (error) {
      if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "Search failed");
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  };

  if (!open) return null;

  return (
    <div className={cn("chat-column mx-auto px-4", className)} data-chat-search>
      <div className="relative">
          <section
            aria-label="Chat search"
            className="rounded-lg border bg-background p-2 shadow-lg"
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                close();
              }
            }}
          >
            <div className="flex items-center gap-1">
              <Input
                ref={input}
                aria-label="Search messages"
                placeholder="Search messages…"
                value={query}
                maxLength={CHAT_SEARCH_MAX_QUERY_LENGTH}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    const next = event.shiftKey ? active - 1 : active + 1;
                    if (next >= 0 && next < results.length) void select(next);
                    else if (!event.shiftKey && cursor && !loading) void more();
                  }
                }}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Previous search result"
                disabled={active <= 0}
                onClick={() => void select(active - 1)}
              >
                <ChevronUp className="size-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Next search result"
                disabled={!results.length || active >= results.length - 1}
                onClick={() => void select(active + 1)}
              >
                <ChevronDown className="size-4" />
              </Button>
              <Button type="button" variant="ghost" size="icon" aria-label="Close search" onClick={close}>
                <X className="size-4" />
              </Button>
            </div>
            <div className="flex items-center justify-between gap-2 px-1 py-1 text-xs text-muted-foreground">
              <p>User and assistant messages · All branches</p>
              {term && (
                <button type="button" className="shrink-0 underline" disabled={loading} onClick={() => setRetry((value) => value + 1)}>
                  Refresh search
                </button>
              )}
            </div>
            <div role="status" aria-live="polite" className="px-1 text-xs">
              {loading ? (
                <span className="flex items-center gap-1">
                  <Loader2 className="size-3 animate-spin" /> Searching…
                </span>
              ) : !term ? (
                "Search the full chat"
              ) : error ? null : results.length ? (
                `${active >= 0 ? `${active + 1} of ` : ""}${results.length}${cursor ? "+" : ""} matching ${results.length === 1 && !cursor ? "message" : "messages"}`
              ) : (
                "No matching messages"
              )}
              {jumping && <span className="block">Loading message…</span>}
            </div>
            {error && (
              <div role="alert" className="px-1 text-xs text-destructive">
                {error}{" "}
                <button type="button" className="underline" onClick={() => (cursor ? void more() : setRetry((value) => value + 1))}>
                  Retry search
                </button>
              </div>
            )}
            {jumpError && (
              <div role="alert" className="px-1 text-xs text-destructive">
                {jumpError}
              </div>
            )}
            <ol aria-label="Matching messages" className="mt-1 max-h-36 overflow-y-auto overscroll-contain">
              {results.map((result, index) => (
                <li key={result.id}>
                  <button
                    type="button"
                    aria-current={active === index ? "true" : undefined}
                    className={`w-full rounded p-2 text-left text-xs hover:bg-muted ${active === index ? "bg-muted ring-1 ring-inset ring-primary" : ""}`}
                    onClick={() => void select(index)}
                  >
                    <span className="mr-2 font-semibold">{result.role === "user" ? describeMessageOrigin(result, { workers }).label : "Assistant"}</span>
                    <SearchSnippet result={result} />
                  </button>
                </li>
              ))}
            </ol>
            {cursor && (
              <Button type="button" variant="ghost" size="sm" disabled={loading} onClick={() => void more()}>
                Load more results
              </Button>
            )}
          </section>
      </div>
    </div>
  );
}
