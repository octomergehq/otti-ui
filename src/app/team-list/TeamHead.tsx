/**
 * The team page's head, made of the sidebar head's parts (ListHead.tsx): Asking and
 * Running with their counts, a member in Whose's place, More (Waiting, Stopped, Done and a name; not Draft or tags,
 * which are their owners'), and the grouping: by repository, member, branch or status. There is no Unseen: what is
 * unseen is each member's own. Asking is the filter a lead acts on: sessions that wait for their owner.
 *
 * One row, as the sidebar's head: where it is too narrow for the grouping's words beside the other parts (a
 * phone), the grouping shows as its icon.
 */
import { useCallback, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Check, ChevronDown, Users } from "lucide-react";
import { GroupingMenu, HeadChip, MoreFilters, QuickChips, type MoreFiltersValue } from "@/app/sidebar/ListHead";
import type { ListOrder } from "@/app/sidebar/head-state";
import { MenuCaption, MenuItem, MenuSeparator, RowMenu } from "@/app/sidebar/menu";
import { OwnerInitial } from "@/app/sidebar/row-parts";
import { TONE } from "@/app/sidebar/tones";
import { TEAM_MORE_STATUSES, type TeamHeadState, type TeamQuick } from "./team-head-state";
import type { TeamGrouping } from "./team-list-data";
import type { TeamMember } from "./team-list-model";

const TEAM_GROUPINGS: ReadonlyArray<{ id: TeamGrouping; label: string; caption: string }> = [
  { id: "repository", label: "Repository", caption: "By repository" },
  { id: "member", label: "Member", caption: "By member" },
  { id: "branch", label: "Branch", caption: "By branch" },
  { id: "status", label: "Status", caption: "By status" },
];

/** How to write a filter on a team page: by name and what the agents do, never a tag, unseen or a draft. */
const TEAM_FILTER_EXAMPLES: ReadonlyArray<readonly [string, string]> = [
  ["retry queue", "the name contains both words"],
  ['"fix the bug"', "the name contains the phrase"],
  ["asking", "an agent waits for its owner's answer"],
  ["running", "an agent is working, starting or stopping"],
  ["waiting", "an agent waits for a timer, its sub-agents or the model provider"],
  ["stopped", "an agent stopped before finishing"],
  ["done", "the main agent finished its task"],
  ["asking or stopped", "either"],
  ["webhook and not done", "the name contains webhook, and it isn't done"],
];

/**
 * A member in Whose's place: Everyone, or one member's sessions. The reader is first, then the others by name, each
 * with how many live sessions of theirs the team reads.
 */
export function MemberMenu({ value, onChange, members, viewerId }: { value: string; onChange: (member: string) => void; members: readonly TeamMember[]; viewerId: string | null }) {
  const [open, setOpen] = useState(false);
  const chosen = value === "all" ? undefined : members.find((member) => member.id === value);
  const chosenName = chosen ? (chosen.id === viewerId ? "You" : chosen.name) : "Everyone";
  const ordered = [...members].sort((left, right) => (left.id === viewerId ? -1 : right.id === viewerId ? 1 : left.name.localeCompare(right.name)));
  const radio = (id: string, label: string, lead?: ReactNode, count?: number) => (
    <MenuItem key={id} icon={value === id ? <Check /> : <span className="size-4 shrink-0" />} onSelect={() => onChange(id)}>
      <span className="flex items-center gap-2">
        {lead}
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {count !== undefined ? <span className={`tabular-nums text-xs ${TONE.t3}`}>{count}</span> : null}
      </span>
    </MenuItem>
  );
  return (
    <RowMenu
      open={open}
      onOpenChange={setOpen}
      align="start"
      label="Whose sessions"
      contentClassName="w-64"
      focusBack="keyboard"
      trigger={
        <HeadChip
          asTrigger
          data-part="whose"
          icon={
            <>
              {chosen ? <OwnerInitial name={chosen.name} /> : <Users className="text-muted-foreground" />}
              <span className="max-w-40 truncate">{chosenName}</span>
              <ChevronDown aria-hidden="true" />
            </>
          }
          pressed={value !== "all"}
          label={`Whose sessions: ${chosenName}`}
          className="pr-1.5"
        />
      }
    >
      <MenuCaption>Whose sessions</MenuCaption>
      {radio("all", "Everyone")}
      {ordered.length ? <MenuSeparator /> : null}
      {ordered.map((member) => radio(member.id, member.id === viewerId ? `${member.name} (you)` : member.name, <OwnerInitial name={member.name} />, member.sessions))}
    </RowMenu>
  );
}

/**
 * Whether the grouping shows as its icon: the room the head's other parts leave is less than its words need. The
 * sidebar's `HeadRow` measures the same, inside the sidebar's own frame; GroupingMenu reads it from the toolbar's
 * `data-compact`.
 */
function useCompactGrouping(toolbar: RefObject<HTMLDivElement | null>): boolean {
  const [compact, setCompact] = useState(false);
  useLayoutEffect(() => {
    const row = toolbar.current;
    if (!row) return;
    const measure = () => {
      const grouping = row.querySelector<HTMLElement>("[data-part=group]");
      const words = row.querySelector<HTMLElement>("[data-grouping-words]");
      if (!grouping || !words) return setCompact(false);
      const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
      const taken = [...row.children].filter((child) => child !== grouping).reduce((sum, child) => sum + child.getBoundingClientRect().width + gap, 0);
      // The words, the chevron and the button's padding.
      setCompact(row.clientWidth - taken < words.getBoundingClientRect().width + 18);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    for (const child of row.children) observer.observe(child);
    return () => observer.disconnect();
  });
  return compact;
}

export function TeamHead({
  head,
  onChange,
  counts,
  members,
  viewerId,
  moreCount,
  error,
}: {
  head: TeamHeadState;
  onChange: (change: Partial<TeamHeadState> | ((state: TeamHeadState) => Partial<TeamHeadState>)) => void;
  counts: { asking: number; running: number };
  members: readonly TeamMember[];
  viewerId: string | null;
  moreCount: number;
  error: string | null;
}) {
  // Stable, so More's written filter applies after its pause however often the list refreshes.
  const onMore = useCallback(
    (change: Partial<MoreFiltersValue>) =>
      onChange({
        ...(change.statuses ? { statuses: TEAM_MORE_STATUSES.filter((status) => change.statuses!.includes(status)) } : {}),
        ...(change.text !== undefined ? { text: change.text } : {}),
      }),
    [onChange],
  );
  const toolbar = useRef<HTMLDivElement>(null);
  const compact = useCompactGrouping(toolbar);
  return (
    <div ref={toolbar} data-compact={compact} className="group/toolbar flex min-w-0 items-center gap-1.5" role="toolbar" aria-label="Filter and group the team's sessions">
      <QuickChips
        unseen={false}
        pressed={new Set(head.quick)}
        onToggle={(quick) => {
          if (quick === "unseen") return;
          onChange((state) => ({ quick: state.quick.includes(quick) ? state.quick.filter((other) => other !== quick) : [...state.quick, quick as TeamQuick] }));
        }}
        counts={counts}
      />
      <MemberMenu value={head.member} onChange={(member) => onChange({ member })} members={members} viewerId={viewerId} />
      <MoreFilters
        value={{ statuses: head.statuses, tags: [], text: head.text }}
        onChange={onMore}
        count={moreCount}
        error={error}
        statuses={TEAM_MORE_STATUSES}
        tags={false}
        examples={TEAM_FILTER_EXAMPLES}
        writeExample="webhook and not stopped"
      />
      <GroupingMenu grouping={head.grouping} onGrouping={(grouping) => onChange({ grouping })} order={head.order} onOrder={(order: ListOrder) => onChange({ order })} groupings={TEAM_GROUPINGS} />
    </div>
  );
}
