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

/** A Settings page such a menu links to (no parameters), such as Settings → Workers. */
export type SettingsPagePath = Extract<(typeof APP_ROUTE_PATHS)[keyof typeof APP_ROUTE_PATHS], `/settings/${string}`>;

const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50";

/**
 * The menu's footer: `actionLabel` ("Add worker or remote", "Connect a
 * browser") runs `onAction`; the cog links to `settingsTo`, titled
 * `settingsLabel` ("Manage workers"). `onNavigate` runs as the link is
 * followed, to close the menu. Put it last in a PopoverContent with p-1.
 */
export function MachineMenuFooter({
  actionLabel,
  onAction,
  settingsLabel,
  settingsTo,
  onNavigate,
}: {
  actionLabel: string;
  onAction: () => void;
  settingsLabel: string;
  settingsTo: SettingsPagePath;
  onNavigate?: () => void;
}) {
  return (
    <div className="-mx-1 -mb-1 mt-1 flex items-center gap-0.5 border-t p-1">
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

/** The menu with no machine yet: an icon, `title` ("No workers yet"), what one is for, and the action that connects one.
 * `children` go above the action, such as Otti Desktop's Start on this computer, which then makes the action
 * `actionVariant` "outline". */
export function MachineMenuEmpty({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
  children,
  actionVariant = "default",
}: {
  icon: LucideIcon;
  title: ReactNode;
  description: ReactNode;
  actionLabel: string;
  onAction: () => void;
  children?: ReactNode;
  actionVariant?: "default" | "outline";
}) {
  return (
    <div className="flex flex-col items-center gap-1.5 px-4 pb-3.5 pt-[18px] text-center">
      <div aria-hidden className="mb-1.5 grid size-11 place-items-center rounded-xl bg-muted text-muted-foreground">
        <Icon className="size-[22px]" />
      </div>
      <p className="text-[13.5px] font-semibold">{title}</p>
      <p className="max-w-[250px] text-xs leading-normal text-muted-foreground">{description}</p>
      {children}
      <Button type="button" size="sm" variant={actionVariant} className="mt-2 h-[30px] w-full text-[12.5px]" onClick={onAction}>
        <Plus aria-hidden />
        {actionLabel}
      </Button>
    </div>
  );
}
