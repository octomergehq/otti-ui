/**
 * The field that finds something by its name in the list under it: the sidebar's chats and projects (ChatsHead.tsx), All
 * projects, the user's teams, Settings' pages. `/` puts the focus in it while its list shows (`useFindKey`); Down goes into
 * the list, and Up from the list's first row comes back (`upToField`); Escape clears what is typed. What Enter does is the
 * list's own.
 *
 * On a phone it is an icon at the end of its tab's title bar until it has the focus, so that the list starts under the title
 * (`folds`). It opens over the bar, which stays as tall, and stays open while a name is typed in it; × closes it, and so does
 * Escape once it is empty.
 */
import { useEffect, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { LoaderCircle, Search, X } from "lucide-react";
import { OWN_KEYS } from "@/app/chat/chat-sidebar/shortcuts";
import { PhoneSidebarHead, type SidebarTab } from "@/app/components/SidebarTabs";
import { useSidebarLayout } from "@/app/components/use-sidebar-layout";
import { cn } from "@/lib/utils";

type Field = RefObject<HTMLInputElement | null>;
type List = RefObject<HTMLElement | null>;

/** An element that takes text, where `/` is typed rather than a way to the field. */
function takesText(element: HTMLElement): boolean {
  if (element.isContentEditable) return true;
  if (element.matches("textarea, select, [role=textbox], [role=combobox], [role=searchbox]")) return true;
  return element.matches("input") && !element.matches("[type=checkbox], [type=radio], [type=button], [type=submit], [type=reset], [type=range], [type=color], [type=file]");
}

/** Where `/` is someone else's: a dialog, menu or list over the page (other than the phone's sidebar itself), a terminal, the
 * code editor. */
const ELSEWHERE = `[role=dialog], [role=alertdialog], [role=menu], [role=listbox], ${OWN_KEYS}`;

/** `/` puts the focus in the field while its list shows (`active`), unless the focus is where text is typed or in an overlay. */
export function useFindKey(field: Field, active: boolean) {
  useEffect(() => {
    if (!active) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "/" || event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.isComposing) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target && (takesText(target) || target.closest(ELSEWHERE))) return;
      event.preventDefault();
      field.current?.focus();
      field.current?.select();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [field, active]);
}

const firstRow = (list: List) => list.current?.querySelector<HTMLElement>("[data-list-row]") ?? null;

/** Up from the list's first row goes back to the field; whether it did. */
export function upToField(event: KeyboardEvent<HTMLElement>, field: Field, list: List): boolean {
  if (event.key !== "ArrowUp" || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.target !== firstRow(list)) return false;
  event.preventDefault();
  field.current?.focus();
  return true;
}

type FindFieldProps = {
  field: Field;
  list: List;
  /** The ID of the list's element. */
  listId: string;
  value: string;
  onValue: (value: string) => void;
  onEnter: () => void;
  placeholder: string;
  /** Its accessible name. */
  label: string;
  maxLength?: number;
  /** What a phone's keyboard calls its Enter. */
  enterKeyHint?: "go" | "search";
  /** The list's rows for what is typed are on their way. */
  busy?: boolean;
  /** In a phone's title bar (`PhoneSidebarHead`): it is its icon, and opens over the bar while it has the focus or a name. */
  folds?: boolean;
  className?: string;
};

export function FindField({ field, list, listId, value, onValue, onEnter, placeholder, label, maxLength, enterKeyHint = "go", busy = false, folds = false, className }: FindFieldProps) {
  const [focused, setFocused] = useState(false);
  const open = !folds || focused || value !== "";
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter") {
      event.preventDefault();
      onEnter();
    } else if (event.key === "ArrowDown") {
      const row = firstRow(list);
      if (!row) return;
      event.preventDefault();
      row.focus();
    } else if (event.key === "Escape") {
      if (value || folds) event.preventDefault();
      if (value) onValue("");
      else field.current?.blur();
    }
  };
  const Icon = busy && open ? LoaderCircle : Search;
  return (
    <div
      data-find={folds ? (open ? "open" : "folded") : undefined}
      onFocus={folds ? () => setFocused(true) : undefined}
      onBlur={folds ? (event) => !event.currentTarget.contains(event.relatedTarget) && setFocused(false) : undefined}
      className={cn(
        "@container flex min-w-0 items-center gap-1.5 border px-2.5",
        // Only the border and the ring follow the focus with a transition, and a folded field's place: a background that did
        // would pass through grey for a moment when the theme changes.
        folds
          ? "absolute inset-y-1 transition-[left,right,border-color,box-shadow] duration-200 ease-out"
          : "h-[34px] flex-1 rounded-[7px] bg-background transition-[border-color,box-shadow]",
        // It opens towards the bar's start, a little past the title there and short of its own place at the end.
        folds && (open ? "right-1 -left-1 rounded-[7px] bg-background" : "right-0 left-[calc(100%-2.5rem)] rounded-full hover:bg-muted"),
        open && "focus-within:border-cyan-600/60 focus-within:ring-[3px] focus-within:ring-cyan-600/15 dark:focus-within:border-cyan-400/60 dark:focus-within:ring-cyan-400/15",
        value ? "border-cyan-600/60 dark:border-cyan-400/60" : open ? "border-border" : "border-transparent",
        className,
      )}
    >
      <Icon className={cn("shrink-0 text-muted-foreground", open ? "size-3.5" : "size-5", busy && open && "animate-spin")} aria-hidden="true" />
      <input
        ref={field}
        type="text"
        role="searchbox"
        value={value}
        onChange={(event) => onValue(event.target.value)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        title={open ? undefined : placeholder}
        maxLength={maxLength}
        aria-label={label}
        aria-controls={listId}
        aria-keyshortcuts="/"
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint={enterKeyHint}
        className={cn(
          "h-full min-w-0 flex-1 bg-transparent text-base text-ellipsis text-foreground outline-none placeholder:text-muted-foreground md:text-[11.5px]",
          // Folded, it lies unseen over its icon: a tap there is a tap in it, which brings a phone's keyboard up.
          !open && "absolute inset-0 w-full cursor-pointer opacity-0",
        )}
      />
      {folds && open ? (
        // Where its icon was. The press leaves the focus where it is, or an empty field would fold under it.
        <button
          type="button"
          aria-label="Close search"
          onMouseDown={(event) => event.preventDefault()}
          onClick={(event) => {
            onValue("");
            // Whichever of the two has the focus: the keyboard's is on the button.
            event.currentTarget.blur();
            field.current?.blur();
          }}
          className="-mr-2 flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-[5px] text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      ) : value ? (
        <button
          type="button"
          aria-label="Clear"
          title="Clear (Escape)"
          onClick={() => {
            onValue("");
            field.current?.focus();
          }}
          className="-mr-1 flex size-5 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
        >
          <X className="size-3.5" aria-hidden="true" />
        </button>
      ) : folds ? null : (
        // In a narrow sidebar its room is the placeholder's.
        <kbd aria-hidden="true" className="inline-flex h-3.5 shrink-0 items-center rounded border border-border px-1 font-sans text-[10px] leading-none text-muted-foreground @max-[10rem]:hidden">
          /
        </kbd>
      )}
    </div>
  );
}

/** The head of a list that things are found in by their name: on a wide window a line over it, with the field and what
 * stands beside it (`children`); on a phone the tab's title bar. */
export function FindHead({ tab, children, ...find }: { tab: SidebarTab; children?: ReactNode } & FindFieldProps) {
  if (useSidebarLayout() === "phone")
    return (
      <PhoneSidebarHead tab={tab} find={<FindField {...find} folds />}>
        {children}
      </PhoneSidebarHead>
    );
  return (
    <div className="shrink-0 border-b border-border px-3 py-3">
      <div className="flex min-w-0 items-center gap-2">
        <FindField {...find} />
        {children}
      </div>
    </div>
  );
}
