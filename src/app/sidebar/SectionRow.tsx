/**
 * A section of the list (shared/sidebar-sections.ts): its name over its chats, as the list's other captions are, with an
 * arrow, since it opens and closes, and how many chats are in it. Closed it says what it hides of the user's own work, as a
 * closed project does. A rule decides what is in it, so nothing is dropped on it. One of the user's own has a menu: Edit
 * section, which leads to it on the page where they are made, Move up or down, Remove section.
 */
import { memo, useEffect, useRef } from "react";
import { useNavigate } from "@richie-router/react";
import { ArrowDown, ArrowUp, ChevronRight, MoreHorizontal, PenLine, Trash2 } from "lucide-react";
import { countChats } from "@/app/chat-counts";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { cn } from "@/lib/utils";
import { FIRST_SECTIONS } from "../../../shared/sidebar-sections";
import { MenuButton, MenuItem, MenuSeparator, RowMenu, useRowMenu } from "./menu";
import { moveSection, removeSection, useOwnSections } from "./own-sections";
import { HiddenMark, hiddenWords, type Hidden } from "./ProjectRow";
import { HOVER_BUTTON, ownClick, ROW_FRAME, ROW_HEIGHT, shortCount } from "./row-parts";
import { useRowActions } from "./rows-context";
import { openCloseKeys } from "./tree-keyboard";

export const SectionRow = memo(function SectionRow({
  id,
  name,
  own,
  groupKey,
  open,
  onToggle,
  count,
  hides,
  rowKey,
  tabStop,
  className,
}: {
  id: string;
  name: string;
  /** One of the user's own sidebar, which they can change. */
  own: boolean;
  groupKey: string;
  open: boolean;
  onToggle: (key: string) => void;
  count: number;
  hides: Hidden | null;
  rowKey: string;
  tabStop: boolean;
  className?: string;
}) {
  const actions = useRowActions();
  const element = useRef<HTMLDivElement>(null);
  const menu = useRowMenu(element);
  const toggle = () => onToggle(groupKey);
  return (
    <div
      ref={element}
      role="treeitem"
      aria-level={1}
      aria-expanded={open}
      aria-label={[name, countChats(count), open ? null : hiddenWords(hides)].filter(Boolean).join(", ")}
      tabIndex={tabStop ? 0 : -1}
      data-list-row=""
      data-row-key={rowKey}
      data-expandable=""
      data-menu={menu.open ? "open" : undefined}
      className={cn(ROW_FRAME, ROW_HEIGHT.heading, "cursor-pointer gap-1 pr-1.5 text-[11px] max-md:text-[11px] font-medium text-muted-foreground hover:text-foreground", own && "touch:pr-9", className)}
      onClick={ownClick(toggle)}
      onFocus={() => actions.onRowFocus(rowKey)}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget || openCloseKeys(event, open, toggle)) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          toggle();
        } else if (own && (event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey))) {
          event.preventDefault();
          menu.onOpenChange(true);
        }
      }}
    >
      {/* Its inset is its own: on a phone the row's is the list's (list.css), and the other captions have this one more. */}
      <span data-row-name="" className="min-w-0 truncate pl-0.5">
        {name}
      </span>
      <ChevronRight aria-hidden="true" className={cn("size-3 shrink-0 transition-transform motion-reduce:transition-none", open && "rotate-90")} />
      <span className="flex-1" />
      {/* The menu's button takes the count's place while the row is pointed at. */}
      <span className={cn("flex shrink-0 items-center gap-1 pl-1", own && "mouse:group-hover/row:invisible mouse:group-focus-visible/row:invisible mouse:group-data-[menu=open]/row:invisible")}>
        {open ? null : <HiddenMark hides={hides} />}
        <span aria-hidden="true" className="font-normal tabular-nums">
          {shortCount(count)}
        </span>
      </span>
      {!own ? null : menu.mounted ? (
        <SectionMenu id={id} name={name} open={menu.open} onOpenChange={menu.onOpenChange} onActiveChange={menu.setActive} />
      ) : (
        <MenuButton label={`Section actions for ${name}`} title="Section actions" onOpen={() => menu.onOpenChange(true)} />
      )}
    </div>
  );
});

function SectionMenu({ id, name, open, onOpenChange, onActiveChange }: { id: string; name: string; open: boolean; onOpenChange: (open: boolean) => void; onActiveChange: (active: boolean) => void }) {
  const navigate = useNavigate();
  const own = useOwnSections() ?? FIRST_SECTIONS;
  useEffect(() => {
    onActiveChange(open);
  }, [open, onActiveChange]);
  useEffect(() => () => onActiveChange(false), [onActiveChange]);
  const at = own.sections.findIndex((section) => section.id === id), section = own.sections[at];
  return (
    <RowMenu
      open={open}
      onOpenChange={onOpenChange}
      label={`Actions for ${name}`}
      trigger={
        <button
          type="button"
          tabIndex={-1}
          aria-label={`Section actions for ${name}`}
          title="Section actions"
          data-row-menu-button=""
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => event.stopPropagation()}
          className={HOVER_BUTTON}
        >
          <MoreHorizontal />
        </button>
      }
    >
      <MenuItem icon={<PenLine />} onSelect={() => void navigate({ to: APP_ROUTE_PATHS.sidebar, hash: id })}>
        Edit section
      </MenuItem>
      {section ? (
        <>
          {own.sections.length > 1 ? (
            <>
              <MenuItem icon={<ArrowUp />} disabled={at === 0} onSelect={() => void moveSection(id, own.sections[at - 1]!.id)}>
                Move up
              </MenuItem>
              <MenuItem icon={<ArrowDown />} disabled={at === own.sections.length - 1} onSelect={() => void moveSection(id, own.sections[at + 2]?.id ?? null)}>
                Move down
              </MenuItem>
            </>
          ) : null}
          <MenuSeparator />
          <MenuItem icon={<Trash2 />} destructive onSelect={() => removeSection(own, section)}>
            Remove section
          </MenuItem>
        </>
      ) : null}
    </RowMenu>
  );
}
