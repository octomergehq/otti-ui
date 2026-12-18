/**
 * Where a build from source takes its UI: this server's web app (it always matches the server), or a local UI, such as
 * a fork's (a folder with index.html, an http://localhost development server, or another server's https:// web app;
 * the API stays the connected server's). Official builds always show the server's web app, so they don't offer it.
 * The window reloads when it changes.
 */
import { useEffect, useId, useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { SettingsSection, TOUCH_BUTTON } from "@/app/settings/settings-ui";
import { desktop, desktopErrorText, type UiSource } from "../bridge";
import { useDesktopCapability, useDesktopInfo } from "../state";

export function UiSourceSection() {
  const info = useDesktopInfo();
  const capable = useDesktopCapability("ui-source");
  if (!info || info.build === "official" || !capable) return null;
  return <UiSourceForm />;
}

function UiSourceForm() {
  const id = useId();
  const [current, setCurrent] = useState<UiSource | null>(null);
  const [choice, setChoice] = useState<UiSource["source"]>("server");
  const [local, setLocal] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!desktop) return;
    let active = true;
    desktop
      .uiSource()
      .then((source) => {
        if (!active) return;
        setCurrent(source);
        setChoice(source.source);
        setLocal(source.local ?? "");
      })
      .catch((failure: unknown) => active && setError(desktopErrorText(failure)));
    return () => {
      active = false;
    };
  }, []);

  const apply = async (next: UiSource) => {
    if (!desktop) return;
    setBusy(true);
    setError(null);
    try {
      // The window reloads with the new UI; until then the page shows what the app saved.
      setCurrent(await desktop.setUiSource(next));
    } catch (failure) {
      setError(desktopErrorText(failure));
    } finally {
      setBusy(false);
    }
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (choice === "server") void apply({ source: "server", local: local.trim() || null });
    else if (local.trim()) void apply({ source: "local", local: local.trim() });
  };
  const unchanged = current !== null && current.source === choice && (choice === "server" || (current.local ?? "") === local.trim());

  return (
    <SettingsSection
      id="ui-source"
      title="UI source"
      description="Builds from source can show another UI, such as a fork's. The API stays this server's. The window reloads when it changes."
    >
      <form onSubmit={submit} className="min-w-0 space-y-3 rounded-lg border bg-card p-4">
        {current === null && !error ? (
          <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 aria-hidden className="size-4 animate-spin" />
            Reading the UI source…
          </p>
        ) : null}
        <RadioGroup value={choice} onValueChange={(value) => setChoice(value as UiSource["source"])} disabled={busy} className="gap-3">
          <div className="flex items-start gap-3">
            <RadioGroupItem id={`${id}-server`} value="server" className="mt-0.5" />
            <Label htmlFor={`${id}-server`} className="flex flex-col items-start gap-0.5 text-sm">
              This server's web app
              <span className="font-normal text-muted-foreground">It always matches the server.</span>
            </Label>
          </div>
          <div className="flex items-start gap-3">
            <RadioGroupItem id={`${id}-local`} value="local" className="mt-0.5" />
            <Label htmlFor={`${id}-local`} className="flex flex-col items-start gap-0.5 text-sm">
              A local UI
              <span className="font-normal text-muted-foreground">A folder with index.html, an http://localhost development server, or another server's https:// web app. It doesn't update.</span>
            </Label>
          </div>
        </RadioGroup>
        {choice === "local" ? (
          <div className="min-w-0 space-y-1.5 pl-7">
            <Label htmlFor={`${id}-path`} className="sr-only">
              Local UI
            </Label>
            <Input
              id={`${id}-path`}
              value={local}
              onChange={(event) => setLocal(event.target.value)}
              placeholder="/path/to/dist or http://localhost:5173"
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              autoComplete="off"
              className="h-11 font-mono text-xs md:h-9"
            />
          </div>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" className={TOUCH_BUTTON} disabled={busy || unchanged || (choice === "local" && !local.trim())}>
            {busy ? <Loader2 aria-hidden className="animate-spin" /> : null}
            Use
          </Button>
          {current?.source === "local" && current.local ? <span className="min-w-0 break-all text-xs text-muted-foreground">Now: {current.local}</span> : null}
        </div>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
      </form>
    </SettingsSection>
  );
}
