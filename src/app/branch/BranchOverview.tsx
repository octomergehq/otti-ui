/**
 * A branch's overview: its sessions, yours and teammates', in the list's
 * rows; its review; its git state against the primary branch and the remote;
 * who reads it; and what the person may do.
 * The owner's branch page (`/b/<project>/<branch>`, where the header's Chats
 * (n) leads) and the team's permanent branch page
 * (`/t/<team>/<repository>/tree/<branch>`, for a reader) are this component
 * with what each knows: a section without anything to say is left out.
 *
 * Where the page is wide enough, the sessions take the main column and the facts a narrow one beside them; narrower,
 * on a phone or beside a wide sidebar, they stack, sessions first. The page decides by its own width (a container
 * query, `@container/overview`), not the screen's: two columns from 48rem of page, where the sessions keep at least
 * 400 px beside the facts' 17rem. Sections are set apart by their headings and space, not boxes: proximity before
 * boxes.
 */
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type OverviewSection = { id: string; title: string; count?: number; action?: ReactNode; content: ReactNode };

function SectionHeading({ id, title, count, action }: Omit<OverviewSection, "content">) {
  return (
    <div className="mb-2 flex min-h-8 items-center gap-2">
      <h2 id={id} className="flex items-baseline gap-2 text-sm font-semibold">
        {title}
        {count !== undefined ? <span className="text-xs font-normal tabular-nums text-muted-foreground">{count}</span> : null}
      </h2>
      {action ? <div className="ml-auto flex items-center gap-1">{action}</div> : null}
    </div>
  );
}

export function BranchOverview({
  label,
  heading,
  notice,
  sessions,
  facts,
  className,
}: {
  /** The page's accessible name. */
  label: string;
  /** A heading of its own, where no branch header names the branch (the team's page). */
  heading?: ReactNode;
  /** What the reader must know first: the team archive, an archived branch. */
  notice?: ReactNode;
  sessions: OverviewSection;
  /** The review, git, who reads it and the actions, in this order, each when it has something to say. */
  facts: ReadonlyArray<OverviewSection | null | false | undefined>;
  className?: string;
}) {
  const shown = facts.filter((section): section is OverviewSection => !!section);
  return (
    <main aria-label={label} className={cn("@container/overview h-full min-h-0 overflow-y-auto", className)}>
      <div className="mx-auto w-full max-w-5xl space-y-6 p-4 @min-[40rem]/overview:p-6 @min-[64rem]/overview:p-8">
        {heading}
        {notice}
        <div className="grid gap-8 @min-[48rem]/overview:grid-cols-[minmax(0,1fr)_17rem] @min-[48rem]/overview:gap-10">
          <section aria-labelledby={sessions.id} className="min-w-0">
            <SectionHeading id={sessions.id} title={sessions.title} count={sessions.count} action={sessions.action} />
            {sessions.content}
          </section>
          {shown.length ? (
            <div className="min-w-0 space-y-6 @min-[48rem]/overview:border-l @min-[48rem]/overview:pl-8">
              {shown.map((section) => (
                <section key={section.id} aria-labelledby={section.id} className="min-w-0">
                  <SectionHeading id={section.id} title={section.title} count={section.count} action={section.action} />
                  <div className="text-sm">{section.content}</div>
                </section>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </main>
  );
}

/** A fact of the overview's narrow column: an icon, and what it says. */
export function OverviewFact({ icon, children, tone = "default" }: { icon: ReactNode; children: ReactNode; tone?: "default" | "warn" | "bad" | "muted" }) {
  return (
    <li
      className={cn(
        "flex items-start gap-2 [&>svg]:mt-0.5 [&>svg]:size-3.5 [&>svg]:shrink-0",
        tone === "warn" && "text-amber-700 dark:text-amber-400",
        tone === "bad" && "text-destructive",
        tone === "muted" && "text-muted-foreground",
      )}
    >
      {icon}
      <span className="min-w-0 break-words">{children}</span>
    </li>
  );
}
