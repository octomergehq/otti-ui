/**
 * Search (`/search`): the sessions whose conversations hold a text, as a
 * web search shows pages. A box, the kinds of matches as tabs (All, Messages, Tool calls, Errors), tools to narrow it
 * (time, whose messages, whose sessions, project, sub-agents) and to order it (best match or newest), then a page of
 * sessions (`SessionResult`) with how many there are and how long the search took, and numbered pages. Without a
 * search, the box alone, with what it finds. Everything the page shows is in its address (search-state.ts); ⌘K opens
 * it from anywhere (search-shortcut.ts).
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "@richie-router/react";
import { keepPreviousData } from "@tanstack/react-query";
import { Check, ChevronDown, ChevronLeft, ChevronRight, Loader2, RotateCw, Search, X } from "lucide-react";
import { api } from "@/api/client";
import { apiErrorCode, apiErrorMessage } from "@/api/api-error";
import { Logo } from "@/bin-components/logo";
import { useDocumentTitle } from "@/app/document-title";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { isArchivedProject } from "@/app/archive/archive-model";
import { projectLabels } from "@/app/sidebar/project-names";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { CONVERSATION_SEARCH_MAX_QUERY_LENGTH, SESSION_SEARCH_MAX_PAGE } from "../../../shared/conversation-search";
import type { SessionSearchPageView } from "../../../contract";
import { SessionResult } from "./SearchResult";
import { FOCUS_SEARCH_EVENT, searchShortcut } from "./search-shortcut";
import {
  EMPTY_SEARCH,
  hasFilters,
  kindHasMessages,
  readSearchState,
  SEARCH_KIND_TABS,
  SEARCH_SORT_LABELS,
  SEARCH_TIMES,
  searchRecord,
  sessionSearchQuery,
  type SearchState,
  type SearchTime,
} from "./search-state";

/** The column results read in, as wide as a results page's. */
const COLUMN = "w-full max-w-[46rem]";
/** Where the reader left each of the latest searches (by `searchKey`), for coming back to it. */
const scrollPositions = new Map<string, number>();
const SCROLL_POSITIONS = 50;
/** The address the browser's Back or Forward last went to: a trusted `popstate` (the app's own are synthetic). Only
 * such a return puts a search back where it was left; searching the same words again starts at the top. */
let traversedTo: string | null = null;
if (typeof window !== "undefined")
  window.addEventListener("popstate", (event) => {
    if (event.isTrusted) traversedTo = window.location.href;
  });

export function SearchPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const state = useMemo(() => readSearchState(location.searchStr), [location.searchStr]);
  const q = state.q.trim();
  useDocumentTitle(q ? `${q} – Search` : "Search");
  const go = useCallback(
    (next: SearchState) => {
      const search = searchRecord(next);
      void navigate({ to: APP_ROUTE_PATHS.search, search: Object.keys(search).length ? search : undefined });
    },
    [navigate],
  );
  return q ? <SearchResults state={state} go={go} /> : <SearchHome go={go} />;
}

/** The search's box, a pill as a search engine's: Enter searches, × clears it, ⌘K (FOCUS_SEARCH_EVENT) comes back to it. */
function SearchBox({ value, onSearch, large = false, autoFocus = false }: { value: string; onSearch: (q: string) => void; large?: boolean; autoFocus?: boolean }) {
  const [draft, setDraft] = useState(value);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => setDraft(value), [value]);
  useEffect(() => {
    const focus = () => {
      input.current?.focus();
      input.current?.select();
    };
    window.addEventListener(FOCUS_SEARCH_EVENT, focus);
    return () => window.removeEventListener(FOCUS_SEARCH_EVENT, focus);
  }, []);
  useEffect(() => {
    if (autoFocus) input.current?.focus({ preventScroll: true });
  }, [autoFocus]);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const q = draft.trim();
    if (q) onSearch(q);
    else input.current?.focus();
  };
  const shortcut = searchShortcut();
  return (
    <form role="search" onSubmit={submit} className="w-full">
      <div
        className={cn(
          "group flex w-full items-center gap-2 rounded-full border border-border bg-background pr-1.5 pl-4 transition-shadow",
          "hover:shadow-[0_1px_6px_rgb(32_33_36/0.18)] focus-within:border-cyan-600/40 focus-within:shadow-[0_1px_6px_rgb(32_33_36/0.18)]",
          "dark:hover:shadow-[0_1px_6px_rgb(0_0_0/0.6)] dark:focus-within:border-cyan-400/40 dark:focus-within:shadow-[0_1px_6px_rgb(0_0_0/0.6)]",
          large ? "h-12" : "h-11",
        )}
      >
        <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <input
          ref={input}
          type="search"
          name="q"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape" && draft) {
              event.preventDefault();
              setDraft("");
            }
          }}
          maxLength={CONVERSATION_SEARCH_MAX_QUERY_LENGTH}
          placeholder="Search your sessions"
          aria-label="Search sessions"
          aria-keyshortcuts={shortcut.aria}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="search"
          className="h-full min-w-0 flex-1 bg-transparent text-[0.9375rem] text-foreground outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
        />
        {draft ? (
          <button
            type="button"
            onClick={() => {
              setDraft("");
              input.current?.focus();
            }}
            aria-label="Clear the search"
            title="Clear"
            className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        ) : (
          <kbd className="mr-2 hidden shrink-0 rounded border border-border px-1.5 py-px font-sans text-[0.6875rem] text-muted-foreground sm:inline">{shortcut.label}</kbd>
        )}
        <button
          type="submit"
          aria-label="Search"
          title="Search"
          className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-cyan-700 text-white transition-colors hover:bg-cyan-800 dark:bg-cyan-500 dark:text-cyan-950 dark:hover:bg-cyan-400"
        >
          <Search className="size-4" aria-hidden="true" />
        </button>
      </div>
    </form>
  );
}

/** What a search finds, and how to write one: the page without a search. */
function SearchHome({ go }: { go: (state: SearchState) => void }) {
  const shortcut = searchShortcut();
  const tip = (keys: ReactNode, text: ReactNode) => (
    <li className="flex items-baseline gap-2">
      <kbd className="shrink-0 rounded border border-border bg-muted/50 px-1.5 py-px font-mono text-[0.6875rem] text-foreground/80">{keys}</kbd>
      <span>{text}</span>
    </li>
  );
  return (
    <main className="h-full min-h-0 overflow-y-auto" aria-labelledby="search-heading">
      <div className="mx-auto flex w-full max-w-2xl flex-col items-center px-4 pt-[12vh] pb-16">
        <Logo className="h-14 w-auto" />
        <h1 id="search-heading" className="mt-5 text-2xl font-semibold tracking-tight">
          Search your sessions
        </h1>
        <p className="mt-2 max-w-lg text-center text-sm text-balance text-muted-foreground">
          Prompts, agents' replies, tool calls and errors, in your sessions and the ones teammates share with you.
        </p>
        <div className="mt-7 w-full">
          <SearchBox value="" large autoFocus onSearch={(q) => go({ ...EMPTY_SEARCH, q })} />
        </div>
        <ul className="mt-8 grid w-full max-w-lg gap-2.5 text-sm text-muted-foreground" aria-label="How to search">
          {tip("login loop", "Every word must match, in any order")}
          {tip('"exact phrase"', "Quotes match the words in sequence")}
          {tip("fail", <>A word's beginning matches: <i>fail</i> finds <i>failed</i></>)}
          {tip("!4", <>A sign before a word must be there too: <i>!4</i> finds <i>!4</i>, not every <i>4</i></>)}
          {tip("a1b2c3d", "IDs, paths, branch names and commit hashes work too")}
          {tip(shortcut.label, "Opens Search from anywhere in the app")}
        </ul>
        <p className="mt-6 max-w-lg text-center text-xs text-muted-foreground/80">
          Tool output (shell output, file and page reads) isn't searched, and secrets are left out of what is.
        </p>
      </div>
    </main>
  );
}

/** A tool of the results page: a chip naming its choice, filled while it narrows the search, opening its options. */
function ToolMenu<T extends string>({
  label,
  value,
  options,
  onChange,
  active,
}: {
  label: string;
  value: T;
  options: ReadonlyArray<{ value: T; label: string }>;
  onChange: (value: T) => void;
  active: boolean;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={cn(
            "inline-flex h-7 max-w-[14rem] shrink-0 cursor-pointer items-center gap-1 rounded-full border px-2.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
            active
              ? "border-cyan-600/50 bg-cyan-600/10 font-medium text-foreground dark:border-cyan-400/50 dark:bg-cyan-400/10"
              : "border-border text-muted-foreground hover:bg-muted hover:text-foreground",
          )}
        >
          <span className="truncate">{label}</span>
          <ChevronDown className="size-3 shrink-0" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 w-56 overflow-y-auto">
        {options.map((option) => (
          <DropdownMenuItem key={option.value} onSelect={() => onChange(option.value)} className="text-xs">
            <Check className={cn("size-3.5", option.value === value ? "opacity-100" : "opacity-0")} aria-hidden="true" />
            <span className="truncate">{option.label}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The results page: the box and the kinds over the page, the tools, then the sessions and their pages. */
function SearchResults({ state, go }: { state: SearchState; go: (state: SearchState) => void }) {
  const query = useMemo(() => sessionSearchQuery(state), [state]);
  const searchKey = JSON.stringify(query);
  const results = api.searchSessions.useQuery({
    queryKey: ["searchSessions", query],
    queryData: { query },
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    retry: false,
  });
  const projectsQuery = api.getProjects.useQuery({ queryKey: ["getProjects"], queryData: {} });
  const projects = useMemo(() => (projectsQuery.data?.status === 200 ? projectsQuery.data.payload : []), [projectsQuery.data]);
  const labelOf = useMemo(() => projectLabels(projects), [projects]);
  const teamsQuery = api.listTeams.useQuery({ queryKey: ["listTeams"], queryData: {} });
  const inTeam = teamsQuery.data?.status === 200 && teamsQuery.data.payload.teams.length > 0;

  // A new search, filter or page starts at the top; one the reader comes back to (Back from a session it opened) where
  // they left it, once its results are there.
  const scroller = useRef<HTMLElement>(null);
  const placed = useRef<string | null>(null);
  // Whether this search was reached by Back or Forward, decided as it arrives.
  const arrival = useRef<{ key: string; back: boolean } | null>(null);
  if (arrival.current?.key !== searchKey) arrival.current = { key: searchKey, back: traversedTo !== null && traversedTo === window.location.href };
  const shown = results.data?.status === 200 && !results.isPlaceholderData;
  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element || placed.current === searchKey) return;
    if (!shown) {
      element.scrollTo({ top: 0 });
      return;
    }
    placed.current = searchKey;
    traversedTo = null;
    element.scrollTo({ top: arrival.current?.back ? (scrollPositions.get(searchKey) ?? 0) : 0 });
  }, [searchKey, shown]);
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const remember = () => {
      if (placed.current !== searchKey) return;
      scrollPositions.delete(searchKey);
      scrollPositions.set(searchKey, element.scrollTop);
      if (scrollPositions.size > SCROLL_POSITIONS) scrollPositions.delete(scrollPositions.keys().next().value!);
    };
    element.addEventListener("scroll", remember, { passive: true });
    return () => element.removeEventListener("scroll", remember);
  }, [searchKey]);

  const narrow = (change: Partial<SearchState>) => go({ ...state, ...change, page: 1 });
  const liveProjects = useMemo(
    () =>
      projects
        .filter((project) => !isArchivedProject(project) || project.id === state.project)
        .map((project) => ({ value: project.id, label: labelOf(project.id) }))
        .sort((left, right) => left.label.localeCompare(right.label)),
    [projects, labelOf, state.project],
  );
  const projectLabel = state.project ? (liveProjects.find((project) => project.value === state.project)?.label ?? "Project") : "Any project";
  const data = results.data?.status === 200 ? results.data.payload : undefined;

  return (
    <main ref={scroller} className="h-full min-h-0 overflow-y-auto" aria-label="Search results">
      <header className="sticky top-0 z-10 border-b border-border bg-background/95 px-4 pt-4 backdrop-blur supports-[backdrop-filter]:bg-background/85 sm:px-8">
        <div className={COLUMN}>
          <h1 className="sr-only">Search</h1>
          <SearchBox value={state.q} onSearch={(q) => go({ ...state, q, page: 1 })} />
          <nav aria-label="Kinds of matches" className="mt-2 -mb-px flex gap-1 overflow-x-auto text-sm [scrollbar-width:none]">
            {SEARCH_KIND_TABS.map((tab) => {
              const active = state.kind === tab.kind;
              const search = searchRecord({ ...state, kind: tab.kind, page: 1 });
              return (
                <Link
                  key={tab.label}
                  to={APP_ROUTE_PATHS.search}
                  search={search}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "shrink-0 border-b-[3px] px-3 pt-2 pb-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                    active
                      ? "border-cyan-700 font-medium text-foreground dark:border-cyan-400"
                      : "border-transparent text-muted-foreground hover:border-border hover:text-foreground",
                  )}
                >
                  {tab.label}
                </Link>
              );
            })}
          </nav>
        </div>
      </header>

      <div className="px-4 pt-3 pb-16 sm:px-8">
        <div className={COLUMN}>
          <div className="flex flex-wrap items-center gap-1.5" role="toolbar" aria-label="Narrow and order the search">
            <ToolMenu<"any" | SearchTime>
              label={state.time ? SEARCH_TIMES[state.time].label : "Any time"}
              value={state.time ?? "any"}
              options={[{ value: "any", label: "Any time" }, ...Object.entries(SEARCH_TIMES).map(([value, time]) => ({ value: value as SearchTime, label: time.label }))]}
              onChange={(value) => narrow({ time: value === "any" ? null : value })}
              active={!!state.time}
            />
            {kindHasMessages(state.kind) ? (
              <ToolMenu<"anyone" | "me">
                label={state.fromMe ? "From me" : "From anyone"}
                value={state.fromMe ? "me" : "anyone"}
                options={[
                  { value: "anyone", label: "From anyone" },
                  { value: "me", label: "From me: only my messages" },
                ]}
                onChange={(value) => narrow({ fromMe: value === "me" })}
                active={state.fromMe}
              />
            ) : null}
            {inTeam || state.mine ? (
              <ToolMenu<"everyone" | "mine">
                label={state.mine ? "Only my sessions" : "Mine and shared"}
                value={state.mine ? "mine" : "everyone"}
                options={[
                  { value: "everyone", label: "Mine and shared with my teams" },
                  { value: "mine", label: "Only my sessions" },
                ]}
                onChange={(value) => narrow({ mine: value === "mine" })}
                active={state.mine}
              />
            ) : null}
            {liveProjects.length > 0 || state.project ? (
              <ToolMenu<string>
                label={projectLabel}
                value={state.project ?? ""}
                options={[{ value: "", label: "Any project" }, ...liveProjects]}
                onChange={(value) => narrow({ project: value || null })}
                active={!!state.project}
              />
            ) : null}
            <ToolMenu<"with" | "without">
              label={state.subagents ? "With sub-agents" : "Without sub-agents"}
              value={state.subagents ? "with" : "without"}
              options={[
                { value: "with", label: "With sub-agents" },
                { value: "without", label: "Without sub-agents" },
              ]}
              onChange={(value) => narrow({ subagents: value === "with" })}
              active={!state.subagents}
            />
            <ToolMenu<"best" | "newest">
              label={SEARCH_SORT_LABELS[state.sort]}
              value={state.sort}
              options={[
                { value: "best", label: SEARCH_SORT_LABELS.best },
                { value: "newest", label: SEARCH_SORT_LABELS.newest },
              ]}
              onChange={(value) => narrow({ sort: value })}
              active={state.sort !== "best"}
            />
            {hasFilters(state) ? (
              <button
                type="button"
                onClick={() => go({ ...EMPTY_SEARCH, q: state.q, sort: state.sort })}
                className="ml-1 cursor-pointer text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
              >
                Clear filters
              </button>
            ) : null}
          </div>

          <ResultsBody
            state={state}
            data={data}
            loading={results.isPending}
            refreshing={results.isFetching && results.isPlaceholderData}
            error={results.isError ? results.error : null}
            onRetry={() => void results.refetch()}
            go={go}
            projectLabel={(result) => (result.shared ? (result.projectSlug ?? "Project") : result.projectId ? labelOf(result.projectId) : "No project")}
            searchKey={searchKey}
          />
        </div>
      </div>
    </main>
  );
}

const plural = (count: number, one: string, many = `${one}es`) => `${count.toLocaleString()} ${count === 1 ? one : many}`;

function ResultsBody({
  state,
  data,
  loading,
  refreshing,
  error,
  onRetry,
  go,
  projectLabel,
  searchKey,
}: {
  state: SearchState;
  data: SessionSearchPageView | undefined;
  loading: boolean;
  refreshing: boolean;
  error: unknown;
  onRetry: () => void;
  go: (state: SearchState) => void;
  projectLabel: (result: SessionSearchPageView["results"][number]) => string;
  searchKey: string;
}) {
  if (error) {
    const timeout = apiErrorCode(error) === "search_timeout";
    return (
      <div role="alert" className="mt-8 max-w-xl space-y-3 text-sm">
        <p className="font-medium">{timeout ? "This search took too long." : "The search didn't work."}</p>
        <p className="text-muted-foreground">
          {timeout ? "Add words, or narrow it by kind, time or project." : apiErrorMessage(error, "Something went wrong. Try again.")}
        </p>
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border px-3 py-1 text-xs font-medium hover:bg-muted"
        >
          <RotateCw className="size-3.5" aria-hidden="true" />
          Try again
        </button>
      </div>
    );
  }
  if (loading || !data) {
    return (
      <div role="status" aria-label="Searching" className="mt-6 space-y-8">
        {[0, 1, 2].map((index) => (
          <div key={index} className="space-y-2">
            <Skeleton className="h-3 w-48" />
            <Skeleton className="h-5 w-80 max-w-full" />
            <Skeleton className="h-3.5 w-full" />
            <Skeleton className="h-3.5 w-2/3" />
          </div>
        ))}
      </div>
    );
  }
  const pages = Math.min(Math.ceil(data.total / data.pageSize), SESSION_SEARCH_MAX_PAGE);
  const q = state.q.trim();
  return (
    <div className={cn("transition-opacity", refreshing && "opacity-60")}>
      <p className="mt-3 flex items-center gap-2 text-[0.8125rem] text-muted-foreground" aria-live="polite">
        <span>
          {data.page > 1 ? `Page ${data.page} of ` : ""}
          {plural(data.total, "session", "sessions")}, {plural(data.totalMatches, "match")}{" "}
          <span className="text-muted-foreground/70">({(data.tookMs / 1000).toFixed(2)} seconds)</span>
        </span>
        {refreshing ? <Loader2 className="size-3.5 animate-spin" aria-label="Updating" /> : null}
      </p>
      {data.pendingSessions > 0 ? (
        <p className="mt-1 text-xs text-muted-foreground/80">
          {data.pendingSessions === 1
            ? "1 of your conversations is still being indexed: its newest messages may be missing."
            : `${data.pendingSessions.toLocaleString()} of your conversations are still being indexed: their newest messages may be missing.`}
        </p>
      ) : null}

      {data.results.length ? (
        <ol className="mt-6 space-y-8" aria-label={`Sessions matching ${q}`}>
          {data.results.map((result, index) => (
            <SessionResult
              key={`${searchKey}:${result.id}`}
              result={result}
              state={state}
              projectLabel={projectLabel(result)}
              position={(data.page - 1) * data.pageSize + index + 1}
            />
          ))}
        </ol>
      ) : data.total > 0 ? (
        <div className="mt-8 space-y-2 text-sm">
          <p>There are no more results on page {data.page}.</p>
          <button type="button" onClick={() => go({ ...state, page: 1 })} className="cursor-pointer font-medium text-cyan-700 hover:underline dark:text-cyan-400">
            Back to the first page
          </button>
        </div>
      ) : (
        <NoResults state={state} go={go} />
      )}

      {pages > 1 ? <Pager state={state} pages={pages} /> : null}
    </div>
  );
}

/** What to try when nothing matches, as a search engine suggests it. */
function NoResults({ state, go }: { state: SearchState; go: (state: SearchState) => void }) {
  return (
    <div className="mt-8 max-w-xl space-y-4 text-sm">
      <p>
        Your search — <b className="font-semibold [overflow-wrap:anywhere]">{state.q.trim()}</b> — did not match any sessions
        {hasFilters(state) ? " with these filters" : ""}.
      </p>
      <div className="space-y-1.5 text-muted-foreground">
        <p>Suggestions:</p>
        <ul className="list-disc space-y-1 pl-5">
          {hasFilters(state) ? (
            <li>
              <button type="button" onClick={() => go({ ...EMPTY_SEARCH, q: state.q, sort: state.sort })} className="cursor-pointer font-medium text-cyan-700 hover:underline dark:text-cyan-400">
                Search without filters
              </button>
            </li>
          ) : null}
          <li>Make sure the words are spelled as the sessions spell them.</li>
          <li>Try other words, or fewer: every word must match.</li>
          <li>Tool output isn't searched: search for the command or the file instead.</li>
        </ul>
      </div>
    </div>
  );
}

/** Numbered pages, ten at a time around the one shown, with Previous and Next. */
function Pager({ state, pages }: { state: SearchState; pages: number }) {
  const first = Math.max(1, Math.min(state.page - 4, pages - 9));
  const last = Math.min(pages, first + 9);
  const numbers = Array.from({ length: last - first + 1 }, (_, index) => first + index);
  const pageLink = (page: number, children: ReactNode, label: string, className?: string) => (
    <Link
      key={label}
      to={APP_ROUTE_PATHS.search}
      search={searchRecord({ ...state, page })}
      aria-label={label}
      aria-current={page === state.page ? "page" : undefined}
      className={cn(
        "inline-flex h-9 min-w-9 items-center justify-center gap-1 rounded-full px-2.5 text-sm tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
        page === state.page ? "bg-cyan-700 font-medium text-white dark:bg-cyan-500 dark:text-cyan-950" : "text-cyan-800 hover:bg-muted dark:text-cyan-300",
        className,
      )}
    >
      {children}
    </Link>
  );
  return (
    <nav aria-label="Pages of results" className="mt-12 flex flex-wrap items-center justify-center gap-1">
      {state.page > 1 ? pageLink(state.page - 1, <><ChevronLeft className="size-4" aria-hidden="true" /> Previous</>, "Previous page", "pr-3.5") : null}
      {numbers.map((page) => pageLink(page, page, `Page ${page}`))}
      {state.page < pages ? pageLink(state.page + 1, <>Next <ChevronRight className="size-4" aria-hidden="true" /></>, "Next page", "pl-3.5") : null}
    </nav>
  );
}
