import { useEffect, useRef, useState, type ComponentProps, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { useRouter } from "@richie-router/react";
import { Info } from "lucide-react";
import { api } from "@/api/client";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { WorkItem } from "../../../shared/work-items";
import { sessionExecutionOf, sessionStatusIndicator, sessionStatusWords, type SessionExecutionWire, type SessionIndicatorKind, type SessionStatusIndicator } from "../../../shared/session-execution";
import type { TeamSessionStatus } from "../../../shared/team-integrations";

/** Teams: pieces the team pages, the shared chat and the sidebar share. The team page's rows
 * are the list's (src/app/team-list/). */
export const TEAMS_QUERY_KEY = ["listTeams"] as const;
export type TeamPerson = { id: string; name: string; handle: string; avatarUrl: string | null };

/** How you read a teammate's session, by your teams you read it through: "read through Acme" (the team reads it),
 * "shared with you in Acme" (its owner shares it there with you, not with the team), or both. */
export function readingWords(teams: ReadonlyArray<{ name: string; wholeTeam: boolean }>): string {
  const names = (wholeTeam: boolean) => teams.filter((team) => team.wholeTeam === wholeTeam).map((team) => team.name).join(", ");
  const yours = names(false), through = names(true);
  return [yours ? `shared with you in ${yours}` : "", through ? `read through ${through}` : ""].filter(Boolean).join(", and ");
}
/** A session shared with a team, as the team's pages read it (`teamSessionWire`): never its owner's worker, queue or
 * settings. */
export type TeamSession = {
  id: string;
  name: string | null;
  fixedMode?: "agent" | "workspace_remediation" | "large_diff_remediation" | null;
  /** Null, with `branchName`, for an account workspace conversation (`workspace`), which has no project or branch. */
  projectSlug: string | null;
  branchName: string | null;
  workspace: boolean;
  repositoryKey: string;
  owner: TeamPerson;
  parentSessionId: string | null;
  execution: SessionExecutionWire;
  /** Its status as integrations see it: it tells a session that never ran from an idle one. */
  status: TeamSessionStatus;
  agentRunning: boolean;
  agentWaiting: boolean;
  workItems: WorkItem[];
  /** Frozen: its owner archived it, or its branch in their project. Their own
   * archive, never the team's: teammates keep listing it, read-only, until a team or they archive it. */
  archived?: boolean;
  createdAt: string;
  updatedAt: string;
  path: string;
  /** A chat on the team's own workers: every member works in it, at `path`, and it works for whoever wrote last. */
  teamChat: { projectId: string; worksFor: TeamPerson | null; startedBy: string | null } | null;
};

/** The signed-in user's ID, to word a session's status for its reader. */
export function useViewerId(): string | null {
  // Only its answer: a list renders this in every teammate's row, which a refetch of the user would render again.
  const query = api.getCurrentUser.useQuery({ queryKey: ["getCurrentUser"], queryData: {}, notifyOnChangeProps: ["data"] });
  return query.data?.status === 200 ? String(query.data.payload.id) : null;
}

/** The person a session is named with: its owner or, for one of a team's own chats, the member it works for (the team,
 * once that member's account is gone). */
export const personOfSession = (session: { owner: TeamPerson; teamChat?: { worksFor: TeamPerson | null } | null }): TeamPerson => session.teamChat?.worksFor ?? session.owner;

/** A shared session's status as its reader reads it: its indicator
 * (with the done check) and its status in words, both naming its person (`personOfSession`) unless
 * that is the reader (`viewerId`). The team status tells a session that
 * never ran ("not started") from one that stopped or failed. A frozen
 * conversation (its owner archived it or its branch) reads "archived" whatever it did, and its rows show the
 * archive's icon in its status's place. */
export type TeamStatusPresentation = { indicator: SessionStatusIndicator; words: string; ownerName: string | undefined };
export function teamStatusPresentation(session: Pick<TeamSession, "execution" | "agentRunning" | "agentWaiting" | "status" | "owner" | "archived"> & Partial<Pick<TeamSession, "teamChat">>, viewerId: string | null): TeamStatusPresentation {
  const person = personOfSession(session);
  const ownerName = viewerId !== null && person.id === viewerId ? undefined : person.name;
  const options = { ownerName, member: !!session.teamChat, finished: true };
  const execution = sessionExecutionOf(session);
  const shown = sessionStatusIndicator(execution, options);
  const indicator = shown.kind === "idle" && session.status === "completed" ? sessionStatusIndicator({ status: "completed" }, options) : shown;
  return { indicator, words: teamStatusWords(indicator.kind, session.status, ownerName, !!session.archived, execution.status === "stopped"), ownerName };
}

function teamStatusWords(kind: SessionIndicatorKind, status: TeamSessionStatus, ownerName: string | undefined, archived: boolean, stopped: boolean): string {
  // Frozen (its owner archived it, or its branch): "archived" whatever it did, as its row's icon says.
  if (archived) return "archived";
  if (status === "failed") return "failed";
  if (kind !== "idle") return sessionStatusWords(kind, { ownerName, stopped });
  return status === "stopped" ? "stopped" : status === "provisioning" ? "starting" : sessionStatusWords(kind, { neverRan: status === "idle" });
}

/** A plain link the app opens in place: team paths keep their slashes readable
 * (`/t/acme/github.com/acme/api/tree/main`), which typed routes would encode. */
export function AppLink({ href, onClick, children, ...props }: ComponentProps<"a"> & { href: string; children: ReactNode }) {
  const router = useRouter();
  return (
    <a
      {...props}
      href={href}
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        router.history.push(href);
        window.dispatchEvent(new PopStateEvent("popstate"));
      }}
    >
      {children}
    </a>
  );
}

export function PersonAvatar({ person, className }: { person: Pick<TeamPerson, "name" | "avatarUrl">; className?: string }) {
  return person.avatarUrl ? (
    <img src={person.avatarUrl} alt="" className={cn("size-5 shrink-0 rounded-full", className)} />
  ) : (
    <span aria-hidden="true" className={cn("flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] text-muted-foreground", className)}>
      {person.name.slice(0, 1).toUpperCase()}
    </span>
  );
}

/** How long a mouse rests on an info button before the explanation shows, and how long it may be on its way into it. */
const HOVER_SHOWS_MS = 150;
const HOVER_HIDES_MS = 250;

/** An info button's explanation: shown while a mouse rests on the button or on the words, or kept open by a click, a tap
 * or Enter until the next one, Escape or a click elsewhere. A mouse alone never takes the focus from where it is. */
function useExplanation() {
  const [open, setOpen] = useState(false);
  const shown = useRef({ open: false, kept: false });
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const change = (next: boolean) => {
    shown.current.open = next;
    setOpen(next);
  };
  const hover = (next: boolean) => (event: PointerEvent) => {
    if (event.pointerType !== "mouse") return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(
      () => {
        if (shown.current.open && shown.current.kept) return;
        if (next) shown.current.kept = false;
        change(next);
      },
      next ? HOVER_SHOWS_MS : HOVER_HIDES_MS,
    );
  };
  const focus = (event: Event) => {
    if (!shown.current.kept) event.preventDefault();
  };
  return {
    popover: {
      open,
      onOpenChange: (next: boolean) => {
        if (next) shown.current.kept = true;
        change(next);
      },
    },
    hover: { onPointerEnter: hover(true), onPointerLeave: hover(false) },
    /** The click on a button whose explanation the mouse opened keeps it. */
    keep: (event: MouseEvent) => {
      if (!shown.current.open || shown.current.kept) return;
      event.preventDefault();
      shown.current.kept = true;
    },
    autoFocus: { onOpenAutoFocus: focus, onCloseAutoFocus: focus },
  };
}

/**
 * A small info button beside a heading whose explanation would crowd the page, such as the Share dialog's: a mouse that
 * rests on it, a click, a tap or Enter shows it in a popover. `label` names the button.
 */
export function InfoPopover({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  const { popover, hover, keep, autoFocus } = useExplanation();
  return (
    <Popover {...popover}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={label}
          onClick={keep}
          {...hover}
          className={cn(
            "inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors",
            "hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-muted data-[state=open]:text-foreground",
            className,
          )}
        >
          <Info aria-hidden className="size-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" collisionPadding={16} className="w-80 max-w-[calc(100vw-2rem)] p-3 text-xs leading-relaxed text-muted-foreground" {...hover} {...autoFocus}>
        {children}
      </PopoverContent>
    </Popover>
  );
}

export function relativeTime(value: string): string {
  const seconds = Math.round((Date.now() - new Date(value).getTime()) / 1000);
  if (!Number.isFinite(seconds)) return "";
  if (seconds < 60) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} d ago`;
  return new Date(value).toLocaleDateString();
}

/** How long ago, as a list's time column says it: "now", "2 min", "1 h", "3 d", then the date (the team page's rows). */
export function shortRelativeTime(value: string, now = Date.now()): string {
  const seconds = Math.round((now - new Date(value).getTime()) / 1000);
  if (!Number.isFinite(seconds)) return "";
  if (seconds < 60) return "now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} d`;
  return new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
