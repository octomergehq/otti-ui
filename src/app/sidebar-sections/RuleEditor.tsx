/**
 * A section's rule, as it is changed (rule-chips.ts): its conditions as chips, each opening its editor, the word between
 * them, which says whether all of them must fit or any, and Add condition. A rule that conditions can't say is a line of
 * the list's filter language (shared/chat-filter.ts), and any rule can be written as one. The parts are those of the
 * session table's filter (sessions/FilterBar.tsx).
 *
 * Whatever is a rule applies at once (`onRule`). A condition that lost its values keeps the last ones, and the last condition
 * can't be taken away: a section without a rule would hold every chat.
 */
import { useEffect, useId, useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import { AlarmClock, ArrowLeft, CalendarPlus, CircleCheck, CircleDot, CircleStop, Clock, FilePen, Flag, GitBranch, GitPullRequest, FolderGit2, Inbox, LoaderCircle, MessageCircleQuestion, Plus, TextSearch, Trash2, Watch, X, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useProjects } from "@/app/branch/use-branch-data";
import { CheckOption, FilterPopover, JoinWord, NotToggle, OPTION, RadioOption, toggled, useNarrowing } from "@/app/sessions/FilterBar";
import { FilterHelp } from "@/app/sidebar/ListHead";
import { NoProjectTile, ProjectTile } from "@/app/sidebar/ProjectTile";
import { automaticIcon, projectIcons, type Icon } from "@/app/sidebar/project-icons";
import { useTeamProjects } from "@/app/sidebar/own-sections";
import { projectDisplayName } from "@/app/sidebar/project-names";
import { REVIEW_MARK_ICON, REVIEW_MARK_TONE } from "@/app/sidebar/row-parts";
import { TONE } from "@/app/sidebar/tones";
import { CHAT_FILTER_MAX_LENGTH, CHAT_PERIODS, CHAT_REVIEW_STATES, CHAT_STATUSES, formatChatFilter, parseChatFilter, type ChatStatus } from "../../../shared/chat-filter";
import { teamProjectFilterNames } from "../../../shared/teams";
import { chipRule, chipsOfRule, chipText, chipWords, newChip, PERIOD_WORDS, REVIEW_WORDS, ruleOfChips, STATUS_WORDS, type RuleChip, type RuleChips, type RuleField } from "./rule-chips";

const FIELD: Record<RuleField, { label: string; icon: LucideIcon; words: readonly [string, string] }> = {
  "needs-you": { label: "Needs you", icon: Inbox, words: ["Needs you", "Doesn't"] },
  flagged: { label: "Flagged", icon: Flag, words: ["Flagged", "Not flagged"] },
  snoozed: { label: "Snoozed", icon: AlarmClock, words: ["Snoozed", "Not snoozed"] },
  status: { label: "Status", icon: CircleDot, words: ["is", "is not"] },
  review: { label: "Pull request", icon: GitPullRequest, words: ["is", "is not"] },
  project: { label: "Project", icon: FolderGit2, words: ["is", "is not"] },
  branch: { label: "Branch", icon: GitBranch, words: ["contains", "doesn't contain"] },
  name: { label: "Name", icon: TextSearch, words: ["contains", "doesn't contain"] },
  active: { label: "Last active", icon: Clock, words: ["in", "not in"] },
  created: { label: "Created", icon: CalendarPlus, words: ["in", "before"] },
  draft: { label: "Draft", icon: FilePen, words: ["Has your draft", "No draft"] },
};
const FIELDS = Object.keys(FIELD) as RuleField[];

const QUIET_BUTTON = "inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-1.5 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 max-md:h-9 max-md:px-2 max-md:text-sm [&_svg]:size-3.5";

const STATUS_ICON: Record<ChatStatus, ReactNode> = {
  asking: <MessageCircleQuestion className={TONE.ask} />,
  running: <LoaderCircle className={TONE.live} />,
  waiting: <Watch className={TONE.warn} />,
  stopped: <CircleStop className={TONE.dim} />,
  finished: <CircleCheck className={TONE.ok} />,
};

/** The user's projects, then those teammates share, each by the name the list has for it. A rule names a team's by its
 * repository, which stays its own: the list's name for it can change with what stands beside it. */
function ProjectChoices({ values, onChange }: { values: ReadonlyArray<string | null>; onChange: (values: Array<string | null>) => void }) {
  const projects = useProjects(), team = useTeamProjects();
  const icons = useMemo(() => projectIcons(projects), [projects]);
  const choices = useMemo(() => {
    const byName = (left: ProjectChoice, right: ProjectChoice) => left.name.localeCompare(right.name, undefined, { numeric: true, sensitivity: "base" });
    const own = projects.filter((project) => project.archive?.status !== "archived").map((project) => ({ name: projectDisplayName(project), names: [projectDisplayName(project)], icon: icons.get(project.id) }));
    const teams = team.map(({ repositoryKey, label }) => {
      const names = teamProjectFilterNames(repositoryKey, label).flatMap((name) => name ?? []);
      return { name: label, names: [...names.filter((name) => name.includes("/")), ...names], icon: automaticIcon({ id: repositoryKey, slug: label }) };
    });
    const listed: ProjectChoice[] = [...own.sort(byName), ...teams.sort(byName)];
    // A name in the rule that none of them has: a project that is gone, or a team's that isn't in the list now.
    const others = values.filter((name) => name !== null && !listed.some((project) => hasName(project, name))).map((name) => ({ name: name!, names: [name!], icon: undefined }));
    return [...listed, ...others];
  }, [projects, icons, team, values]);
  const { shown, field } = useNarrowing(choices, choiceName);
  return (
    <>
      {field}
      {shown.map((project) => {
        const checked = values.some((value) => value !== null && hasName(project, value));
        return (
          <CheckOption
            key={project.names[0]}
            checked={checked}
            onToggle={() => onChange(checked ? values.filter((value) => value === null || !hasName(project, value)) : [...values, project.names[0]!])}
            icon={project.icon ? <ProjectTile icon={project.icon} size={14} /> : <FolderGit2 className="text-muted-foreground" />}
            label={project.name}
          />
        );
      })}
      <CheckOption checked={values.includes(null)} onToggle={() => onChange(toggled(values, null))} icon={<NoProjectTile />} label="No project" />
    </>
  );
}
/** `names`: what a rule can call it, first what one made here does. */
type ProjectChoice = { name: string; names: readonly string[]; icon: Icon | undefined };
const choiceName = (choice: ProjectChoice) => choice.name;
const hasName = (project: ProjectChoice, name: string) => project.names.some((other) => other.toLowerCase() === name.toLowerCase());

/** Texts any of which may be in a name, a field for each. Enter is done with them. */
function TextValues({ label, values, onChange, onDone }: { label: string; values: readonly string[]; onChange: (values: string[]) => void; onDone: () => void }) {
  const shown = values.length ? values : [""];
  return (
    <div className="space-y-1.5 px-2 py-1">
      {shown.map((value, index) => (
        <Input
          key={index}
          type="text"
          value={value}
          onChange={(event) => onChange(shown.map((other, at) => (at === index ? event.target.value : other)))}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
            event.preventDefault();
            onDone();
          }}
          aria-label={index ? `${label}, or` : label}
          placeholder={index ? "or…" : undefined}
          maxLength={200}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          // The editor opens to type at once, and so does another field.
          autoFocus={index === shown.length - 1}
          className="h-8 text-base md:text-xs max-md:h-10"
        />
      ))}
      <button type="button" disabled={!shown.at(-1)!.trim()} onClick={() => onChange([...shown, ""])} className={cn(QUIET_BUTTON, "disabled:cursor-default disabled:opacity-50")}>
        <Plus aria-hidden="true" />
        Or another
      </button>
    </div>
  );
}

/** A condition's editor: is or is not, its values, Remove. */
function ChipEditor({ chip, onChange, onRemove, onBack, onDone, foot }: { chip: RuleChip; onChange: (chip: RuleChip) => void; onRemove?: () => void; onBack?: () => void; onDone: () => void; foot?: ReactNode }) {
  const field = FIELD[chip.field];
  const headingId = useId();
  const body = (() => {
    switch (chip.field) {
      case "status":
        return CHAT_STATUSES.map((status) => <CheckOption key={status} checked={chip.values.includes(status)} onToggle={() => onChange({ ...chip, values: toggled(chip.values, status) })} icon={STATUS_ICON[status]} label={STATUS_WORDS[status]} />);
      case "review":
        return CHAT_REVIEW_STATES.map((state) => {
          const Icon = state === "none" ? GitBranch : REVIEW_MARK_ICON[state];
          return (
            <CheckOption
              key={state}
              checked={chip.values.includes(state)}
              onToggle={() => onChange({ ...chip, values: toggled(chip.values, state) })}
              icon={<Icon className={state === "none" ? "text-muted-foreground" : REVIEW_MARK_TONE[state]} />}
              label={REVIEW_WORDS[state]}
              hint={state === "open" ? "Drafts too" : undefined}
            />
          );
        });
      case "project":
        return <ProjectChoices values={chip.values} onChange={(values) => onChange({ ...chip, values })} />;
      case "branch":
        return <TextValues label="Part of the branch's name" values={chip.values} onChange={(values) => onChange({ ...chip, values })} onDone={onDone} />;
      case "name":
        return <TextValues label="Part of the chat's name" values={chip.values} onChange={(values) => onChange({ ...chip, values })} onDone={onDone} />;
      case "active":
      case "created":
        return (
          <div role="radiogroup" aria-label={field.label}>
            {[...CHAT_PERIODS].sort((left, right) => Number(right === "today") - Number(left === "today")).map((period) => (
              <RadioOption key={period} checked={chip.within === period} onSelect={() => onChange({ ...chip, within: period })} label={PERIOD_WORDS[period].replace(/^(the )?./, (start) => start.replace("the ", "").toUpperCase())} />
            ))}
          </div>
        );
      default:
        return null;
    }
  })();
  return (
    <div role="group" aria-labelledby={headingId} className="flex flex-col">
      <div className={cn("flex items-center gap-1.5 px-2 py-1.5", body && "border-b border-border")}>
        {onBack ? (
          <button type="button" aria-label="Back to the conditions" onClick={onBack} className="cursor-pointer rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground">
            <ArrowLeft className="size-3.5" />
          </button>
        ) : null}
        <field.icon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span id={headingId} className="min-w-0 flex-1 truncate text-xs font-semibold">
          {field.label}
        </span>
        <NotToggle not={!!chip.not} onChange={(not) => onChange({ ...chip, not })} words={field.words} />
        {onRemove ? (
          <button type="button" aria-label="Remove condition" title="Remove condition" onClick={onRemove} className="cursor-pointer rounded p-1 text-muted-foreground hover:bg-muted hover:text-destructive">
            <Trash2 className="size-3.5" />
          </button>
        ) : null}
      </div>
      {body ? <div className="max-h-72 overflow-y-auto p-1">{body}</div> : null}
      {foot}
    </div>
  );
}

/** What is typed applies after a pause, or as the editor closes: every change is saved, and asks for the list again. */
const TYPING_MS = 500;

/** A condition in words, which opens its editor, and its ×. Without a value it is dashed, and the rule keeps the last one
 * that had some. */
function Chip({ chip: applied, onChange, onRemove }: { chip: RuleChip; onChange: (chip: RuleChip) => void; onRemove?: () => void }) {
  const [open, setOpen] = useState(false);
  const [edited, setEdited] = useState<RuleChip | null>(null);
  const waits = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(waits.current), []);
  const chip = edited ?? applied;
  const change = (next: RuleChip) => {
    setEdited(next);
    window.clearTimeout(waits.current);
    const apply = () => chipRule(next) && onChange(next);
    if (next.field === "branch" || next.field === "name") waits.current = window.setTimeout(apply, TYPING_MS);
    else apply();
  };
  const show = (next: boolean) => {
    setOpen(next);
    if (next) return;
    window.clearTimeout(waits.current);
    if (edited && chipRule(edited)) onChange(edited);
    setEdited(null);
  };
  const complete = !!chipRule(chip);
  const words = chipWords(chip);
  const Icon = FIELD[chip.field].icon;
  const text = complete ? chipText(chip) : `${FIELD[chip.field].label}: choose…`;
  return (
    <span className={cn("inline-flex min-h-7 min-w-0 max-w-full items-stretch overflow-hidden rounded-md border text-xs max-md:min-h-9 max-md:text-sm", complete ? "border-cyan-600/40 bg-cyan-600/[0.06] dark:border-cyan-400/40 dark:bg-cyan-400/[0.06]" : "border-dashed border-muted-foreground/60")}>
      <FilterPopover
        open={open}
        onOpenChange={show}
        title={`Edit condition: ${text}`}
        trigger={
          <button type="button" title={text} className="flex min-w-0 cursor-pointer items-center gap-1.5 px-2 py-0.5 text-left hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60">
            <Icon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="min-w-0 [overflow-wrap:anywhere] text-muted-foreground">
              {complete ? (
                <>
                  {words.lead ? `${words.lead} ` : null}
                  <span className="font-medium text-foreground">{words.values}</span>
                </>
              ) : (
                text
              )}
            </span>
          </button>
        }
      >
        <ChipEditor chip={chip} onChange={change} onRemove={onRemove} onDone={() => show(false)} />
      </FilterPopover>
      {onRemove ? (
        <button type="button" aria-label={`Remove condition: ${text}`} title="Remove condition" onClick={onRemove} className="flex cursor-pointer items-center border-l border-inherit px-1.5 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60">
          <X className="size-3" />
        </button>
      ) : null}
    </span>
  );
}

/**
 * Makes a condition: the fields, then the chosen one's editor in the same popover, which stays where it is until the button
 * under it, `title`, adds what was chosen (`onAdd`). Closed another way it adds nothing.
 */
export function ConditionMenu({ trigger, title, onAdd }: { trigger: ReactNode; title: string; onAdd: (chip: RuleChip) => void }) {
  const [open, setOpen] = useState(false);
  const [chip, setChip] = useState<RuleChip | null>(null);
  const add = (made: RuleChip | null) => {
    setOpen(false);
    setChip(null);
    if (made && chipRule(made)) onAdd(made);
  };
  return (
    <FilterPopover open={open} onOpenChange={(next) => (next ? setOpen(true) : add(null))} title={title} trigger={trigger}>
      {chip ? (
        <ChipEditor
          chip={chip}
          onChange={setChip}
          onBack={() => setChip(null)}
          onDone={() => add(chip)}
          foot={
            <div className="border-t border-border p-2">
              <Button type="button" size="sm" disabled={!chipRule(chip)} onClick={() => add(chip)} className="h-8 w-full max-md:h-11">
                {title}
              </Button>
            </div>
          }
        />
      ) : (
        <div role="menu" aria-label={title} className="p-1">
          {FIELDS.map((field) => {
            const { icon: Icon, label } = FIELD[field];
            return (
              <button
                key={field}
                type="button"
                role="menuitem"
                className={OPTION}
                onClick={() => {
                  const made = newChip(field);
                  // Needs you, Flagged, Snoozed and Draft are whole as they are.
                  if (chipRule(made)) add(made);
                  else setChip(made);
                }}
              >
                <Icon className="text-muted-foreground" aria-hidden="true" />
                {label}
              </button>
            );
          })}
        </div>
      )}
    </FilterPopover>
  );
}

export function RuleEditor({ rule, onRule }: { rule: string; onRule: (rule: string) => void }) {
  const parsed = useMemo(() => parseChatFilter(rule), [rule]);
  const saved = useMemo(() => (parsed.ok ? chipsOfRule(parsed.filter) : null), [parsed]);
  // The conditions as they were made here, until the rule is another one than theirs.
  const [draft, setDraft] = useState<RuleChips | null>(saved);
  const [written, setWritten] = useState(!saved);
  const [error, setError] = useState<string | null>(null);
  // The other form of the rule takes the focus from the button that shows it.
  const switched = useRef(false), editor = useRef<HTMLDivElement>(null);
  const show = (text: boolean) => {
    switched.current = true;
    setWritten(text);
  };
  useEffect(() => {
    if (switched.current) editor.current?.querySelector<HTMLElement>("input, button")?.focus();
    switched.current = false;
  }, [written]);
  const made = useRef(rule);
  if (made.current !== rule) {
    made.current = rule;
    setDraft(saved);
    if (!saved) setWritten(true);
    setError(null);
  }

  const change = (next: RuleChips) => {
    setDraft(next);
    const text = formatChatFilter(ruleOfChips(next));
    if (!text) return;
    const checked = parseChatFilter(text);
    setError(checked.ok ? null : checked.error);
    if (!checked.ok || text === made.current) return;
    made.current = text;
    onRule(text);
  };
  const chips = draft?.chips ?? [];
  const withChip = (chip: RuleChip) => change({ ...draft!, chips: chips.map((other) => (other.id === chip.id ? chip : other)) });
  const without = (id: string) => change({ ...draft!, chips: chips.filter((other) => other.id !== id) });

  if (written || !draft)
    return (
      <WrittenRule
        ref={editor}
        rule={rule}
        onRule={(text) => {
          made.current = text;
          const next = parseChatFilter(text);
          setDraft(next.ok ? chipsOfRule(next.filter) : null);
          onRule(text);
        }}
        onChips={draft ? () => show(false) : undefined}
      />
    );
  return (
    <div ref={editor} className="space-y-1.5">
      <div role="group" aria-label="Conditions" className="flex min-w-0 flex-wrap items-center gap-1.5">
        {chips.map((chip, index) => (
          <span key={chip.id} className="contents">
            {index > 0 ? (
              <JoinWord join={draft.join} onSwitch={() => change({ ...draft, join: draft.join === "and" ? "or" : "and" })} className={QUIET_BUTTON} />
            ) : null}
            <Chip chip={chip} onChange={withChip} onRemove={chips.length > 1 ? () => without(chip.id) : undefined} />
          </span>
        ))}
        <ConditionMenu
          title="Add condition"
          onAdd={(chip) => change({ ...draft, chips: [...chips, chip] })}
          trigger={
            <button type="button" className={QUIET_BUTTON}>
              <Plus aria-hidden="true" />
              Add condition
            </button>
          }
        />
        <button type="button" className={QUIET_BUTTON} onClick={() => show(true)}>
          Edit as text
        </button>
      </div>
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** A rule as text, which applies on Enter or as the field is left. */
function WrittenRule({ ref, rule, onRule, onChips }: { ref: Ref<HTMLDivElement>; rule: string; onRule: (rule: string) => void; onChips?: () => void }) {
  const id = useId();
  const [text, setText] = useState(rule), [shown, setShown] = useState(rule);
  const [error, setError] = useState<string | null>(null);
  // Changed elsewhere it follows, but for what is being typed here.
  if (shown !== rule) {
    setShown(rule);
    if (text === shown) setText(rule);
  }
  const apply = () => {
    const parsed = parseChatFilter(text);
    if (!parsed.ok) return setError(parsed.error);
    if (!parsed.filter) return setError("A section needs a rule");
    setError(null);
    const next = formatChatFilter(parsed.filter);
    setText(next);
    if (next !== rule) onRule(next);
  };
  return (
    <div ref={ref} className="space-y-1.5">
      <div className="flex min-w-0 items-center gap-1.5">
        <Input
          id={id}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onBlur={apply}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) apply();
          }}
          aria-label="Rule"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          maxLength={CHAT_FILTER_MAX_LENGTH}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className="h-9 min-w-0 flex-1 font-mono text-base md:text-xs"
        />
        <FilterHelp />
      </div>
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
      {onChips ? (
        <Button type="button" variant="ghost" size="sm" className={cn(QUIET_BUTTON, "font-normal")} onClick={onChips}>
          Edit as conditions
        </Button>
      ) : null}
    </div>
  );
}
