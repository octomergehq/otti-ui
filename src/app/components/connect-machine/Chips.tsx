/**
 * Small rows of chips in a connect dialog (ConnectDialog.tsx): what the
 * machine needs ("Needs Bun 1.4+ · Node.js 18+ with npm · …"), and another way
 * to connect it, such as "Headless server? Use an enrollment token ↗": a link
 * (LinkChip), or a button (ButtonChip) that acts in place or shows more under
 * its row. Callers name the requirements from the constants that say them
 * elsewhere (WORKER_REQUIREMENTS in shared/client-requirements.ts), so a
 * version is written once.
 */
import type { ReactNode } from "react";
import { ArrowUpRight, ChevronDown, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

const CHIP =
  "inline-flex h-[26px] max-w-full items-center gap-[5px] rounded-full border bg-background px-[9px] text-xs font-medium text-foreground transition-colors hover:bg-muted";
const CHIP_ICON = "size-[13px] shrink-0 text-muted-foreground";

/** A lead in words, then its chips. */
export function ChipRow({ lead, className, children }: { lead: ReactNode; className?: string; children: ReactNode }) {
  return (
    <div className={cn("flex min-w-0 flex-wrap items-center gap-1.5 pt-0.5 text-xs text-muted-foreground", className)}>
      <span>{lead}</span>
      {children}
    </div>
  );
}

/** "Needs" and one chip per requirement. */
export function RequirementChips({ items, lead = "Needs" }: { items: readonly string[]; lead?: ReactNode }) {
  return (
    <ChipRow lead={lead}>
      <ul className="contents">
        {items.map((item) => (
          <li key={item} className="inline-flex h-6 items-center rounded-full border bg-muted/60 px-[9px] text-xs font-medium text-foreground">
            {item}
          </li>
        ))}
      </ul>
    </ChipRow>
  );
}

/** A link as a chip. `external` opens it in a new tab, so the dialog stays as it is, and shows ↗. */
export function LinkChip({ href, icon: Icon, external = false, children }: { href: string; icon?: LucideIcon; external?: boolean; children: ReactNode }) {
  return (
    <a href={href} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})} className={CHIP}>
      {Icon ? <Icon aria-hidden className={CHIP_ICON} /> : null}
      <span className="truncate">{children}</span>
      {external ? (
        <>
          <ArrowUpRight aria-hidden className={CHIP_ICON} />
          <span className="sr-only"> (opens in a new tab)</span>
        </>
      ) : null}
    </a>
  );
}

/**
 * A button as a chip. With `expanded`, it shows and hides what follows its
 * row (`controls` names it), with a chevron; otherwise `trailing` may say
 * where it leads, such as further down the page.
 */
export function ButtonChip({
  icon: Icon,
  trailing: Trailing,
  expanded,
  controls,
  onClick,
  children,
}: {
  icon?: LucideIcon;
  trailing?: LucideIcon;
  expanded?: boolean;
  controls?: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" onClick={onClick} aria-expanded={expanded} aria-controls={controls} className={CHIP}>
      {Icon ? <Icon aria-hidden className={CHIP_ICON} /> : null}
      <span className="truncate">{children}</span>
      {expanded !== undefined ? (
        <ChevronDown aria-hidden className={cn(CHIP_ICON, "transition-transform", expanded && "rotate-180")} />
      ) : Trailing ? (
        <Trailing aria-hidden className={CHIP_ICON} />
      ) : null}
    </button>
  );
}
