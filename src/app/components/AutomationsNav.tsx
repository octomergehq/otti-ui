import { Link } from "@richie-router/react";
import { CalendarClock, ListOrdered } from "lucide-react";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { cn } from "@/lib/utils";

const PAGES = [
  { id: "schedules", to: APP_ROUTE_PATHS.schedules, label: "Scheduled jobs", icon: CalendarClock },
  { id: "queues", to: APP_ROUTE_PATHS.queues, label: "Queued jobs", icon: ListOrdered },
] as const;

/** The switch between the two pages of automated work: jobs that run at a time, and jobs that run at their turn. */
export function AutomationsNav({ current }: { current: (typeof PAGES)[number]["id"] }) {
  return (
    <nav aria-label="Automations" className="inline-flex max-w-full rounded-lg border bg-muted/40 p-0.5 text-sm">
      {PAGES.map((page) => (
        <Link
          key={page.id}
          to={page.to}
          aria-current={page.id === current ? "page" : undefined}
          className={cn(
            "inline-flex min-w-0 items-center gap-1.5 rounded-md px-3 py-1.5 font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            page.id === current && "bg-background text-foreground shadow-sm",
          )}
        >
          <page.icon className="h-4 w-4 shrink-0" aria-hidden />
          <span className="truncate">{page.label}</span>
        </Link>
      ))}
    </nav>
  );
}
