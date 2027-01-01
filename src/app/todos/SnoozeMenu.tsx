/** Until when to put something away that the user has to do: this evening, tomorrow, Monday or a date of their own. */
import { useRef, useState, type RefObject } from "react";
import { Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MenuCaption, MenuItem, RowMenu, useRowMenu } from "@/app/sidebar/menu";
import { markdownPlainText } from "../../../shared/markdown-text";
import { SNOOZE_MAX_DAYS, type TodoEntry } from "../../../shared/user-todos";
import { backWords, clockTime, localInput, snoozeTimes } from "./times";
import { snoozeTodo } from "./todos";

/** Opens the menu of the clock in an entry's row, as a tap on it does. */
export const openSnooze = (row: HTMLElement) => row.querySelector<HTMLElement>("[data-snooze]")?.click();

/** The clock of an entry, with its menu. `row`: what takes the focus back once the menu closes. */
export function SnoozeButton({ entry, row, className }: { entry: TodoEntry; row: RefObject<HTMLElement | null>; className: string }) {
  const menu = useRowMenu(row);
  const [picking, setPicking] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const now = new Date();
  const button = (
    <button
      type="button"
      data-snooze=""
      aria-label={`Snooze “${markdownPlainText(entry.text)}”`}
      aria-haspopup="menu"
      title={entry.snoozedUntil ? `Snoozed ${backWords(entry.snoozedUntil, now)}` : "Snooze"}
      onClick={menu.mounted ? undefined : () => menu.onOpenChange(true)}
      className={className}
    >
      <Clock />
    </button>
  );
  if (!menu.mounted) return button;
  const until = (at: Date) => {
    menu.onOpenChange(false);
    snoozeTodo(entry, at);
  };
  const pick = () => {
    const input = field.current;
    if (!input) return;
    const at = new Date(input.value);
    // The menu may have been open for a while: what was still to come then can be over.
    if (at.getTime() <= Date.now()) input.setCustomValidity("Choose a time that is still to come.");
    if (input.reportValidity()) until(at);
  };
  return (
    <RowMenu
      open={menu.open}
      onOpenChange={(open) => {
        if (!open) setPicking(false);
        menu.onOpenChange(open);
      }}
      label="Snooze until"
      contentClassName="w-56"
      trigger={button}
    >
      <MenuCaption>Snooze until</MenuCaption>
      {snoozeTimes(now).map(({ label, at }) => (
        <MenuItem key={label} onSelect={() => until(at)}>
          <span className="flex items-baseline gap-3">
            <span className="min-w-0 flex-1">{label}</span>
            <span className="text-xs text-muted-foreground tabular-nums">{clockTime(at)}</span>
          </span>
        </MenuItem>
      ))}
      {picking ? (
        // Its keys are the field's own, not the menu's.
        <form
          className="flex flex-col gap-2 p-2"
          onKeyDown={(event) => event.key !== "Escape" && event.stopPropagation()}
          onSubmit={(event) => {
            event.preventDefault();
            pick();
          }}
        >
          <Input ref={field} type="datetime-local" required autoFocus aria-label="Date and time" min={localInput(new Date(now.getTime() + 60_000))} max={localInput(new Date(now.getTime() + SNOOZE_MAX_DAYS * 86_400_000))} onInput={(event) => event.currentTarget.setCustomValidity("")} defaultValue={localInput(snoozeTimes(now).find(({ label }) => label === "Tomorrow")!.at)} className="h-8 text-xs max-md:h-11 max-md:text-base" />
          <Button type="submit" size="sm">
            Snooze
          </Button>
        </form>
      ) : (
        <MenuItem stay onSelect={() => setPicking(true)}>
          Pick a date…
        </MenuItem>
      )}
    </RowMenu>
  );
}
