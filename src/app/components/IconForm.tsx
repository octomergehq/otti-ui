/**
 * The form of Change icon…, for a project and for a folder: the icon as it would look, a color, and a field for what
 * stands on it, with emoji to pick. The first color is what the icon has without one: Automatic, or None for an emoji,
 * which stands alone until a color is chosen for it.
 */
import { useId, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { ICON_COLOR_LOOKS } from "@/app/sidebar/project-icons";
import { ICON_COLORS, ICON_TEXT_MAX_LENGTH, iconText, isEmoji, type IconColor } from "../../../shared/project-icon";

/** A start, for a keyboard without emoji: the field takes any. */
const EMOJI: ReadonlyArray<readonly [emoji: string, name: string]> = [
  ["🚀", "Rocket"], ["🌐", "Globe"], ["📱", "Phone"], ["💻", "Laptop"], ["🤖", "Robot"], ["🧠", "Brain"], ["⚙️", "Gear"], ["🛠️", "Tools"],
  ["🧪", "Test tube"], ["📦", "Package"], ["🗄️", "File cabinet"], ["🔒", "Lock"], ["🔑", "Key"], ["📈", "Chart"], ["💳", "Card"], ["🛒", "Cart"],
  ["💬", "Speech bubble"], ["📧", "Email"], ["📅", "Calendar"], ["📝", "Note"], ["📚", "Books"], ["🎨", "Palette"], ["🎬", "Film"], ["🎵", "Music"],
  ["🎮", "Game"], ["🎯", "Target"], ["🏃", "Runner"], ["🏠", "House"], ["🌱", "Seedling"], ["🐙", "Octopus"], ["⭐", "Star"], ["❤️", "Heart"],
];

const CHOICE = "cursor-pointer outline-none transition-shadow has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-background";
const CHOSEN = "ring-2 ring-foreground ring-offset-2 ring-offset-background";

export function IconForm({
  name,
  preview,
  color,
  onColor,
  field,
  text,
  onText,
  placeholder,
  wrong,
  error,
  saving,
  onSave,
  onCancel,
}: {
  /** What the icon stands for. */
  name: string;
  /** The icon as it would look, 40 px. */
  preview: ReactNode;
  color: IconColor | null;
  onColor: (color: IconColor | null) => void;
  /** The text field's label. */
  field: string;
  text: string;
  onText: (text: string) => void;
  placeholder?: string;
  /** Why the text is no icon; null while it is one, or empty. */
  wrong: string | null;
  error: string | null;
  saving: boolean;
  onSave: () => void;
  onCancel: () => void;
}) {
  const ids = { colors: useId(), text: useId(), error: useId() };
  const emoji = isEmoji(iconText(text) ?? "");
  return (
    <form
      className="flex min-w-0 flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (!wrong && !saving) onSave();
      }}
    >
      <div className="flex min-w-0 items-center gap-3">
        {preview}
        <span className="min-w-0 truncate text-sm font-medium">{name}</span>
      </div>
      <div className="flex flex-col gap-2">
        <span id={ids.colors} className="text-sm font-medium">
          Color
        </span>
        <div role="radiogroup" aria-labelledby={ids.colors} className="flex flex-col items-start gap-2.5">
          <label className={cn(CHOICE, "flex h-7 items-center rounded-md border border-border px-2.5 text-xs max-md:h-10 max-md:px-3.5 max-md:text-sm", color === null && CHOSEN)}>
            <input type="radio" name={ids.colors} checked={color === null} onChange={() => onColor(null)} className="sr-only" />
            {emoji ? "None" : "Automatic"}
          </label>
          <div className="grid grid-cols-[repeat(10,1.625rem)] gap-2 max-md:grid-cols-[repeat(5,2.5rem)] max-md:gap-3">
            {ICON_COLORS.map((option) => (
              <label key={option} title={ICON_COLOR_LOOKS[option].label} className={cn(CHOICE, "relative aspect-square rounded-md", color === option && CHOSEN)} style={{ backgroundColor: ICON_COLOR_LOOKS[option].hex }}>
                <input type="radio" name={ids.colors} aria-label={ICON_COLOR_LOOKS[option].label} checked={color === option} onChange={() => onColor(option)} className="sr-only" />
              </label>
            ))}
          </div>
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <label htmlFor={ids.text} className="text-sm font-medium">
          {field}
        </label>
        <Input
          id={ids.text}
          value={text}
          onChange={(event) => onText(event.target.value)}
          placeholder={placeholder}
          maxLength={ICON_TEXT_MAX_LENGTH}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-invalid={!!wrong || undefined}
          aria-describedby={wrong ? ids.error : undefined}
          className="w-28"
        />
        {wrong ? (
          <p id={ids.error} role="alert" className="text-xs text-destructive">
            {wrong}
          </p>
        ) : null}
        <div role="group" aria-label="Emoji" className="grid grid-cols-8 gap-1">
          {EMOJI.map(([emoji, name]) => (
            <button
              key={emoji}
              type="button"
              aria-label={name}
              aria-pressed={text === emoji}
              title={name}
              onClick={() => onText(text === emoji ? "" : emoji)}
              className={cn(
                "flex aspect-square cursor-pointer items-center justify-center rounded-md text-lg leading-none transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                text === emoji && "bg-muted ring-1 ring-foreground/40",
              )}
            >
              {emoji}
            </button>
          ))}
        </div>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={!!wrong || saving}>
          {saving ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
          Save icon
        </Button>
      </DialogFooter>
    </form>
  );
}
