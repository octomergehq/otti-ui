/**
 * A chat's family in its header: the chat that started a subagent, as a way
 * back to it, and the chat's own subagents at any depth, finished ones
 * included, each under the one that started it. On wide screens a count that
 * opens their list, the same list as Sub-agents (n) in the chat's menu
 * (`subagent-list.tsx`), which has them where the header is compact; both end
 * with Show details…, the Agents dialog with each one's worker, model and cost.
 */
import { useRef, useState } from "react";
import { Bot, CornerLeftUp } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { SessionStatusIcon } from "@/app/components/SessionExecutionIndicator";
import type { SubagentActivity } from "@/app/components/session-family";
import type { ChatHeaderSessionLink } from "@/app/components/MobileChatHeader";
import { SessionLink, SUBAGENT_MENU_WIDTH, SubagentMenuItems, SubagentsMenuFoot, type SubagentEntry } from "@/app/components/subagent-list";
import { MenuCaption } from "@/app/sidebar/menu";

/** A chat's subagents for its header: every one at any depth, depth first in launch order, each `depth` levels under
 * the ones the chat started itself (0), with their activity (`subagentActivity`), the link that lists the chat with
 * them in All sessions (`tableHref`; the owner's) and Show details… (`onShowDetails`), which opens the Agents dialog. */
export type HeaderSubagents = { sessions: SubagentEntry[]; activity: SubagentActivity; tableHref?: string; onShowDetails?: () => void };

/** "↰ Subagent of <parent>": the start of a subagent's context line, a way back to the chat that started it. Where the
 * line is short of room it gives way four times as fast as what follows it (per pixel), so the chat's own place, such
 * as its project and branch (`HeaderPlaces`), keeps what it needs longer. */
export function ParentSessionLink({ parent, onNavigate }: { parent: ChatHeaderSessionLink; onNavigate?: (sessionId: string) => void }) {
  return (
    <SessionLink
      link={parent}
      onNavigate={onNavigate}
      aria-label={`Subagent of ${parent.name}. Open parent chat`}
      title={`Subagent of ${parent.name} — Open parent chat`}
      className="min-w-12 shrink-[4] truncate rounded-sm font-medium text-foreground/80 underline-offset-2 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      <CornerLeftUp className="mr-0.5 inline size-3 align-[-0.125em]" aria-hidden="true" />
      Subagent of {parent.name}
    </SessionLink>
  );
}

/** The subagents on wide screens: their count, and the most urgent status among them, opening their list (as
 * wide as Sub-agents (n) in the chat's menu, with its caption, its status icons, Show details… and Open in All
 * sessions). */
export function SubagentsMenu({ subagents, onNavigate }: { subagents: HeaderSubagents; onNavigate?: (sessionId: string) => void }) {
  const [open, setOpen] = useState(false);
  // Show details… opens a dialog as the menu closes: the dialog takes the focus, not the menu's button.
  const detailsOpening = useRef(false);
  const { activity, onShowDetails } = subagents;
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-md px-1.5 text-xs text-muted-foreground transition-colors hover:bg-muted/80 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 data-[state=open]:bg-muted"
          aria-label={`Subagents: ${activity.summary}`}
          title={activity.indicator ? `${activity.summary} · ${activity.indicator.label}` : activity.summary}
        >
          <Bot className="size-4" aria-hidden="true" />
          <span className="tabular-nums">{activity.count}</span>
          {activity.indicator ? <SessionStatusIcon indicator={activity.indicator} className="size-3.5" /> : null}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        collisionPadding={8}
        aria-label={activity.summary}
        className={SUBAGENT_MENU_WIDTH}
        onCloseAutoFocus={(event) => {
          if (!detailsOpening.current) return;
          detailsOpening.current = false;
          event.preventDefault();
        }}
      >
        <MenuCaption>{activity.summary}</MenuCaption>
        <SubagentMenuItems
          subagents={subagents.sessions}
          onOpen={
            onNavigate
              ? (subagent) => {
                  setOpen(false);
                  onNavigate(subagent.id);
                }
              : undefined
          }
        />
        <SubagentsMenuFoot
          tableHref={subagents.tableHref}
          onTable={() => setOpen(false)}
          onShowDetails={
            onShowDetails
              ? () => {
                  detailsOpening.current = true;
                  onShowDetails();
                }
              : undefined
          }
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The phone menu's item back to the chat that started a subagent. */
export function ParentSessionMenuItem({ parent, onNavigate }: { parent: ChatHeaderSessionLink; onNavigate?: (sessionId: string) => void }) {
  return (
    <DropdownMenuItem asChild>
      <SessionLink link={parent} onNavigate={onNavigate} className="cursor-pointer">
        <CornerLeftUp />
        <span className="min-w-0 truncate">Subagent of {parent.name}</span>
      </SessionLink>
    </DropdownMenuItem>
  );
}
