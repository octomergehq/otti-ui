import { Check, ChevronDown, Loader2, Plus, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/** One choice of a picker: its value, its label, what stands before it in the picker's icon's place, here and in the
 * trigger while it is chosen (`glyph`: a project's own icon), and what it shows on the right (`detail`: a branch's review
 * and when it was last active, a team's project's team). `reason` makes it one that can't be chosen, and says why. The
 * query finds it by its label or `keywords`. */
export type TargetChoice = { value: string; label: string; glyph?: ReactNode; detail?: ReactNode; description?: ReactNode; reason?: string | null; keywords?: string };
/** A group after the picker's own choices, which its owner filters (the remote's branches, found on the server as
 * the query changes), with a line in place of its choices while they load or can't be read (`status`). */
export type TargetChoiceGroup = { heading: string; choices: TargetChoice[]; status?: ReactNode; icon?: LucideIcon };
/** A choice before the picker's own, without their heading (the project menu's No project), with an icon of its own,
 * which the trigger shows too while it is selected. */
export type LeadingTargetChoice = TargetChoice & { icon: LucideIcon };

/** Search filters the activity-ordered inventory without cmdk re-ranking it. `groups` follow it, as their owner found
 * them for the query (`onQueryChange`): typing searches them too; `leading` choices come before it. Under the list, an
 * action (`onCreate`: a new branch; `onNewProject`: the New project page) stays in view while the list scrolls. */
export function NewChatTargetPicker({
  label, icon: Icon, value, placeholder, choices, leading, disabled, onSelect, onCreate, onNewProject, triggerRef, onOpenChange, suggestedBranchName, heading, groups, onQueryChange, searchPlaceholder,
}: {
  label: "Project" | "Branch";
  icon: LucideIcon;
  value: string;
  placeholder: string;
  choices: Array<TargetChoice>;
  leading?: Array<LeadingTargetChoice>;
  disabled: boolean;
  onSelect: (value: string) => void;
  onCreate?: (name: string) => void;
  /** The project menu's New project: a button under the list that closes the menu and opens that page. */
  onNewProject?: () => void;
  triggerRef?: Ref<HTMLButtonElement>;
  onOpenChange?: (open: boolean) => void;
  /** The new branch the menu offers: one named after the draft's opening words. */
  suggestedBranchName?: string;
  /** The heading of the picker's own choices: “Recent activity” unless given (“In <the product's name>” beside the
   * remote's). */
  heading?: string;
  groups?: TargetChoiceGroup[];
  onQueryChange?: (query: string) => void;
  searchPlaceholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  // Set when the menu closes for its footer action, whose dialog or page takes the focus itself: the trigger doesn't.
  const actionTakesFocus = useRef(false);
  const searchInput = useRef<HTMLInputElement>(null);
  const changeOpen = (next: boolean) => { setOpen(next); onOpenChange?.(next); };
  const changeQuery = (next: string) => { setQuery(next); onQueryChange?.(next); };
  const allChoices = [...(leading ?? []), ...choices, ...(groups ?? []).flatMap((group) => group.choices)];
  const selected = allChoices.find((choice) => choice.value === value);
  // A leading choice selected shows its own icon in the trigger (No project's).
  const TriggerIcon = leading?.find((choice) => choice.value === value)?.icon ?? Icon;
  const noun = label.toLowerCase();
  const plural = label === "Branch" ? "branches" : "projects";
  const needle = query.trim().toLowerCase();
  const matches = (choice: TargetChoice) => `${choice.label} ${choice.keywords ?? ""}`.toLowerCase().includes(needle);
  const filtered = choices.filter(matches);
  const shownLeading = (leading ?? []).filter(matches);
  const shownGroups = (groups ?? []).filter((group) => group.choices.length || group.status);

  useEffect(() => { if (disabled) { setOpen(false); onOpenChange?.(false); } }, [disabled, onOpenChange]);

  // The action under the list, outside its scroll (the branch menu's New branch dialog, the project menu's New project
  // page): not a choice, so the list's keys don't reach it; Tab does.
  const footerAction = (text: string, run: () => void) => (
    <div className="shrink-0 border-t p-1">
      <Button
        variant="ghost"
        className="min-h-11 h-auto w-full justify-start gap-2 whitespace-normal px-2 py-2 text-left font-normal"
        onClick={() => { actionTakesFocus.current = true; changeOpen(false); run(); }}
      >
        <Plus aria-hidden="true" className="size-4" />
        <span className="min-w-0 break-words">{text}</span>
      </Button>
    </div>
  );

  const item = (choice: TargetChoice, ItemIcon: LucideIcon) => (
    <CommandItem
      key={choice.value}
      value={choice.value}
      disabled={!!choice.reason}
      onSelect={() => { if (choice.reason) return; onSelect(choice.value); changeOpen(false); }}
      className="min-h-11 gap-2 py-2"
    >
      {choice.glyph ?? <ItemIcon aria-hidden="true" className="size-4 shrink-0" />}
      <span className="min-w-0 flex-1">
        <span className="block break-all">{choice.label}</span>
        {choice.reason || choice.description ? <span className="block text-xs text-muted-foreground">{choice.reason ?? choice.description}</span> : null}
      </span>
      {choice.detail ? <span className="shrink-0 text-xs text-muted-foreground">{choice.detail}</span> : null}
      {choice.value === value && <><span className="sr-only">Selected</span><Check aria-hidden="true" className="size-4 shrink-0" /></>}
    </CommandItem>
  );

  return (
    <Popover open={open} onOpenChange={(next) => {
      changeOpen(next);
      if (next) { changeQuery(""); actionTakesFocus.current = false; }
    }}>
      <PopoverTrigger asChild>
        <Button
          ref={triggerRef}
          variant="ghost"
          disabled={disabled}
          aria-label={`${label}: ${selected?.label ?? placeholder}`}
          className="h-11 min-w-0 max-w-full justify-start gap-2 px-2 text-base font-normal"
        >
          {selected?.glyph ?? <TriggerIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />}
          <span className="truncate">{selected?.label ?? placeholder}</span>
          <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        collisionPadding={12}
        aria-label={`Choose ${noun}`}
        className="flex max-h-[var(--radix-popover-content-available-height)] w-[min(26rem,calc(100vw-1.5rem))] flex-col overflow-hidden p-0"
        onOpenAutoFocus={(event) => { event.preventDefault(); searchInput.current?.focus(); }}
        onCloseAutoFocus={(event) => { if (actionTakesFocus.current) event.preventDefault(); }}
      >
        <Command shouldFilter={false} className="min-h-0">
          <CommandInput ref={searchInput} aria-label={`Search ${plural}`} placeholder={searchPlaceholder ?? `Search ${plural}…`} value={query} onValueChange={changeQuery} />
          <CommandList aria-label={`${label} choices by recent activity`} className="min-h-0 max-h-80">
            <CommandEmpty>{allChoices.length ? `No ${plural} match your search.` : `No ${plural} available.`}</CommandEmpty>
            {shownLeading.length ? <CommandGroup>{shownLeading.map((choice) => item(choice, choice.icon))}</CommandGroup> : null}
            <CommandGroup heading={filtered.length ? (heading ?? "Recent activity") : undefined}>
              {filtered.map((choice) => item(choice, Icon))}
            </CommandGroup>
            {shownGroups.map((group) => (
              <CommandGroup key={group.heading} heading={group.heading}>
                {group.choices.map((choice) => item(choice, group.icon ?? Icon))}
                {!group.choices.length && group.status ? (
                  <div role="status" className="flex items-center gap-2 px-2 py-2 text-xs text-muted-foreground">
                    {group.status}
                  </div>
                ) : null}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
        {onCreate && footerAction(
          suggestedBranchName ? `New branch (${suggestedBranchName})` : "Create new branch…",
          () => onCreate(suggestedBranchName ?? query.trim()),
        )}
        {onNewProject && footerAction("New project", onNewProject)}
      </PopoverContent>
    </Popover>
  );
}

/** A group's line while its choices load. */
export function LoadingLine({ children }: { children: ReactNode }) {
  return (
    <>
      <Loader2 aria-hidden="true" className="size-3.5 animate-spin" />
      {children}
    </>
  );
}
