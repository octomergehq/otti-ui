import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Eye, EyeOff, Loader2, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { client } from "@/api/client";
import { apiErrorCode } from "@/api/api-error";
import { isConfirmationRefusal } from "@/app/confirmation/questions";
import { isBrowserOnlyRefusal } from "@/app/desktop/browser-only";
import { useRecentSignInGuard } from "@/app/recent-sign-in";
import { headerChangesSchema, type HeaderChanges } from "../../../shared/ai-provider-headers";
import { enterHeadersAgain } from "../../../shared/saved-key-address";

/** Reveal state is separate from the draft: viewing a value never replaces it. */
type HeaderRow = { id: string; name: string; value: string; stored: boolean; replace: boolean };
export type ProviderHeadersDraft = { originalNames: string[]; rows: HeaderRow[]; clear: boolean };
const newRow = (name = "", stored = false): HeaderRow => ({ id: crypto.randomUUID(), name, value: "", stored, replace: false });

export function createProviderHeadersDraft(names: string[] = []): ProviderHeadersDraft {
  return { originalNames: names, rows: names.map((name) => newRow(name, true)), clear: false };
}

/** The draft as the server's header patch. `staysWith` names the origin the saved values are only sent to, once the form's
 * address is another one: each has to be entered again then, or removed. */
export function providerHeaderChanges(draft: ProviderHeadersDraft, staysWith: string | null = null): { headerChanges?: HeaderChanges; error?: string } {
  const set: Record<string, string> = Object.create(null);
  const present = new Set<string>();
  const again: string[] = [];
  for (const row of draft.rows) {
    const name = row.name.trim();
    if (!name && !row.value) continue;
    if (!name) return { error: "Enter a name for each header value." };
    const normalized = name.toLowerCase();
    if (present.has(normalized)) return { error: "Header names must be unique (case-insensitive)." };
    present.add(normalized);
    if (!row.stored || row.replace) set[name] = row.value;
    else if (staysWith !== null) again.push(name);
  }
  if (staysWith !== null && again.length) return { error: enterHeadersAgain(again, staysWith) };
  const remove = draft.clear ? [] : draft.originalNames.filter((name) => !present.has(name.toLowerCase()));
  if (!draft.clear && !remove.length && !Object.keys(set).length) return {};
  const parsed = headerChangesSchema.safeParse({
    ...(draft.clear ? { clear: true } : {}),
    ...(remove.length ? { remove } : {}),
    ...(Object.keys(set).length ? { set } : {}),
  });
  if (!parsed.success) return { error: "Use valid HTTP header names and values without line breaks or control characters." };
  return { headerChanges: parsed.data };
}

function HeaderValue({ row, index, connectionId, again, onChange }: { row: HeaderRow; index: number; connectionId?: string; again: boolean; onChange: (value: string) => void }) {
  const [revealed, setRevealed] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const pending = useRef<AbortController | null>(null);
  // A saved value is shown only to a browser session that signed in within the last 2 hours: "Confirm it's you" first.
  const guard = useRecentSignInGuard();
  const hide = () => {
    pending.current?.abort();
    pending.current = null;
    setRevealed(undefined);
    setLoading(false);
    setError(false);
  };
  useEffect(() => {
    hide();
    const onVisibilityChange = () => { if (document.hidden) hide(); };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      pending.current?.abort();
      pending.current = null;
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [connectionId, row.name, row.replace]);
  useEffect(() => {
    if (revealed === undefined) return;
    const timeout = setTimeout(hide, 30_000);
    return () => clearTimeout(timeout);
  }, [revealed]);
  const reveal = async () => {
    if (!connectionId || pending.current) return;
    if (!guard({ what: "show this header's value" })) return;
    const controller = new AbortController();
    pending.current = controller;
    setLoading(true);
    setError(false);
    try {
      // Direct RPC, not a React Query mutation: do not retain secrets in a cache.
      const result = await client.revealOpenAiCompatibleHeader({ params: { connectionId }, body: { headerName: row.name }, abortSignal: controller.signal });
      if (pending.current === controller && !controller.signal.aborted && !document.hidden) setRevealed(result.payload.value);
    } catch (cause) {
      // Refused until the person confirms it's them, or for want of a browser session in the desktop app: "Confirm it's you"
      // asked, or the app's notice offered the browser, and this says nothing more.
      const code = apiErrorCode(cause);
      if (pending.current === controller && !controller.signal.aborted && !isConfirmationRefusal(code) && !isBrowserOnlyRefusal(code)) setError(true);
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setLoading(false);
      }
    }
  };
  const canReveal = row.stored && !row.replace && !!connectionId;
  return (
    <div className="min-w-0 space-y-1">
      <div className="flex min-w-0 gap-1">
        <Input className="min-w-0" type={revealed === undefined ? "password" : "text"} autoComplete="new-password" spellCheck={false} aria-label={`Header value ${index + 1}`} placeholder={again ? "Enter it again" : row.stored && !row.replace ? "•••••••• (saved)" : "Header value"} aria-invalid={again || undefined} value={revealed ?? row.value} onChange={(event) => { hide(); onChange(event.target.value); }} />
        {canReveal ? (
          <Button type="button" variant="ghost" size="sm" className="h-11 shrink-0 md:h-9" aria-label={`${revealed !== undefined || loading ? "Hide" : "Reveal"} header ${index + 1}`} onClick={revealed !== undefined || loading ? hide : reveal}>
            {loading ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : revealed !== undefined ? <EyeOff className="mr-1 h-3 w-3" /> : <Eye className="mr-1 h-3 w-3" />}
            {revealed !== undefined || loading ? "Hide" : "Reveal"}
          </Button>
        ) : null}
      </div>
      {revealed !== undefined ? <p className="text-xs text-muted-foreground">{revealed === "" ? "Saved value is empty. " : ""}Hides automatically after 30 seconds.</p> : null}
      {error ? <p role="alert" className="text-xs text-destructive">Could not reveal this saved header. Try again.</p> : null}
    </div>
  );
}

export function ProviderHeadersEditor({ draft, onChange, connectionId, staysWith = null }: { draft: ProviderHeadersDraft; onChange: (draft: ProviderHeadersDraft) => void; connectionId?: string; staysWith?: string | null }) {
  const updateRow = (id: string, update: Partial<HeaderRow>) => onChange({ ...draft, rows: draft.rows.map((row) => row.id === id ? { ...row, ...update } : row) });
  const error = providerHeaderChanges(draft, staysWith).error;
  return (
    <div className="min-w-0 space-y-2 rounded-md border bg-background/40 p-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label className="text-xs">Headers</Label>
        <div className="flex flex-wrap gap-1">
          <Button type="button" variant="ghost" size="sm" className="h-11 text-destructive md:h-7" disabled={!draft.rows.length} onClick={() => onChange({ ...draft, rows: [], clear: true })}>
            Clear all headers
          </Button>
          <Button type="button" variant="ghost" size="sm" className="h-11 md:h-7" onClick={() => onChange({ ...draft, rows: [...draft.rows, newRow()] })}>
            <Plus className="mr-1 h-3 w-3" />Add Header
          </Button>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">Saved values stay hidden until you choose Reveal, and changes apply when you save.</p>
      {draft.rows.map((row, index) => (
        <div key={row.id} className="space-y-1">
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
            <Input className="col-span-2 min-w-0 sm:col-span-1" aria-label={`Header name ${index + 1}`} placeholder="Header name" value={row.name} readOnly={row.stored} onChange={(event) => updateRow(row.id, { name: event.target.value })} />
            <HeaderValue row={row} index={index} connectionId={connectionId} again={staysWith !== null && row.stored && !row.replace} onChange={(value) => updateRow(row.id, { value, replace: true })} />
            <Button type="button" size="icon" variant="ghost" className="size-11 text-destructive hover:text-destructive md:size-9" aria-label={`Remove header ${index + 1}`} onClick={() => onChange({ ...draft, rows: draft.rows.filter((current) => current.id !== row.id) })}>
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
          {row.stored && row.replace && staysWith === null ? (
            <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>{row.value ? "Replacement pending" : "Will replace with an empty value"}</span>
              <Button type="button" variant="ghost" size="sm" className="h-11 text-xs md:h-6" onClick={() => updateRow(row.id, { value: "", replace: false })}>Keep saved value</Button>
            </div>
          ) : null}
        </div>
      ))}
      {!draft.rows.length ? <p className="text-xs text-muted-foreground">{draft.clear || draft.originalNames.length ? "All headers will be removed when you save." : "No headers."}</p> : null}
      {draft.clear || draft.originalNames.some((name) => !draft.rows.some((row) => row.name.toLowerCase() === name.toLowerCase())) ? (
        <Button type="button" variant="ghost" size="sm" className="h-11 text-xs md:h-7" onClick={() => onChange(createProviderHeadersDraft(draft.originalNames))}>Reset header changes</Button>
      ) : null}
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}
