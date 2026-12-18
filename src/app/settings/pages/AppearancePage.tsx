/**
 * Settings → Appearance: account-wide color mode (`system`, `light`, or `dark`).
 * Saved in account settings (`updateSettings({ theme })`) and mirrored in
 * `localStorage` so reloads and new tabs paint in the chosen theme immediately.
 */
import { useId } from "react";
import { Monitor, Moon, Sun, type LucideIcon } from "lucide-react";
import { api } from "@/api/client";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { cn } from "@/lib/utils";
import { PRODUCT_NAME } from "@/app/product-name";
import { useSaveThemePreference, useThemeState } from "@/platform-hooks/use-theme";
import { parseThemePreference, type ResolvedTheme, type ThemePreference } from "@/platform-lib/theme";
import { ErrorState, LoadingState, SettingsPage, SettingsSection } from "../settings-ui";

function PreviewSurface({ mode }: { mode: ResolvedTheme }) {
  const dark = mode === "dark";
  return (
    <div className={cn("flex h-full w-full select-none", dark ? "bg-[#0b1120] text-slate-100" : "bg-white text-slate-900")}>
      <div className={cn("flex w-[30%] shrink-0 flex-col gap-1.5 border-r p-2", dark ? "border-slate-800 bg-[#0e1526]" : "border-slate-200 bg-slate-50")}>
        <span className={cn("h-1.5 w-8 rounded-full", dark ? "bg-violet-400/70" : "bg-slate-900/75")} />
        <span className={cn("h-1.5 w-full rounded-full", dark ? "bg-slate-700/80" : "bg-slate-200")} />
        <span className={cn("h-1.5 w-4/5 rounded-full", dark ? "bg-slate-800" : "bg-slate-200/80")} />
        <span className={cn("mt-auto h-1.5 w-3/5 rounded-full", dark ? "bg-slate-800" : "bg-slate-200/80")} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col justify-between p-2">
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5">
            <span className={cn("h-1.5 w-10 rounded-full", dark ? "bg-slate-200/80" : "bg-slate-900/75")} />
            <span className={cn("h-1.5 w-6 rounded-full", dark ? "bg-slate-700" : "bg-slate-200")} />
          </div>
          <div className={cn("space-y-1 rounded border p-1.5", dark ? "border-slate-800 bg-[#141d31]" : "border-slate-200 bg-slate-50/70")}>
            <span className={cn("block h-1.5 w-4/5 rounded-full", dark ? "bg-slate-400/60" : "bg-slate-400/50")} />
            <span className={cn("block h-1.5 w-3/5 rounded-full", dark ? "bg-slate-600/70" : "bg-slate-300")} />
          </div>
        </div>
        <div className={cn("flex items-center justify-between rounded border px-1.5 py-1", dark ? "border-slate-800 bg-[#141d31]" : "border-slate-200 bg-white")}>
          <span className={cn("h-1.5 w-10 rounded-full", dark ? "bg-slate-700" : "bg-slate-200")} />
          <span className={cn("size-2 rounded-full", dark ? "bg-violet-500" : "bg-slate-900")} />
        </div>
      </div>
    </div>
  );
}

function ThemePreview({ option }: { option: ThemePreference }) {
  if (option === "system") {
    return (
      <div aria-hidden="true" className="relative h-24 w-full overflow-hidden rounded-md border border-border/80">
        <PreviewSurface mode="light" />
        <div className="absolute inset-0" style={{ clipPath: "inset(0 0 0 50%)" }}>
          <PreviewSurface mode="dark" />
        </div>
        <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-border" />
      </div>
    );
  }
  return (
    <div aria-hidden="true" className="h-24 w-full overflow-hidden rounded-md border border-border/80">
      <PreviewSurface mode={option} />
    </div>
  );
}

type ThemeOption = {
  value: ThemePreference;
  label: string;
  description: string;
  icon: LucideIcon;
};

export function AppearancePage() {
  const id = useId();
  const settings = api.getSettings.useQuery({ queryKey: ["getSettings"], queryData: {} });
  const { systemTheme } = useThemeState();
  const { save } = useSaveThemePreference();

  const current: ThemePreference | null =
    settings.data?.status === 200 ? (parseThemePreference(settings.data.payload.theme) ?? "system") : null;
  const loadError = settings.isError || (settings.data !== undefined && settings.data.status !== 200);

  const options: readonly ThemeOption[] = [
    {
      value: "system",
      label: "System",
      description: `Matches your device (${systemTheme})`,
      icon: Monitor,
    },
    {
      value: "light",
      label: "Light",
      description: "Always use light mode",
      icon: Sun,
    },
    {
      value: "dark",
      label: "Dark",
      description: "Always use dark mode",
      icon: Moon,
    },
  ];

  return (
    <SettingsPage title="Appearance" description={`Choose how ${PRODUCT_NAME} looks across your browsers and devices.`}>
      <SettingsSection
        id="color-mode"
        title="Color mode"
        description="Follow your device's appearance, or lock light or dark mode for your account."
      >
        {loadError ? (
          <ErrorState message="Could not load appearance settings." onRetry={() => void settings.refetch()} />
        ) : !current ? (
          <LoadingState label="Loading appearance settings…" />
        ) : (
          <RadioGroup
            value={current}
            onValueChange={(value) => {
              const parsed = parseThemePreference(value);
              if (parsed) void save(parsed);
            }}
            aria-label="Color mode"
            className="grid gap-3 sm:grid-cols-3"
          >
            {options.map((option) => {
              const Icon = option.icon;
              const selected = current === option.value;
              const optionId = `${id}-${option.value}`;
              return (
                <label
                  key={option.value}
                  htmlFor={optionId}
                  className={cn(
                    "flex min-w-0 cursor-pointer flex-col gap-3 rounded-xl border bg-card p-3 transition-colors hover:border-foreground/30 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring/50",
                    selected && "border-primary bg-primary/[0.04] ring-1 ring-primary/45 hover:border-primary",
                  )}
                >
                  <ThemePreview option={option.value} />
                  <div className="flex min-w-0 items-start gap-2.5">
                    <RadioGroupItem id={optionId} value={option.value} className="mt-0.5" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 text-sm font-medium leading-5">
                        <Icon aria-hidden className={cn("size-3.5 shrink-0", selected ? "text-primary" : "text-muted-foreground")} />
                        {option.label}
                      </span>
                      <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{option.description}</span>
                    </span>
                  </div>
                </label>
              );
            })}
          </RadioGroup>
        )}
      </SettingsSection>
    </SettingsPage>
  );
}
