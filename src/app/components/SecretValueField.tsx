import { Eye, EyeOff } from "lucide-react";
import { CopyButton } from "@/components/ui/copy-button";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { cn } from "@/lib/utils";

interface SecretValueFieldProps {
  id: string;
  value: string;
  visible: boolean;
  onChange: (value: string) => void;
  onToggleVisibility: () => void;
  placeholder?: string;
  /** Adds a button that copies the field's current value, whether or not it is shown. */
  copyable?: boolean;
  disabled?: boolean;
  autoComplete?: string;
  describedBy?: string;
}

/**
 * A secret value in a masked field, with Show and Hide and an optional Copy: a project's Environment variables and
 * Settings → Secrets edit values with it.
 */
export function SecretValueField({
  id,
  value,
  visible,
  onChange,
  onToggleVisibility,
  placeholder,
  copyable = false,
  disabled = false,
  autoComplete = "off",
  describedBy,
}: SecretValueFieldProps) {
  // 44px on phones and 36px from `md` up, as Settings' fields are.
  const height = "h-11 md:h-9";
  const button = "size-11 md:size-9";
  return (
    <InputGroup className={cn("min-w-0", height)} data-disabled={disabled ? "true" : undefined}>
      <InputGroupInput
        id={id}
        className={cn("min-w-0 text-base md:text-sm", height)}
        type={visible ? "text" : "password"}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        autoComplete={autoComplete}
        spellCheck={false}
        disabled={disabled}
        aria-describedby={describedBy}
      />
      <InputGroupAddon align="inline-end" className="shrink-0 gap-0 py-0">
        <InputGroupButton
          size="icon-xs"
          className={button}
          onClick={onToggleVisibility}
          disabled={disabled}
          aria-label={visible ? "Hide value" : "Show value"}
          title={visible ? "Hide value" : "Show value"}
        >
          {visible ? <EyeOff /> : <Eye />}
        </InputGroupButton>
        {copyable && (
          // Browsers refuse to copy from a masked password field, so this copies the value
          // without revealing it.
          <CopyButton
            text={value}
            variant="ghost"
            size="icon-xs"
            className={cn(button, "rounded-[calc(var(--radius)-5px)]")}
            iconClassName="size-4"
            copiedIconClassName="size-4"
            title="Copy value"
            copiedTitle="Value copied"
            disabled={disabled}
          />
        )}
      </InputGroupAddon>
    </InputGroup>
  );
}
