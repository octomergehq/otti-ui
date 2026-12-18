/**
 * A chat's sub-agents as its menus list them: every one at any depth, finished ones included, each under
 * the one that started it (`subagentTree`), with its status (a finished one's done check, as the lists that mark
 * finished work show it), its name and where it works when that is another checkout than the chat's. The
 * chat header's sub-agents menu and Sub-agents (n) in the chat's menu list them alike, in a dropdown wide enough to
 * read their names (`SUBAGENT_MENU_WIDTH`). Both end with Show details…, the Agents dialog (the chat sidebar's Agents
 * tab, `AgentsDialog`: each one's worker, model, cost and what it does), and Open in All sessions: the session with its
 * sub-agents in the session table, to search, filter, sort and select them (`sessionFamilyHref`). On a phone, where a
 * menu has no room for them, Sub-agents (n) opens the Agents dialog itself.
 */
import type { ComponentProps, ReactNode } from "react";
import { Bot, Info, ListTree } from "lucide-react";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { BranchName } from "@/app/sidebar/BranchName";
import { MenuCaption, MenuItem, MenuSub, useMenuSurface } from "@/app/sidebar/menu";
import { AppLink } from "@/app/teams/team-ui";
import { cn } from "@/lib/utils";
import { SessionExecutionIcon, type SessionExecutionRow } from "./SessionExecutionIndicator";
import { subagentLocationLabel, type SubagentLocation } from "./session-family";
import { useSidebarLayout } from "./use-sidebar-layout";

/** A sub-agent as the menus list it: a link to its chat, `depth` levels under the sessions the chat started itself
 * (0), and where it works beyond the chat's checkout (`subagentLocation`). */
export type SubagentEntry = SessionExecutionRow & { id: string; name: string; href: string; depth: number; location?: SubagentLocation };

/** A dropdown that lists sub-agents: wide enough for their names beside their places, within the room the window
 * leaves it. */
export const SUBAGENT_MENU_WIDTH = "w-[32rem] max-w-[var(--radix-dropdown-menu-content-available-width)]";

/** A nested sub-agent's indent in a dropdown: one step a level, up to three. Literal classes, for Tailwind to find. */
const MENU_INDENT = ["", "pl-6", "pl-10", "pl-14"] as const;

function indent(depth: number): string {
  return MENU_INDENT[Math.min(depth, MENU_INDENT.length - 1)] ?? "";
}

/**
 * A plain link that the app may take over for in-app navigation; modified
 * clicks keep browser behavior. Composes an incoming click handler and ref, so
 * it can be a menu item's `asChild`.
 */
export function SessionLink({
  link,
  onNavigate,
  onClick,
  children,
  ...anchorProps
}: { link: { id: string; href: string }; onNavigate?: (sessionId: string) => void; children: ReactNode } & Omit<ComponentProps<"a">, "href" | "children">) {
  return (
    <a
      {...anchorProps}
      href={link.href}
      onClick={(event) => {
        onClick?.(event);
        if (!onNavigate || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        onNavigate(link.id);
      }}
    >
      {children}
    </a>
  );
}

/** A sub-agent's status: what it does, the done check once it finished, its bot until it ran. Grey, as a menu's
 * icons are: the shapes tell them apart. */
function SubagentStatus({ subagent, className }: { subagent: SessionExecutionRow; className: string }) {
  return (
    <SessionExecutionIcon
      session={subagent}
      options={{ done: true }}
      className={cn(className, "text-muted-foreground")}
      fallback={<Bot className={cn("shrink-0 text-muted-foreground", className)} aria-hidden="true" />}
    />
  );
}

/**
 * Where a sub-agent works beyond the chat's checkout, in a menu's column: its branch, whose namespace gives way first
 * where there is no room for all of it (`BranchName`), after its project where that is another; the branch follows a
 * project only where all of it fits. The whole place is its title and what assistive technology reads.
 */
function SubagentPlace({ location, className }: { location: SubagentLocation; className?: string }) {
  const label = subagentLocationLabel(location);
  const branch = <BranchName name={location.branch} title={label} namespaceClassName="" className="min-w-0" />;
  return (
    <>
      <span className="sr-only">, in {label}</span>
      <span
        aria-hidden="true"
        title={label}
        // One line: a branch without room after its project wraps to a second one, out of sight.
        className={cn("flex h-4 min-w-0 flex-wrap items-baseline justify-end gap-x-1 overflow-hidden font-mono leading-4 text-muted-foreground", className)}
      >
        {location.project ? (
          <>
            <span className="max-w-full shrink-0 truncate">{location.project}</span>
            <span className="flex shrink-0 items-baseline gap-x-1">
              <span className="shrink-0">·</span>
              {branch}
            </span>
          </>
        ) : (
          branch
        )}
      </span>
    </>
  );
}

/**
 * The sub-agents as a dropdown's items, each a link to its chat. A plain click or Enter opens it in the app
 * (`onOpen`, which also closes the menu: the link takes the click, so the menu doesn't close by itself); a modified
 * click opens it as the browser does. Without `onOpen` the link loads the page.
 */
export function SubagentMenuItems<T extends SubagentEntry>({ subagents, onOpen }: { subagents: readonly T[]; onOpen?: (subagent: T) => void }) {
  return subagents.map((subagent) => (
    <DropdownMenuItem key={subagent.id} asChild className={cn("cursor-pointer", indent(subagent.depth))}>
      <SessionLink link={subagent} onNavigate={onOpen ? () => onOpen(subagent) : undefined}>
        <SubagentStatus subagent={subagent} className="size-3.5" />
        <span className="min-w-0 flex-1 truncate" title={subagent.name}>
          {subagent.name}
        </span>
        {subagent.location ? <SubagentPlace location={subagent.location} className="max-w-[35%] shrink-0 text-[11px]" /> : null}
      </SessionLink>
    </DropdownMenuItem>
  ));
}

/** Open in All sessions's words, and what it does in its title. */
const TABLE_LINK_LABEL = "Open in All sessions";
const TABLE_LINK_TITLE = "This session and its sub-agents in the session table: search, filter, sort and select them";

/**
 * A sub-agents dropdown's foot, in view while the list scrolls: Show details… (`onShowDetails`: the Agents dialog, with
 * each one's worker, model and cost) and Open in All sessions (`tableHref`, table-link.ts). A plain click on the table
 * opens it in the app and `onTable` closes the menu (the link takes the click); a modified one opens it as the browser
 * does.
 */
export function SubagentsMenuFoot({ tableHref, onTable, onShowDetails }: { tableHref?: string; onTable?: () => void; onShowDetails?: () => void }) {
  if (!tableHref && !onShowDetails) return null;
  return (
    <div className="sticky bottom-0 z-10 -mx-1 mt-1 -mb-1 border-t border-border bg-popover p-1">
      {onShowDetails ? (
        <DropdownMenuItem className="cursor-pointer px-2 py-1.5" onSelect={onShowDetails}>
          <Info className="size-3.5" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate">Show details…</span>
        </DropdownMenuItem>
      ) : null}
      {tableHref ? (
        <DropdownMenuItem asChild className="cursor-pointer px-2 py-1.5">
          <AppLink href={tableHref} title={TABLE_LINK_TITLE} onClick={() => onTable?.()}>
            <ListTree className="size-3.5" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate">{TABLE_LINK_LABEL}</span>
          </AppLink>
        </DropdownMenuItem>
      ) : null}
    </div>
  );
}

/**
 * Sub-agents (n) in a chat's menu: on desktop a submenu as wide as the header's list, captioned with their summary
 * and ending with Show details… and Open in All sessions (`tableHref`, `onTable` as it opens); on a phone (a row's
 * sheet, the header's menu) an item, with their summary under it, that opens the Agents dialog (`onShowDetails`; the
 * menu renders `AgentsDialog` outside itself, as it closes).
 */
export function SubagentsMenuSub<T extends SubagentEntry>({
  subagents,
  summary,
  tableHref,
  onOpen,
  onTable,
  onShowDetails,
}: {
  subagents: readonly T[];
  summary: string;
  tableHref?: string;
  onOpen: (subagent: T) => void;
  onTable?: () => void;
  onShowDetails: () => void;
}) {
  const surface = useMenuSurface();
  const phone = useSidebarLayout() === "phone";
  const label = `Sub-agents (${subagents.length})`;
  if (surface === "sheet" || phone)
    return (
      <MenuItem icon={<Bot />} hint={summary} onSelect={onShowDetails}>
        {label}
      </MenuItem>
    );
  return (
    <MenuSub icon={<Bot />} label={label} contentClassName={cn(SUBAGENT_MENU_WIDTH, "max-h-[min(36rem,var(--radix-dropdown-menu-content-available-height))]")}>
      <MenuCaption>{summary}</MenuCaption>
      <SubagentMenuItems subagents={subagents} onOpen={onOpen} />
      <SubagentsMenuFoot tableHref={tableHref} onTable={onTable} onShowDetails={onShowDetails} />
    </MenuSub>
  );
}
