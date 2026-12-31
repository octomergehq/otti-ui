/**
 * The sidebar's layouts (`/sidebar`): Projects, Branches, Inbox and My own, chosen for this device as in View, and the sections of
 * the user's own (shared/sidebar-sections.ts), each with its name and its rule. A page of its own rather than one of
 * Settings', whose list stands where the chats would: the sidebar beside it shows every change as it is made.
 *
 * Under them, for every layout, after how many quiet days a chat goes to Done by itself (DoneAfter.tsx).
 *
 * A change saves at once, for every device, and Undo takes back the last one, an agent's with `otti sidebar` too.
 */
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useLocation } from "@richie-router/react";
import { ChevronDown, GripVertical, Plus, Trash2, Undo2 } from "lucide-react";
import { api } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { useListReorder } from "@/app/components/use-list-reorder";
import { writeNewChatDraft } from "@/app/chat/new-chat-drafts";
import { useOpenNewChat } from "@/app/chat/new-chat-selection";
import { ErrorState, LoadingState, SettingsPage } from "@/app/settings/settings-ui";
import { DoneAfter } from "@/app/todos/DoneAfter";
import { changeHead, useHeadState, type ListGrouping } from "@/app/sidebar/head-state";
import { addSection, changeSections, moveSection, removeSection, useOwnSections, useSectionChats } from "@/app/sidebar/own-sections";
import { formatChatFilter, parseChatFilter } from "../../../shared/chat-filter";
import { FIRST_SECTIONS, INBOX_SECTIONS, newSectionId, REST_SECTION, SECTION_NAME_MAX_LENGTH, sectionGroupKey, SECTIONS_MAX, type NamedSection, type NamedSections } from "../../../shared/sidebar-sections";
import { ConditionMenu, RuleEditor } from "./RuleEditor";
import { chipsOfRule, ruleName, ruleOfChips, ruleText } from "./rule-chips";

const LAYOUTS: ReadonlyArray<{ value: ListGrouping; label: string }> = [
  { value: "project", label: "Projects" },
  { value: "branch", label: "Branches" },
  { value: "inbox", label: "Inbox" },
  { value: "own", label: "My own" },
];
type Rest = NamedSections["rest"];
const REST_WORDS = { project: "By project", time: "In one list" } as const;

const chipsOf = (rule: string) => {
  const parsed = parseChatFilter(rule);
  return parsed.ok ? chipsOfRule(parsed.filter) : null;
};

/** A rule as its row says it: in words, or as the text it is. */
function RuleWords({ rule }: { rule: string }) {
  const chips = chipsOf(rule);
  return chips ? ruleText(chips) : <span className="font-mono text-xs">{rule}</span>;
}

export function SidebarPage() {
  const [head] = useHeadState();
  const settings = api.getSettings.useQuery({ queryKey: ["getSettings"], queryData: {} });
  const payload = settings.data?.status === 200 ? settings.data.payload : null;
  const layout = head.grouping;
  const id = useId();
  const own = useOwnSections();
  return (
    <main className="mx-auto w-full min-w-0 max-w-3xl md:py-2">
      <SettingsPage title="Sidebar">
        <RadioGroup value={layout} onValueChange={(value) => changeHead({ grouping: value as ListGrouping })} aria-label="Layout" className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
          {LAYOUTS.map(({ value, label }) => (
            <label
              key={value}
              htmlFor={`${id}-${value}`}
              className={cn(
                "flex min-h-11 min-w-0 cursor-pointer items-center gap-2.5 rounded-xl border bg-card p-3 text-sm font-medium transition-colors hover:border-foreground/30 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring/50 max-sm:justify-center max-sm:px-1.5",
                layout === value && "border-primary bg-primary/[0.04] ring-1 ring-primary/45 hover:border-primary",
              )}
            >
              <RadioGroupItem id={`${id}-${value}`} value={value} className="max-sm:sr-only" />
              {label}
            </label>
          ))}
        </RadioGroup>
        {layout === "project" || layout === "branch" ? null : settings.isError ? (
          <ErrorState message={apiErrorMessage(settings.error, "Could not load your sidebar.")} onRetry={() => void settings.refetch()} />
        ) : !payload ? (
          <LoadingState label="Loading your sidebar…" />
        ) : layout === "inbox" ? (
          <InboxSections own={own} />
        ) : (
          <>
            <OwnSections own={own ?? FIRST_SECTIONS} undo={payload.sidebarSectionsBefore} />
            <AskAgent />
          </>
        )}
        {payload ? <DoneAfter days={payload.doneAfterDays} /> : null}
      </SettingsPage>
    </main>
  );
}

function SectionsCard({ actions, children }: { actions?: ReactNode; children: ReactNode }) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="min-w-0 overflow-hidden rounded-xl border bg-card">
      <div className="flex min-h-12 items-center gap-2 border-b px-4 py-2">
        <h2 id={headingId} className="flex-1 text-sm font-semibold">
          Sections
        </h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

/** The sections without a chat whose rule some fit all the same: sections before them have those. Asked while one is empty,
 * again whenever another one is, or the sections change. */
function useTakenSections(own: NamedSections, empty: readonly string[]): readonly string[] {
  const today = new Date(new Date().setHours(0, 0, 0, 0)).toISOString();
  const asked = api.r5dctlSidebarSections.useQuery({ queryKey: ["r5dctlSidebarSections", today, empty.join(), JSON.stringify(own)], queryData: { query: { today } }, enabled: empty.length > 0, staleTime: 10_000 });
  return empty.length && asked.data?.status === 200 ? asked.data.payload.taken : [];
}

/** A section's name with its rule in words: side by side where there is room, else one under the other. `empty`: why no chat
 * is in it. */
function SectionLine({ name, rule, empty }: { name: string; rule: ReactNode; empty?: string | null }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-x-4 sm:flex-row sm:items-baseline">
      <span className="max-w-full truncate text-sm font-medium">{name}</span>
      <span className="flex min-w-0 flex-1 items-baseline gap-2 text-muted-foreground sm:justify-end">
        <span className="min-w-0 text-sm [overflow-wrap:anywhere] sm:truncate">{rule}</span>
        {empty ? <span className="shrink-0 text-xs">{empty}</span> : null}
      </span>
    </span>
  );
}

function InboxSections({ own }: { own: NamedSections | null }) {
  const copy = async () => {
    changeHead({ grouping: "own" });
    if (!(await changeSections(() => INBOX_SECTIONS, { whole: true })) || !own) return;
    toast("My own is a copy of Inbox now", { actions: [{ label: "Undo", onClick: () => void changeSections(() => own, { whole: true }) }] });
  };
  return (
    <SectionsCard
      actions={
        <Button type="button" variant="outline" size="sm" className="min-h-11 md:min-h-8" onClick={() => void copy()}>
          Copy to My own
        </Button>
      }
    >
      <ul className="divide-y">
        {INBOX_SECTIONS.sections.map((section) => (
          <li key={section.id} className="flex min-h-12 items-center px-4 py-2">
            <SectionLine name={section.name} rule={<RuleWords rule={section.rule} />} />
          </li>
        ))}
        <li className="flex min-h-12 items-center px-4 py-2">
          <SectionLine name={INBOX_SECTIONS.rest!.name} rule="Everything else" />
        </li>
      </ul>
    </SectionsCard>
  );
}

function OwnSections({ own, undo }: { own: NamedSections; /** What Undo brings back; undefined: nothing was changed yet. */ undo?: NamedSections | null }) {
  // A section's menu in the sidebar leads to it here (`/sidebar#<ID>`).
  const named = useLocation().hash.replace(/^#/, "");
  const [open, setOpen] = useState<string | null>(named || null);
  useEffect(() => {
    if (named) setOpen(named);
  }, [named]);
  const list = useRef<HTMLUListElement>(null);
  const { sections } = own;
  const chats = useSectionChats(), empty = sections.filter((section) => chats?.get(sectionGroupKey(section.id)) === 0).map((section) => section.id);
  const taken = useTakenSections(own, empty);
  const reorder = useListReorder({
    keys: sections.map((section) => section.id),
    listRef: list,
    disabled: false,
    onMove: async (id, before) => {
      if (!(await moveSection(id, before))) throw new Error("not saved");
    },
  });
  const change = (id: string, next: Partial<NamedSection>) => void changeSections((now) => ({ ...now, sections: now.sections.map((section) => (section.id === id ? { ...section, ...next } : section)) }));
  const toggle = (id: string) => setOpen((current) => (current === id ? null : id));
  // Rows alone are dragged, not the editor under one, which is back once it is let go.
  const shown = reorder.dragging ? null : open;
  return (
    <SectionsCard
      actions={
        undo === undefined ? null : (
          <Button type="button" variant="ghost" size="sm" className="min-h-11 text-muted-foreground md:min-h-8" title="Take back the last change" onClick={() => void changeSections(() => undo ?? FIRST_SECTIONS, { whole: true })}>
            <Undo2 aria-hidden="true" />
            Undo
          </Button>
        )
      }
    >
      <ul ref={list} aria-label="Sections, in their order" className="relative divide-y">
        {sections.map((section) => (
          <li key={section.id} data-reorder-key={section.id} className={cn("bg-card", reorder.dragging === section.id && "relative z-10 rounded-lg shadow-xl ring-2 ring-primary/20")}>
            <SectionItem
              section={section}
              open={shown === section.id}
              onToggle={() => toggle(section.id)}
              onChange={(next) => change(section.id, next)}
              onRemove={() => {
                setOpen(null);
                removeSection(own, section);
              }}
              empty={!empty.includes(section.id) ? null : taken.includes(section.id) ? "In sections above" : "No chats"}
              handle={
                <button
                  type="button"
                  {...reorder.handleProps(section.id)}
                  data-reorder-handle=""
                  aria-label={`Move ${section.name}`}
                  title="Drag to move, or press ↑ or ↓"
                  className="flex h-12 w-9 shrink-0 cursor-grab touch-none items-center justify-center text-muted-foreground/70 select-none [-webkit-touch-callout:none] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60 active:cursor-grabbing"
                >
                  <GripVertical className="size-4" aria-hidden="true" />
                </button>
              }
            />
          </li>
        ))}
      </ul>
      <p aria-live="polite" className="sr-only">
        {reorder.announcement}
      </p>
      <div className={cn("divide-y", sections.length > 0 && "border-t")}>
        <RestItem rest={own.rest} open={shown === REST_SECTION} onToggle={() => toggle(REST_SECTION)} onChange={(rest) => void changeSections((now) => ({ ...now, rest }))} />
        <AddSection full={sections.length >= SECTIONS_MAX} onAdded={setOpen} />
      </div>
    </SectionsCard>
  );
}

const EXPAND = "flex min-h-12 min-w-0 flex-1 cursor-pointer items-center gap-3 py-2 pr-4 text-left outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60";

function SectionItem({ section, open, onToggle, onChange, onRemove, empty, handle }: { section: NamedSection; open: boolean; onToggle: () => void; onChange: (next: Partial<NamedSection>) => void; onRemove: () => void; empty: string | null; handle: ReactNode }) {
  const panelId = useId();
  const named = chipsOf(section.rule);
  /** Until it is given a name of its own, a section is called what its rule says. */
  const ruled = (rule: string): Partial<NamedSection> => {
    const is = chipsOf(rule);
    return named && is && ruleName(named) === section.name ? { rule, name: ruleName(is) } : { rule };
  };
  return (
    <>
      <div className="flex items-center">
        {handle}
        <button type="button" aria-expanded={open} aria-controls={open ? panelId : undefined} onClick={onToggle} className={EXPAND}>
          <SectionLine name={section.name} rule={<RuleWords rule={section.rule} />} empty={empty} />
          <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none", open && "rotate-180")} aria-hidden="true" />
        </button>
      </div>
      {open ? (
        <div id={panelId} className="space-y-4 px-4 pt-1 pb-4 sm:pl-9">
          <NameField name={section.name} automatic={named ? ruleName(named) : section.name} onName={(name) => onChange({ name })} />
          <RuleEditor rule={section.rule} onRule={(rule) => onChange(ruled(rule))} />
          <Button type="button" variant="outline" size="sm" className="min-h-11 text-destructive hover:text-destructive md:min-h-8" onClick={onRemove}>
            <Trash2 aria-hidden="true" />
            Remove section
          </Button>
        </div>
      ) : null}
    </>
  );
}

/** A name, which applies on Enter or as the field is left. Emptied, it is the one it would have by itself. */
function NameField({ name, automatic, onName }: { name: string; automatic: string; onName: (name: string) => void }) {
  const id = useId();
  const [text, setText] = useState(name), [shown, setShown] = useState(name);
  // Changed elsewhere it follows, but for what is being typed here.
  if (shown !== name) {
    setShown(name);
    if (text === shown) setText(name);
  }
  const apply = () => {
    const next = text.trim().replace(/\s+/g, " ") || automatic;
    setText(next);
    if (next !== name) onName(next);
  };
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>Name</Label>
      <Input
        id={id}
        value={text}
        maxLength={SECTION_NAME_MAX_LENGTH}
        onChange={(event) => setText(event.target.value)}
        onBlur={apply}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.nativeEvent.isComposing) apply();
        }}
        autoComplete="off"
        className="h-11 max-w-xs md:h-9"
      />
    </div>
  );
}

function RestItem({ rest, open, onToggle, onChange }: { rest: Rest; open: boolean; onToggle: () => void; onChange: (rest: Rest) => void }) {
  const id = useId();
  // The name it had, for when it shows again.
  const last = useRef(rest?.name ?? FIRST_SECTIONS.rest!.name);
  if (rest) last.current = rest.name;
  return (
    <div>
      <button type="button" aria-expanded={open} aria-controls={open ? `${id}-panel` : undefined} onClick={onToggle} className={cn(EXPAND, "w-full pl-9")}>
        <SectionLine name={rest?.name ?? FIRST_SECTIONS.rest!.name} rule={rest ? REST_WORDS[rest.by] : "Not shown"} />
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none", open && "rotate-180")} aria-hidden="true" />
      </button>
      {open ? (
        <div id={`${id}-panel`} className="space-y-4 px-4 pt-1 pb-4 sm:pl-9">
          {rest ? <NameField name={rest.name} automatic={FIRST_SECTIONS.rest!.name} onName={(name) => onChange({ ...rest, name })} /> : null}
          <RadioGroup value={rest?.by ?? "none"} onValueChange={(by) => onChange(by === "none" ? null : { by: by as "project" | "time", name: last.current })} aria-label="Chats that fit no section" className="gap-1">
            {([["project", REST_WORDS.project], ["time", REST_WORDS.time], ["none", "Not shown"]] as const).map(([value, label]) => (
              <label key={value} htmlFor={`${id}-${value}`} className="flex min-h-9 cursor-pointer items-center gap-2.5 text-sm max-md:min-h-11">
                <RadioGroupItem id={`${id}-${value}`} value={value} />
                {label}
              </label>
            ))}
          </RadioGroup>
        </div>
      ) : null}
    </div>
  );
}

/** Adds a section from its first condition, named after it, and opens it. */
function AddSection({ full, onAdded }: { full: boolean; onAdded: (id: string) => void }) {
  if (full) return <p className="flex h-12 items-center pl-9 text-sm text-muted-foreground">At most {SECTIONS_MAX} sections</p>;
  return (
    <ConditionMenu
      title="Add section"
      onAdd={(chip) => {
        const chips = { join: "and" as const, chips: [chip] }, name = ruleName(chips);
        // Its own, also beside one that another device adds under the same name now.
        const id = `${newSectionId(name, new Set())}-${crypto.randomUUID().slice(0, 4)}`;
        void addSection({ id, name, rule: formatChatFilter(ruleOfChips(chips)) });
        onAdded(id);
      }}
      trigger={
        <button
          type="button"
          className="flex h-12 w-full cursor-pointer items-center gap-2 pl-2.5 text-sm font-medium text-cyan-700 outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60 dark:text-cyan-400"
        >
          <Plus className="size-4" aria-hidden="true" />
          Add section
        </button>
      }
    />
  );
}

/** What the user wants, in words: New chat opens with it, for an agent that changes the sections with `otti sidebar`. */
function AskAgent() {
  const openNewChat = useOpenNewChat();
  const [text, setText] = useState("");
  const ask = () => {
    const wish = text.trim();
    if (!wish) return;
    writeNewChatDraft(`Change the sections of my sidebar with \`otti sidebar\`: ${wish}`, { workspace: true });
    openNewChat({ workspace: true });
  };
  return (
    <form
      className="flex flex-col gap-3 rounded-xl border bg-card p-4 sm:flex-row sm:items-center"
      onSubmit={(event) => {
        event.preventDefault();
        ask();
      }}
    >
      <Textarea
        aria-label="What your sidebar should show"
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          ask();
        }}
        placeholder="Put open pull requests above what is running"
        rows={1}
        className="min-h-11 flex-1 resize-none md:min-h-9"
      />
      <Button type="submit" disabled={!text.trim()} className="min-h-11 shrink-0 md:min-h-9">
        Ask an agent
      </Button>
    </form>
  );
}
