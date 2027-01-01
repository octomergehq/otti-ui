/**
 * The picker of a model and its options.
 *
 * `ModelSelector` is the composer's chip: it names the model and effort the
 * next message is sent with ("Claude Opus 4.6 · High"; a model without
 * efforts shows its name alone), then Fast and Daybreak when it runs with
 * them, with the mark of the model's maker when its names tell (shared/model-maker.ts), and opens `ModelPicker` in a popover.
 * `ModelPicker` lists the models of every provider offered, grouped by
 * provider, each group with what its connection is beside its name (its kind,
 * or the connector and computers of Your agents: `providerNote`), each model
 * with its maker's mark and its efforts in short ("low–max", "no effort"),
 * with its model ID and description in its hover title; the scope's default
 * model (what a message that names none runs on) is marked. A chat's menus
 * offer only the agents of Your agents its conversation allows
 * (cli-availability.ts): a note under the list says why the others aren't
 * there.
 * Below the list, the selected model's efforts are a segmented control; a
 * model without efforts says it takes no effort setting. A model that offers
 * a faster speed has another for its speed, and one that offers OpenAI's
 * Daybreak a switch, which stays on, disabled, where OpenAI keeps it on.
 * The last line names what is sent: the model ID and the effort ("· applies
 * to the next message" in the composer). Other pages can embed `ModelPicker`,
 * or `ModelSelector` with their own labels and footer note.
 *
 * Keyboard: the model list is a listbox whose selection follows focus (Up,
 * Down, Home, End); the efforts and the speeds are radio groups (arrow keys,
 * Home, End), and Space turns the Daybreak switch.
 * Tab moves between them; in the popover, Enter closes it, Escape too, and
 * focus returns to the chip. The chip's name is at most 11rem wide, except in
 * the composer, whose row gives it the room it has (composer.tsx). The
 * popover stays in view wherever the chip is
 * (popover-room.ts): it opens below when its full height doesn't fit above,
 * and it is never taller than the room on its side, clear of the app's
 * header; its model list gives way first. The selection applies to the next
 * message: the chat's last message decides what the composer shows when it
 * opens.
 */

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { queryClient } from "@/api/client";
import { ModelMakerMark } from "@/app/components/ModelMakerMark";
import type { ModelMaker } from "../../../shared/model-maker";
import { cn } from "@/lib/utils";
import { Box, Check, ChevronDown, Sunrise, Zap, type LucideIcon } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { usePopoverRoom } from "./popover-room";
import { MODEL_EFFORT_LABELS, type ModelEffort } from "@ricsam/r5d-api/model-efforts";
import { MODEL_SPEED_LABELS, MODEL_SPEEDS, runOptionLabels, type ModelRunOptions } from "@ricsam/r5d-api/model-options";
import { AGENT_LABELS } from "../../../shared/agent-hosts";
import { effortSummary, modelLabel } from "../../../shared/model-catalog";
import { sameConnection, type ModelSelection } from "../../../shared/model-selection";
import {
  isSignedOut,
  modelSelectionText,
  offeredModel,
  offeredModelMaker,
  providerNote,
  providerOf,
  selectionOn,
  type ModelProviderOption,
  type ModelProviders,
  type OfferedModel,
} from "./model-selection";

type Option = { key: string; provider: ModelProviderOption; model: OfferedModel; maker: ModelMaker | null };

/** Up/Down (and Left/Right), Home and End, without wrapping; null for other keys. */
function arrowIndex(event: KeyboardEvent, current: number, count: number): number | null {
  const last = count - 1;
  switch (event.key) {
    case "ArrowDown":
    case "ArrowRight":
      return Math.min(current + 1, last);
    case "ArrowUp":
    case "ArrowLeft":
      return Math.max(current - 1, 0);
    case "Home":
      return 0;
    case "End":
      return last;
    default:
      return null;
  }
}

/** "Claude Opus 4.6, efforts Low, Medium, High, Max", as the option is announced; a model that offers Daybreak says so, and an agent's that is signed out says that alone. */
function optionLabel(model: OfferedModel, scopeDefault: boolean, signedOut: boolean): string {
  const name = modelLabel(model);
  if (signedOut) return `${name}, signed out`;
  const efforts = model.efforts.length ? `efforts ${model.efforts.map((effort) => MODEL_EFFORT_LABELS[effort]).join(", ")}` : "no effort setting";
  return `${name}, ${efforts}${model.daybreak ? ", offers Daybreak" : ""}${scopeDefault ? ", the default model" : ""}`;
}

/**
 * Scrolls the model list as little as it takes to show all of `option`, with
 * its group's heading when it is the group's first model and both fit. In the
 * list's own coordinates (it is the options' offset parent), which the
 * popover's opening zoom doesn't scale.
 */
function revealOption(list: HTMLElement, option: HTMLElement) {
  const bottom = option.offsetTop + option.offsetHeight;
  const group = option.parentElement;
  const groupTop = group && group.querySelector('[role="option"]') === option ? group.offsetTop : option.offsetTop;
  const top = bottom - groupTop <= list.clientHeight ? groupTop : option.offsetTop;
  if (top < list.scrollTop) list.scrollTop = top;
  else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = Math.min(bottom - list.clientHeight, top);
}

/** The effort mark's bars, lowest first: each one's height in CSS pixels. */
const EFFORT_BARS = [3, 5, 7, 9] as const;

/**
 * The effort's mark, between the dot and the effort's name on the chip: four
 * bars filled up to the chosen effort within the model's own range (its
 * lowest effort fills one, its highest all four). Nothing for an effort the
 * model doesn't list.
 *
 * The bars are an SVG on whole pixels: 2px wide, 1px apart, each 2px
 * taller than the last, so they are evenly spaced at any zoom and sharp at
 * whole device pixel ratios, where boxes at fractional positions snapped to
 * uneven gaps. The chip stands them on its text's baseline, and at its 12px
 * text the tallest is as high as a capital.
 */
function EffortMark({ efforts, effort, className }: { efforts: readonly ModelEffort[]; effort: ModelEffort | undefined; className?: string }) {
  const index = effort ? efforts.indexOf(effort) : -1;
  if (index < 0) return null;
  const level = Math.max(1, Math.ceil(((index + 1) / efforts.length) * 4));
  return (
    <svg aria-hidden width={11} height={9} viewBox="0 0 11 9" fill="currentColor" className={cn("shrink-0", className)}>
      {EFFORT_BARS.map((height, bar) => (
        <rect
          key={bar}
          x={bar * 3}
          y={9 - height}
          width={2}
          height={height}
          rx={0.5}
          className={cn("transition-opacity duration-200 motion-reduce:transition-none", bar < level ? "opacity-100" : "opacity-25")}
        />
      ))}
    </svg>
  );
}

/** What stands before the own name of one of Your agents' models: "Claude Code · ". */
const AGENT_PREFIXES = Object.values(AGENT_LABELS).map((agent) => `${agent} · `);

/**
 * A model's name in a chip. A phone's composer has no room for all of
 * "Claude Code · Opus 5.6": there, one of Your agents' models shows its own
 * name, without the agent's. The chip's accessible name still has all of it.
 */
function ChipName({ name }: { name: string }) {
  const agent = AGENT_PREFIXES.find((prefix) => name.startsWith(prefix));
  if (!agent) return name;
  return (
    <>
      <span className="@max-[480px]/composer:hidden">{agent}</span>
      {name.slice(agent.length)}
    </>
  );
}

/** An option a chip names beside the effort, with its icon; in a narrow composer, the icon alone. */
function ChipOption({ icon: Icon, label }: { icon: LucideIcon; label: string }) {
  return (
    <span className="ml-1 flex shrink-0 items-center gap-1 self-center @max-[400px]/composer:ml-0.5">
      <Icon aria-hidden className="size-3" />
      <span className="@max-[400px]/composer:hidden">{label}</span>
    </span>
  );
}

/**
 * A model and its options as the chip shows them, and a turn's divider after
 * it: the mark of the model's maker, the model's name and "· ▂▄▆ High",
 * like the landing page's chip, then Fast and Daybreak when it runs with
 * them. Without a maker and without an effort, a
 * plain model mark leads, so the chip keeps an icon. Baseline-aligned, so the
 * effort's bars stand on the text's baseline; the marks are centred. In a
 * narrow composer (a phone's) the effort is its bars alone; the chip's
 * accessible name still says it.
 */
export function ModelChipLabel({
  maker,
  name,
  efforts,
  effort,
  speed,
  daybreak,
  nameClassName,
  className,
}: {
  maker: ModelMaker | null;
  name: string;
  efforts: readonly ModelEffort[];
  nameClassName?: string;
  className?: string;
} & ModelRunOptions) {
  return (
    <span className={cn("flex min-w-0 items-baseline gap-1", className)}>
      {maker ? <ModelMakerMark maker={maker} className="self-center" /> : !effort ? <Box aria-hidden className="size-3.5 shrink-0 self-center" /> : null}
      <span className={cn("min-w-0 truncate", nameClassName)}>
        <ChipName name={name} />
      </span>
      {effort ? (
        <span className="flex shrink-0 items-baseline gap-1">
          <span aria-hidden className="mx-px @max-[400px]/composer:hidden">
            ·
          </span>
          <EffortMark efforts={efforts} effort={effort} />
          <span className="@max-[400px]/composer:hidden">{MODEL_EFFORT_LABELS[effort]}</span>
        </span>
      ) : null}
      {speed === "fast" ? <ChipOption icon={Zap} label={MODEL_SPEED_LABELS.fast} /> : null}
      {daybreak ? <ChipOption icon={Sunrise} label="Daybreak" /> : null}
    </span>
  );
}

/**
 * One of a few values as a segmented control: a radio group whose selection
 * follows focus (arrow keys, Home, End). The default value carries a dot.
 */
function SegmentedChoice<Value extends string>({ labelledBy, values, value, defaultValue, label, title, onChoose }: {
  labelledBy: string;
  values: readonly Value[];
  value: Value | undefined;
  defaultValue?: Value;
  label: (value: Value) => string;
  title: (value: Value) => string;
  onChoose: (value: Value) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const choose = (next: Value) => {
    onChoose(next);
    ref.current?.querySelector<HTMLElement>(`[data-value="${next}"]`)?.focus();
  };
  return (
    <div
      ref={ref}
      role="radiogroup"
      aria-labelledby={labelledBy}
      onKeyDown={(event) => {
        const next = arrowIndex(event, Math.max(0, value ? values.indexOf(value) : 0), values.length);
        if (next === null) return;
        event.preventDefault();
        const chosen = values[next];
        if (chosen) choose(chosen);
      }}
      className="inline-flex max-w-full flex-wrap gap-0.5 rounded-lg bg-muted p-0.5"
    >
      {values.map((option) => {
        const checked = option === value;
        const isDefault = option === defaultValue;
        return (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={checked}
            data-value={option}
            tabIndex={checked ? 0 : -1}
            title={title(option)}
            onClick={() => choose(option)}
            className={cn(
              "relative h-7 rounded-md px-2.5 text-xs font-medium outline-none transition-[background-color,color,box-shadow] duration-150 motion-reduce:transition-none",
              "focus-visible:ring-2 focus-visible:ring-ring/60",
              checked ? "bg-background text-foreground shadow-sm ring-1 ring-border" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {label(option)}
            {isDefault ? (
              <>
                <span aria-hidden className="absolute bottom-1 left-1/2 size-[3px] -translate-x-1/2 rounded-full bg-current opacity-60" />
                <span className="sr-only">, default</span>
              </>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

export interface ModelPickerProps {
  providers: ModelProviders;
  /** The selection shown, one the providers offer (`resolveModelSelection`). */
  selection: ModelSelection;
  onSelect: (selection: ModelSelection) => void;
  /** Enter in the picker confirms the choice: the composer closes its popover. */
  onDone?: () => void;
  /** Ends the line naming the model ID and effort; null shows no line. */
  footerNote?: string | null;
  /** Why models the account has aren't offered here (`cliModelNote`), under the list; null for none. */
  note?: string | null;
  /** Caps the model list's height (it scrolls). In a flex container that caps the picker, the list gives way first. */
  listClassName?: string;
  className?: string;
}

/** The models grouped by provider, the selected model's options and what is sent. */
export function ModelPicker({ providers, selection, onSelect, onDone, footerNote = "applies to the next message", note, listClassName, className }: ModelPickerProps) {
  const id = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const provider = providerOf(providers, selection.connection);
  const model = offeredModel(provider, selection.model);
  const shown = Boolean(provider && model);
  // The selected model stays in view as the list's height changes: the composer's popover caps the
  // picker to the room on its side only once it is placed, after the model took focus and scrolled
  // into the list's full height, and again as that room changes.
  useEffect(() => {
    const list = listRef.current;
    if (!shown || !list) return;
    const observer = new ResizeObserver(() => {
      const option = list.querySelector<HTMLElement>('[role="option"][aria-selected="true"]');
      if (option) revealOption(list, option);
    });
    observer.observe(list);
    return () => observer.disconnect();
  }, [shown]);
  if (!provider || !model) return null;

  const options: Option[] = providers.providers.flatMap((candidate) =>
    candidate.models.map((offered) => ({
      key: `${candidate.connection.provider}:${candidate.connection.connectionId}:${offered.modelId}`,
      provider: candidate,
      model: offered,
      maker: offeredModelMaker(candidate, offered),
    })),
  );
  // Once any model has a mark, the others keep its space, so the names line up.
  const marked = options.some((option) => option.maker);
  const optionId = (option: Option) => `${id}-option-${options.indexOf(option)}`;
  const isSelected = (option: Option) => sameConnection(option.provider.connection, selection.connection) && option.model.modelId === selection.model;
  // What a message that names no model runs on.
  const isScopeDefault = (option: Option) => sameConnection(option.provider.connection, providers.defaultSelection?.connection) && option.model.modelId === providers.defaultSelection?.model;
  const selectedIndex = Math.max(0, options.findIndex(isSelected));
  const { effort, daybreak } = selection;
  const fast = model.speeds?.find((offered) => offered.speed === "fast");

  // A new model keeps the current options it accepts, else runs at its defaults.
  const chooseModel = (index: number) => {
    const option = options[index];
    if (!option) return;
    onSelect(selectionOn(option.provider, option.model, selection));
    document.getElementById(optionId(option))?.focus();
  };
  const chooseOptions = (options: ModelRunOptions) => onSelect(selectionOn(provider, model, { ...selection, ...options }));

  const onListKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    // Space chooses the focused model, which focus already chose.
    if (event.key === " ") {
      event.preventDefault();
      return;
    }
    const next = arrowIndex(event, selectedIndex, options.length);
    if (next === null) return;
    event.preventDefault();
    chooseModel(next);
  };

  return (
    <div
      className={cn("flex min-w-0 flex-col gap-2.5", className)}
      onKeyDown={(event) => {
        if (event.key !== "Enter" || !onDone) return;
        event.preventDefault();
        onDone();
      }}
    >
      <div
        ref={listRef}
        role="listbox"
        aria-label="Model"
        aria-describedby={note ? `${id}-note` : undefined}
        onKeyDown={onListKeyDown}
        className={cn("relative -mx-0.5 grid gap-2 overflow-y-auto overscroll-contain px-0.5", listClassName)}
      >
        {providers.providers.map((group) => {
          const groupOptions = options.filter((option) => option.provider === group);
          const note = providerNote(group);
          return (
            <div key={`${group.connection.provider}:${group.connection.connectionId}`} role="group" aria-label={note ? `${group.name}, ${note.spoken}` : group.name} className="grid gap-px">
              {/* The name keeps most of the line; what the connection is takes the rest, cut short when it is long (a list of computers). */}
              <p aria-hidden className="flex min-w-0 items-baseline gap-1.5 px-2 pb-1 pt-0.5 text-[11px] font-semibold text-muted-foreground">
                <span className="min-w-0 max-w-[70%] shrink-0 truncate text-foreground/75">{group.name}</span>
                {note ? (
                  <span title={note.text} className="min-w-0 truncate font-normal">
                    {note.text}
                  </span>
                ) : null}
              </p>
              {groupOptions.map((option) => {
                const selected = isSelected(option);
                const scopeDefault = isScopeDefault(option);
                const signedOut = isSignedOut(providers, group, option.model.modelId);
                return (
                  <div
                    key={option.key}
                    id={optionId(option)}
                    role="option"
                    aria-selected={selected}
                    aria-label={optionLabel(option.model, scopeDefault, signedOut)}
                    tabIndex={selected ? 0 : -1}
                    title={option.model.description ? `${option.model.modelId}: ${option.model.description}` : option.model.modelId}
                    onClick={() => chooseModel(options.indexOf(option))}
                    className={cn(
                      "grid min-h-8 cursor-pointer content-center gap-px rounded-md px-2 py-1 text-xs outline-none transition-colors",
                      "focus-visible:ring-2 focus-visible:ring-ring/60",
                      selected ? "bg-muted" : "hover:bg-muted/60",
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      {marked ? <ModelMakerMark maker={option.maker} reserve /> : null}
                      <span className="min-w-0 flex-1 truncate font-medium">{modelLabel(option.model)}</span>
                      {scopeDefault ? (
                        <span aria-hidden className="shrink-0 rounded-sm border border-border/80 px-1 text-[10px] leading-4 text-muted-foreground">
                          default
                        </span>
                      ) : null}
                      {option.model.daybreak ? (
                        <span aria-hidden title="Offers Daybreak" className="shrink-0 text-muted-foreground">
                          <Sunrise className="size-3.5" />
                        </span>
                      ) : null}
                      <span className="shrink-0 text-[11px] text-muted-foreground">{signedOut ? "Signed out" : effortSummary(option.model.efforts)}</span>
                      <Check aria-hidden className={cn("h-3.5 w-3.5 shrink-0 text-primary", !selected && "invisible")} />
                    </span>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>

      {/* Why the agents this conversation can't run on aren't listed. */}
      {note ? (
        <p id={`${id}-note`} className="min-w-0 shrink-0 px-1 text-[11px] leading-snug text-muted-foreground [overflow-wrap:anywhere]">
          {note}
        </p>
      ) : null}

      <div className="grid gap-2 border-t px-1 pt-2.5">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1.5">
          <span id={`${id}-effort`} className="min-w-10 text-xs font-semibold text-muted-foreground">
            Effort
          </span>
          {model.efforts.length ? (
            <SegmentedChoice
              labelledBy={`${id}-effort`}
              values={model.efforts}
              value={effort}
              defaultValue={model.defaultEffort}
              label={(value) => MODEL_EFFORT_LABELS[value]}
              title={(value) => (value === model.defaultEffort ? `${MODEL_EFFORT_LABELS[value]}: this model's default` : MODEL_EFFORT_LABELS[value])}
              onChoose={(value) => chooseOptions({ effort: value })}
            />
          ) : (
            <p className="text-xs text-muted-foreground">This model takes no effort setting.</p>
          )}
        </div>
        {fast || model.daybreak ? (
          <div className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-2">
            {fast ? (
              <div className="flex items-center gap-x-2.5">
                <span id={`${id}-speed`} className="min-w-10 text-xs font-semibold text-muted-foreground">
                  Speed
                </span>
                <SegmentedChoice
                  labelledBy={`${id}-speed`}
                  values={MODEL_SPEEDS}
                  value={selection.speed ?? "standard"}
                  label={(value) => MODEL_SPEED_LABELS[value]}
                  title={(value) => (value === "fast" && fast.description ? fast.description : MODEL_SPEED_LABELS[value])}
                  onChoose={(value) => chooseOptions({ speed: value })}
                />
              </div>
            ) : null}
            {model.daybreak ? (
              <label
                title={model.daybreak === "always" ? "OpenAI keeps Daybreak on for your ChatGPT account" : "Fewer refusals in authorized security work, for accounts OpenAI approved"}
                className={cn("flex items-center gap-x-2.5 text-xs font-semibold text-muted-foreground", model.daybreak === "choice" && "cursor-pointer")}
              >
                Daybreak
                <Switch
                  checked={model.daybreak === "always" || daybreak === true}
                  disabled={model.daybreak === "always"}
                  onCheckedChange={(checked) => chooseOptions({ daybreak: checked })}
                />
              </label>
            ) : null}
          </div>
        ) : null}
      </div>

      {footerNote !== null ? (
        <p className="min-w-0 px-1 text-[11px] text-muted-foreground [overflow-wrap:anywhere]">
          <code className="font-mono text-[11px] text-foreground/80">{model.modelId}</code>
          {effort ? (
            <>
              {" "}
              · effort <code className="font-mono text-[11px] text-foreground/80">{effort}</code>
            </>
          ) : null}
          {footerNote ? ` · ${footerNote}` : null}
        </p>
      ) : null}
    </div>
  );
}

interface ModelSelectorProps {
  providers: ModelProviders;
  /** The selection shown and sent (`resolveModelSelection`). */
  selection: ModelSelection;
  onSelect: (selection: ModelSelection) => void;
  disabled?: boolean;
  /** Where the popover opens: above the composer, below a field elsewhere. */
  side?: "top" | "bottom";
  /** What the chip is for, read before its model ("Model" in the composer). */
  label?: string;
  /** What the popover chooses, as it is announced; the composer's choice is for the next message. */
  popoverLabel?: string;
  /** Ends the picker's last line; null shows none. */
  footerNote?: string | null;
  /** Why models the account has aren't offered here, under the picker's list (`cliModelNote`); null for none. */
  note?: string | null;
  className?: string;
  /** The model name's class: at most 11rem wide unless it says otherwise (the composer's row sizes it, `max-w-none`). */
  nameClassName?: string;
}

/** The composer's model chip and its picker popover. */
export function ModelSelector({
  providers,
  selection,
  onSelect,
  disabled,
  side = "top",
  label = "Model",
  popoverLabel = "Model and effort for the next message",
  footerNote = "applies to the next message",
  note,
  className,
  nameClassName,
}: ModelSelectorProps) {
  const [open, setOpen] = useState(false);
  // What's on offer changes where this page doesn't see it: a computer connected as an agent host or forgotten (Your
  // agents), a connection changed in another tab. The change feed reads the models again when it does (its
  // `modelProviders` family), with the picker open too, and so does opening the picker, for a page whose feed is down
  // (`getModelProviders`, each project's and branch's). The list updates in place when they arrive.
  const openPicker = (next: boolean) => {
    setOpen(next);
    if (next) void queryClient.invalidateQueries({ queryKey: ["getModelProviders"] });
  };
  const contentRef = useRef<HTMLDivElement>(null);
  const room = usePopoverRoom(open);
  const provider = providerOf(providers, selection.connection);
  const model = offeredModel(provider, selection.model);
  if (!provider || !model) return null;
  const effort = selection.effort;
  const name = modelLabel(model);
  const text = modelSelectionText(providers, selection);
  const maker = offeredModelMaker(provider, model);

  return (
    <Popover open={open} onOpenChange={openPicker}>
      <PopoverTrigger asChild ref={room.anchorRef}>
        <button
          type="button"
          disabled={disabled}
          aria-label={`${label}: ${text}. Choose the ${popoverLabel.charAt(0).toLowerCase()}${popoverLabel.slice(1)}`}
          title={[provider.name, model.modelId, ...(effort ? [`effort ${effort}`] : []), ...runOptionLabels(selection)].join(" · ")}
          className={cn(
            "inline-flex min-w-0 shrink items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 transition-colors cursor-pointer",
            "text-xs font-medium text-muted-foreground hover:bg-muted/50 hover:text-foreground data-[state=open]:bg-muted/60 data-[state=open]:text-foreground",
            disabled && "cursor-not-allowed opacity-50",
            className,
          )}
        >
          <ModelChipLabel maker={maker} name={name} efforts={model.efforts} effort={effort} speed={selection.speed} daybreak={selection.daybreak} nameClassName={cn("max-w-44 text-foreground/80", nameClassName)} />
          <ChevronDown aria-hidden className="h-3 w-3 shrink-0 opacity-50 @max-[400px]/composer:hidden" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        ref={contentRef}
        align="start"
        side={side}
        sideOffset={6}
        collisionPadding={room.collisionPadding}
        aria-label={popoverLabel}
        // Never taller than the room on its side (popover-room.ts): the list gives way down to its
        // heading and first model, and below that the whole picker scrolls.
        className="flex max-h-[var(--radix-popover-content-available-height)] w-[min(25rem,calc(100vw-1rem))] flex-col overflow-y-auto p-2.5"
        onOpenAutoFocus={(event) => {
          // The selected model takes focus, so the arrow keys work at once.
          event.preventDefault();
          contentRef.current?.querySelector<HTMLElement>('[role="option"][aria-selected="true"]')?.focus();
        }}
      >
        <ModelPicker
          providers={providers}
          selection={selection}
          onSelect={onSelect}
          onDone={() => setOpen(false)}
          footerNote={footerNote}
          note={note}
          className="min-h-0"
          listClassName="max-h-[min(19rem,42svh)] min-h-13"
        />
      </PopoverContent>
    </Popover>
  );
}
