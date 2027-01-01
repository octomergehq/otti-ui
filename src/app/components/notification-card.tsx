/**
 * The cards of Settings → Notifications, one for each place that hears of the chats: the email and every phone. They look
 * and work alike: a switch for everything at the top, and under it one for each kind, in the same words and order. While
 * the switch at the top is off, the ones under it show off too and can't be used; they keep what they were for when it is
 * on again.
 */
import { createContext, useContext, useId, type ReactNode } from "react";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { TOUCH_SWITCH } from "@/app/settings/settings-ui";

/** What people are told about, as every card names it. */
export const NOTIFICATION_KINDS = {
  question: "When an agent asks me something",
  message: "When an agent sends me a notification",
  /** The same where a flagged chat is told of too: on phones and computers. */
  messageOrFlag: "When an agent flags a chat or sends me a notification",
  finished: "When a task finishes",
  stopped: "When a chat stops unexpectedly",
  shared: "When someone shares a chat with me",
} as const;

type CardState = { on: boolean; busy: boolean };
const CardContext = createContext<CardState>({ on: true, busy: false });

export function NotificationCard({
  icon,
  title,
  menu,
  note,
  on,
  busy,
  onChange,
  children,
}: CardState & {
  icon?: ReactNode;
  title: ReactNode;
  /** The card's own menu, before its switch. */
  menu?: ReactNode;
  /** Why nothing arrives there now, though it is on. */
  note?: ReactNode;
  onChange: (on: boolean) => void;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div className="min-w-0 rounded-lg border bg-card">
      <div className="flex min-w-0 items-center gap-3 p-4">
        {icon}
        <Label htmlFor={id} className="min-w-0 flex-1 text-sm leading-5">
          <span className="min-w-0 truncate">{title}</span>
        </Label>
        {menu}
        <Switch id={id} className={TOUCH_SWITCH} checked={on} disabled={busy} onCheckedChange={onChange} />
      </div>
      {note ? <p className="border-t px-4 py-2 text-sm text-amber-800 dark:text-amber-300">{note}</p> : null}
      <div className="divide-y border-t p-4 pl-8">
        <CardContext.Provider value={{ on, busy }}>{children}</CardContext.Provider>
      </div>
    </div>
  );
}

/** One kind's switch in a card. */
export function NotificationSwitch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  const id = useId();
  const { on, busy } = useContext(CardContext);
  return (
    <div className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
      <Label htmlFor={id} className={cn("min-w-0 text-sm leading-5", !on && "opacity-50")}>
        {label}
      </Label>
      <Switch id={id} className={TOUCH_SWITCH} checked={on && checked} disabled={!on || busy} onCheckedChange={onChange} />
    </div>
  );
}
