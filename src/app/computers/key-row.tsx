/** The keys a phone's keyboard lacks, in a row above it. A modifier is held for the next key or tap: "⌘", then "a", is ⌘A,
 * and "⌘", then a tap on the picture, is a ⌘-click. On a computer that can type its account's password (`hasPassword`), a
 * key offers that while a password field has the focus: a tap shows the words, which type it. It keeps its place all the
 * time: the others would move under the finger. */
import { useEffect, useRef, type ReactNode } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, KeyRound } from "lucide-react";
import { TAKEOVER_MODIFIER } from "@ricsam/r5d-api/takeover-protocol";
import { cn } from "@/lib/utils";

const REPEATS_AFTER_MS = 450;
const REPEATS_MS = 110;

const MODIFIERS = [
  { mask: TAKEOVER_MODIFIER.Control, sign: "⌃", name: "Control" },
  { mask: TAKEOVER_MODIFIER.Alt, sign: "⌥", name: "Option" },
  { mask: TAKEOVER_MODIFIER.Meta, sign: "⌘", name: "Command" },
] as const;
const ARROWS = [
  { key: "ArrowLeft", icon: ArrowLeft, name: "Left arrow" },
  { key: "ArrowDown", icon: ArrowDown, name: "Down arrow" },
  { key: "ArrowUp", icon: ArrowUp, name: "Up arrow" },
  { key: "ArrowRight", icon: ArrowRight, name: "Right arrow" },
] as const;

export function KeyRow({
  held,
  onHold,
  onPress,
  hasPassword,
  passwordAsked,
  onPassword,
}: {
  held: number;
  onHold: (mask: number) => void;
  onPress: (key: string) => void;
  hasPassword: boolean;
  passwordAsked: boolean;
  onPassword?: () => void;
}) {
  return (
    <div role="toolbar" aria-label="Keys your phone’s keyboard lacks" className="flex h-11 shrink-0 items-stretch gap-1 border-t border-white/10 bg-neutral-900 px-1 py-1">
      {hasPassword ? (
        <Key name="The VM’s password" disabled={!onPassword} active={onPassword && passwordAsked} onPress={() => onPassword?.()}>
          <KeyRound aria-hidden className={cn("size-4", onPassword && !passwordAsked && "text-amber-300")} />
        </Key>
      ) : null}
      <Key name="Escape" onPress={() => onPress("Escape")}>
        esc
      </Key>
      <Key name="Tab" onPress={() => onPress("Tab")}>
        tab
      </Key>
      {MODIFIERS.map(({ mask, sign, name }) => (
        <Key key={sign} name={`${name}, held for the next key or tap`} active={(held & mask) !== 0} onPress={() => onHold(held ^ mask)}>
          <span className="text-base">{sign}</span>
        </Key>
      ))}
      {ARROWS.map(({ key, icon: Icon, name }) => (
        <Key key={key} name={name} repeats onPress={() => onPress(key)}>
          <Icon aria-hidden className="size-4" />
        </Key>
      ))}
    </div>
  );
}

function Key({ name, active, repeats, disabled, onPress, children }: { name: string; active?: boolean; repeats?: boolean; disabled?: boolean; onPress: () => void; children: ReactNode }) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const press = useRef(onPress);
  press.current = onPress;
  const stop = () => clearTimeout(timer.current);
  useEffect(() => stop, []);
  const again = () => {
    press.current();
    timer.current = setTimeout(again, REPEATS_MS);
  };
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={name}
      aria-pressed={active}
      aria-disabled={disabled}
      className={cn(
        "flex min-w-0 flex-1 touch-none items-center justify-center rounded-md text-[13px] font-medium select-none",
        active ? "bg-emerald-600 text-white" : disabled ? "bg-white/5 text-neutral-500" : "bg-white/10 text-neutral-100 active:bg-white/25",
      )}
      // The hidden field keeps the focus, and with it the phone's keyboard.
      onPointerDown={(event) => {
        event.preventDefault();
        press.current();
        if (repeats) timer.current = setTimeout(again, REPEATS_AFTER_MS);
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onPointerLeave={stop}
    >
      {children}
    </button>
  );
}
