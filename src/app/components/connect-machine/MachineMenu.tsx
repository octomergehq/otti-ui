/**
 * Pieces of a composer menu that lists the account's machines (the worker
 * menu, the browser menu): its footer, "+ <action>" with a button to the
 * machines' Settings page, and what it shows with no machine yet. The action
 * opens the menu's connect dialog (ConnectDialog.tsx). Generic: the caller
 * names the action, the Settings page and the copy.
 */
import type { ReactNode } from "react";
import { Link } from "@richie-router/react";
import { Plus, Settings, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { APP_ROUTE_PATHS } from "@/app/route-paths";
import { AppLink } from "@/app/teams/team-ui";
import { teamWorkersPath } from "../../../../shared/teams";

/** A Settings page such a menu links to (no parameters), such as Settings → Workers. */
export type SettingsPagePath = Extract<(typeof APP_ROUTE_PATHS)[keyof typeof APP_ROUTE_PATHS], `/settings/${string}`>;

/**
 * Where such a menu's content sits: `menu`, alone in its chip's menu, where its list gives way first when the room is
 * short and its footer closes it; `section`, one of the sections of a menu it shares (the narrow composer's
 * worker-and-browser menu), which scrolls as a whole, so its list neither shrinks nor scrolls on its own, and a short
 * empty state (`MachineMenuEmpty` `compact`) and footer (`MachineMenuFooter` `inSection`) keep it compact.
 */
export type MachineMenuLayout = "menu" | "section";

const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50";

/**
 * The menu's footer: `actionLabel` ("Add worker or remote", "Connect a
 * browser") runs `onAction`; the cog links to `settingsTo`, titled
 * `settingsLabel` ("Manage workers"). `onNavigate` runs as the link is
 * followed, to close the menu. Put it last in a PopoverContent with p-1, where
 * a rule sets it off from the list above it; `inSection`, last in a section of
 * a menu that holds several (the narrow composer's worker-and-browser menu),
 * where the rule between the sections does.
 */
export function MachineMenuFooter({
  actionLabel,
  onAction,
  settingsLabel,
  settingsTo,
  onNavigate,
  inSection = false,
}: {
  actionLabel: string;
  onAction: () => void;
  settingsLabel: string;
  settingsTo: SettingsPagePath;
  onNavigate?: () => void;
  inSection?: boolean;
}) {
  return (
    <div className={inSection ? "flex items-center gap-0.5" : "-mx-1 -mb-1 mt-1 flex items-center gap-0.5 border-t p-1"}>
      <button
        type="button"
        onClick={onAction}
        className={`flex min-w-0 flex-1 items-center gap-2 whitespace-nowrap rounded-md px-2.5 py-[7px] text-left text-xs font-medium leading-4 text-foreground transition-colors hover:bg-muted ${FOCUS}`}
      >
        <Plus aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="truncate">{actionLabel}</span>
      </button>
      <Link
        to={settingsTo}
        onClick={onNavigate}
        title={settingsLabel}
        aria-label={settingsLabel}
        className={`grid size-[30px] shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground ${FOCUS}`}
      >
        <Settings aria-hidden className="size-[15px]" />
      </Link>
    </div>
  );
}

/** The menu's last row in a team's own chats: the team's page, where its admins connect and set up its workers. */
export function TeamWorkersMenuLink({ team, onNavigate, inSection = false }: { team: { slug: string; name: string }; onNavigate?: () => void; inSection?: boolean }) {
  return (
    <div className={inSection ? "flex items-center" : "-mx-1 -mb-1 mt-1 flex items-center border-t p-1"}>
      <AppLink
        href={teamWorkersPath(team.slug)}
        onClick={onNavigate}
        className={`flex min-w-0 flex-1 items-center gap-2 whitespace-nowrap rounded-md px-2.5 py-[7px] text-left text-xs font-medium leading-4 text-foreground transition-colors hover:bg-muted ${FOCUS}`}
      >
        <Settings aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="truncate">{team.name}'s workers</span>
      </AppLink>
    </div>
  );
}

/** The menu with no machine yet: an icon, `title` ("No workers yet"), what one is for, and the action that connects one.
 * `children` go above the action, such as the desktop app's Start on this computer, which then makes the action
 * `actionVariant` "outline". `compact`: a short row instead, in a section of a menu that holds several, whose footer
 * offers the action (`MachineMenuFooter` `inSection`). */
export function MachineMenuEmpty({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
  children,
  actionVariant = "default",
  compact = false,
}: {
  icon: LucideIcon;
  title: ReactNode;
  description: ReactNode;
  /** Absent where the reader connects none. */
  actionLabel?: string;
  onAction?: () => void;
  children?: ReactNode;
  actionVariant?: "default" | "outline";
  compact?: boolean;
}) {
  if (compact)
    return (
      <div className="flex items-start gap-2.5 px-2.5 pb-1.5 pt-[7px]">
        <div aria-hidden className="grid size-7 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
          <Icon className="size-3.5" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[12.5px] font-medium leading-4">{title}</p>
          <p className="mt-0.5 text-[11px] leading-[14px] text-muted-foreground">{description}</p>
          {children}
        </div>
      </div>
    );
  return (
    <div className="flex flex-col items-center gap-1.5 px-4 pb-3.5 pt-[18px] text-center">
      <div aria-hidden className="mb-1.5 grid size-11 place-items-center rounded-xl bg-muted text-muted-foreground">
        <Icon className="size-[22px]" />
      </div>
      <p className="text-[13.5px] font-semibold">{title}</p>
      <p className="max-w-[250px] text-xs leading-normal text-muted-foreground">{description}</p>
      {children}
      {actionLabel && onAction ? (
        <Button type="button" size="sm" variant={actionVariant} className="mt-2 h-[30px] w-full text-[12.5px]" onClick={onAction}>
          <Plus aria-hidden />
          {actionLabel}
        </Button>
      ) : null}
    </div>
  );
}
