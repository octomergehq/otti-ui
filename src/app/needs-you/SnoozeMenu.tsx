/** Until when to snooze a chat: this evening, tomorrow, Monday or a date of the user's own. */
import { useRef, useState, type ReactNode } from "react";
import { Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MenuCaption, MenuItem, MenuSub, RowMenu } from "@/app/sidebar/menu";
import { SNOOZE_MAX_DAYS } from "../../../shared/chat-flags";
import { clockTime, localInput, snoozeTimes } from "./times";

/** One of them: in a menu on a touch screen it has a finger's height, as in a sheet. */
const TIME = "touch:min-h-10";

/** The times, in a menu. */
function SnoozeTimes({ onChoose }: { onChoose: (until: Date) => void }) {
  const [picking, setPicking] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const now = new Date();
  const pick = () => {
    const input = field.current;
    if (!input) return;
    const at = new Date(input.value);
    // The menu may have been open for a while: what was still to come then can be over.
    if (at.getTime() <= Date.now()) input.setCustomValidity("Choose a time that is still to come.");
    if (input.reportValidity()) onChoose(at);
  };
  return (
    <>
      {snoozeTimes(now).map(({ label, at }) => (
        <MenuItem key={label} onSelect={() => onChoose(at)} className={TIME}>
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
        <MenuItem stay onSelect={() => setPicking(true)} className={TIME}>
          Pick a date…
        </MenuItem>
      )}
    </>
  );
}

/** They stand in the menu of something else. `onDone`: the menu closes, also where a date was picked. */
export function SnoozeSub({ onSnooze, onDone }: { onSnooze: (until: Date) => void; onDone: () => void }) {
  return (
    <MenuSub icon={<Clock />} label="Snooze" contentClassName="w-56">
      <SnoozeTimes
        onChoose={(until) => {
          onDone();
          onSnooze(until);
        }}
      />
    </MenuSub>
  );
}

/** A menu of their own, on `trigger`. `sheet`: as `RowMenu` has it. */
export function SnoozeMenu({ open, onOpenChange, trigger, onSnooze, side, sheet }: { open: boolean; onOpenChange: (open: boolean) => void; trigger: ReactNode; onSnooze: (until: Date) => void; side?: "top"; sheet?: false }) {
  return (
    <RowMenu open={open} onOpenChange={onOpenChange} label="Snooze until" side={side} sheet={sheet} focusBack="keyboard" contentClassName="w-56" trigger={trigger}>
      <MenuCaption>Snooze until</MenuCaption>
      <SnoozeTimes
        onChoose={(until) => {
          onOpenChange(false);
          onSnooze(until);
        }}
      />
    </RowMenu>
  );
}
