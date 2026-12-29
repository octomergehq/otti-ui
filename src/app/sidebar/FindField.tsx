/**
 * The field that finds something by its name in the list under it: the sidebar's chats and projects (ChatsHead.tsx), All
 * projects, the user's teams, Settings' pages. `/` puts the focus in it while its list shows (`useFindKey`); Down goes into
 * the list, and Up from the list's first row comes back (`upToField`); Escape clears what is typed, and with nothing typed
 * goes on (the phone's sidebar gives way to the page). What Enter does is the list's own.
 */
import { useEffect, type KeyboardEvent, type RefObject } from "react";
import { LoaderCircle, Search, X } from "lucide-react";
import { OWN_KEYS } from "@/app/chat/chat-sidebar/shortcuts";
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

export function FindField({
  field,
  list,
  listId,
  value,
  onValue,
  onEnter,
  placeholder,
  label,
  maxLength,
  enterKeyHint = "go",
  busy = false,
  className,
}: {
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
  className?: string;
}) {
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
      if (!value) return field.current?.blur();
      event.preventDefault();
      onValue("");
    }
  };
  const Icon = busy ? LoaderCircle : Search;
  return (
    <div
      className={cn(
        // Only the border and the ring follow the focus with a transition: a background that did would pass through
        // grey for a moment when the theme changes.
        "@container flex h-[34px] min-w-0 flex-1 items-center gap-1.5 rounded-[7px] border bg-background px-2.5 transition-[border-color,box-shadow] max-md:h-11",
        "focus-within:border-cyan-600/60 focus-within:ring-[3px] focus-within:ring-cyan-600/15 dark:focus-within:border-cyan-400/60 dark:focus-within:ring-cyan-400/15",
        value ? "border-cyan-600/60 dark:border-cyan-400/60" : "border-border",
        className,
      )}
    >
      <Icon className={cn("size-3.5 shrink-0 text-muted-foreground", busy && "animate-spin")} aria-hidden="true" />
      <input
        ref={field}
        type="text"
        role="searchbox"
        value={value}
        onChange={(event) => onValue(event.target.value)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        maxLength={maxLength}
        aria-label={label}
        aria-controls={listId}
        aria-keyshortcuts="/"
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint={enterKeyHint}
        className="h-full min-w-0 flex-1 bg-transparent text-base text-ellipsis text-foreground outline-none placeholder:text-muted-foreground md:text-[11.5px]"
      />
      {value ? (
        <button
          type="button"
          aria-label="Clear"
          title="Clear (Escape)"
          onClick={() => {
            onValue("");
            field.current?.focus();
          }}
          className="-mr-1 flex size-5 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 max-md:size-7"
        >
          <X className="size-3.5" aria-hidden="true" />
        </button>
      ) : (
        // In a narrow sidebar its room is the placeholder's.
        <kbd aria-hidden="true" className="hidden h-3.5 shrink-0 items-center rounded border border-border px-1 font-sans text-[10px] leading-none text-muted-foreground md:inline-flex @max-[10rem]:hidden">
          /
        </kbd>
      )}
    </div>
  );
}
