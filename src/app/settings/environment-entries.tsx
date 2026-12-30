/**
 * Environment entries as Settings → Secrets & variables and a project's Environment variables page show them: one row
 * per entry; add and edit in a sheet, which saves at once; revoking or deleting asks first. How values reach commands
 * is in the manual (https://docs.octomerge.dev/platform/shell-environment#secrets).
 *
 * Editing an entry added by hand shows and copies its saved value: a secret's value is hidden until Show, which loads
 * it (showing a secret's value asks for a recent sign-in: "Confirm it's you", src/app/recent-sign-in.tsx), a
 * variable's comes with the list, and changing either replaces it when the entry is saved.
 *
 * An entry an administrator set is read-only, marked "Set by an administrator": its value stays
 * hidden and the row has no actions, since only an administrator replaces or deletes it.
 *
 * An entry added by hand has a lifetime: its row shows it as one chip, and the sheet edits it with the Lifetime field
 * under the value.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { Eye, EyeOff, FileKey, FileText, KeyRound, Pencil, Plus, ShieldCheck, ShieldOff, Trash2, Variable } from "lucide-react";
import { environmentSize, environmentSizeProblem, environmentValueBytes, environmentValueProblem } from "@ricsam/r5d-api/environment-limits";
import { apiErrorCode, apiErrorMessage } from "@/api/api-error";
import { askForRecentSignIn, isRecentSignInRefusal, useRecentSignInGuard, useResumeAfterRecentSignIn } from "@/app/recent-sign-in";
import { EnteredBy } from "@/app/components/EnteredBy";
import { SecretValueField } from "@/app/components/SecretValueField";
import { isBrowserOnlyRefusal } from "@/app/desktop/browser-only";
import { LifetimeChip, LifetimeField, lifetimeChoiceFields, lifetimeChoiceOf, lifetimeChoiceProblem, lifetimeEnded, NO_LIFETIME, sameLifetimeChoice, useLifetimeDeadline, type LifetimeChoice } from "@/app/components/EnvLifetime";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import type { AccountEnvironmentMetadata, AccountEnvironmentUpdate } from "../../../shared/account-settings";
import { CompactList, EmptyState, ErrorState, ListRow, LoadingState, ResponsiveSheet, RowMenu, SettingsSection, StatusBadge, TOUCH_BUTTON, useConfirm } from "./settings-ui";

/** An entry as the list shows it. A project's variable is one of kind `env`, with its name as its ID. */
export type EnvironmentEntry = Omit<AccountEnvironmentMetadata, "updatedAt">;

/** Where the entries are kept. Each call settles once the server answered, and throws what it refused. */
export type EnvironmentStore = {
  /** Adds an entry, or changes the one its `id` names, which was `opened` when its sheet opened: what the change leaves
   * out it keeps. */
  save(change: AccountEnvironmentUpdate, opened?: EnvironmentEntry): Promise<unknown>;
  revoke(entry: EnvironmentEntry): Promise<unknown>;
  remove(entry: EnvironmentEntry): Promise<unknown>;
  /** A saved value that the list leaves out. */
  reveal(id: string, signal: AbortSignal): Promise<string>;
  /** Reads the list again. */
  refresh(): Promise<unknown>;
};

/** Whose entries they are. A project has variables only, whose names are upper case as they are typed. */
type Place = "account" | "project";
const PLACES = {
  account: {
    list: "Secrets",
    search: "Search secrets",
    empty: "No secrets yet. Add one for credentials your agents' commands need.",
    name: "KUBECONFIG",
    description: "Kubernetes configuration for my development cluster",
  },
  project: {
    list: "Variables",
    search: "Search variables",
    empty: "No secrets or variables yet.",
    name: "DATABASE_URL",
    description: "The test database",
  },
} as const;
const projectVariableName = (typed: string) => typed.toUpperCase().replace(/[^A-Z0-9_]/g, "_");

/**
 * An entry being added or edited: its fields, and whether its value field replaces the saved value: always for a new
 * entry, and for an edited one once its value changes (an unchanged one keeps it). Its lifetime is the one the sheet
 * shows, and `deadline` when the current value of an entry with a ttl goes. `opened`: the edited entry, as it was.
 */
type Draft = Omit<AccountEnvironmentUpdate, "expiresAt" | "deleteAfter" | "ttl"> & { secret: boolean; replaceValue: boolean; lifetime: LifetimeChoice; deadline?: string | null; opened?: EnvironmentEntry };
const emptyDraft = (secret: boolean): Draft => ({ name: "", description: "", kind: "env", secret, value: "", replaceValue: true, lifetime: NO_LIFETIME });
/** What saving a draft sends. An edited entry's value, type and lifetime only when they changed here: an agent may have
 * changed them since the sheet opened. */
function entryBody(draft: Draft): AccountEnvironmentUpdate {
  const { replaceValue, value, secret, lifetime, deadline: _deadline, opened, ...body } = draft;
  return {
    ...body,
    ...(secret === opened?.secret ? {} : { secret }),
    ...(replaceValue ? { value: value ?? "" } : {}),
    ...(opened && sameLifetimeChoice(lifetime, lifetimeChoiceOf(opened)) ? {} : lifetimeChoiceFields(lifetime)),
  };
}
const FIELD = "h-11 md:h-9";

/** An edited entry's saved value: a secret's stays `hidden` until Show, which loads it (a recent sign-in first, as for
 * every secret's value); a plain entry's comes with the list. */
type SavedValue = { status: "hidden" } | { status: "loading" } | { status: "loaded"; value: string } | { status: "failed"; message: string };

/**
 * The saved value of entry `id` while its sheet is open; null without one. Loaded once `revealed` (Show), never as the
 * sheet opens: showing a secret's value asks a browser session for a recent sign-in, and a refusal for want of either
 * keeps it hidden (`onRefused`, with the refusal's code): "Confirm it's you" asks, or the desktop app's notice offers the
 * browser. A direct request, never a query: the value lives in this state alone, never in React Query's cache, and goes
 * when the sheet closes (`id` undefined).
 */
function useSavedValue(
  id: string | undefined,
  revealed: boolean,
  reveal: EnvironmentStore["reveal"],
  onRefused: (code: string | null) => void,
): { saved: SavedValue | null; retry: () => void } {
  const [state, setState] = useState<{ id: string; saved: SavedValue } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const latest = useRef({ reveal, onRefused });
  latest.current = { reveal, onRefused };
  useEffect(() => {
    if (!id || !revealed) {
      setState(null);
      return;
    }
    const controller = new AbortController();
    setState({ id, saved: { status: "loading" } });
    latest.current
      .reveal(id, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setState({ id, saved: { status: "loaded", value } });
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        const code = apiErrorCode(cause);
        if (isRecentSignInRefusal(code) || isBrowserOnlyRefusal(code)) {
          setState({ id, saved: { status: "hidden" } });
          latest.current.onRefused(code);
          return;
        }
        setState({ id, saved: { status: "failed", message: apiErrorMessage(cause, "Could not load the saved value.") } });
      });
    return () => controller.abort();
  }, [id, revealed, attempt]);
  // Another entry's state is never shown for this one, not even for the render before the effect runs.
  const saved: SavedValue | null = !id ? null : !revealed ? { status: "hidden" } : state?.id === id ? state.saved : { status: "loading" };
  return { saved, retry: () => setAttempt((count) => count + 1) };
}

/** The file chosen last, until the contents change: it is being read, or why it wasn't taken. */
type ChosenFile = "reading" | { problem: string };

/** "12 lines, 2 KB": what hidden file contents hold. */
function contentsSummary(value: string): string {
  const lines = value.split("\n").length - (value.endsWith("\n") ? 1 : 0);
  return `${lines} ${lines === 1 ? "line" : "lines"}, ${environmentSize(environmentValueBytes(value))}`;
}

/**
 * The entry's fields: name, description, type, delivery (an account's entry may be a file), value and lifetime. An
 * edited entry's `saved` value fills its value field until the field changes: a secret's stays hidden until Show
 * (`onRevealSaved` loads it), then masked or shown, and copied with Copy.
 */
function EntryForm({
  place,
  draft,
  update,
  busy,
  file,
  onFile,
  saved = null,
  onRetrySaved,
  onRevealSaved,
  showSaved = false,
}: {
  place: Place;
  draft: Draft;
  update: (change: Partial<Draft>) => void;
  busy: boolean;
  file: ChosenFile | null;
  onFile: (file: ChosenFile) => void;
  /** The edited entry's saved value; null for a new entry, or one without a value. */
  saved?: SavedValue | null;
  onRetrySaved?: () => void;
  /** Loads a hidden saved value, as Show asks. */
  onRevealSaved?: () => void;
  /** Whether the saved value shows as the sheet opens: the person chose Show before confirming it's them. */
  showSaved?: boolean;
}) {
  const isSecret = draft.secret !== false;
  const [valueVisible, setValueVisible] = useState(showSaved);
  // New contents (and plain non-secret files) are shown directly; saved secret contents stay hidden until Show.
  const [contentsVisible, setContentsVisible] = useState(showSaved || saved === null || !isSecret);
  // Keeping the saved value clears a file chosen to replace it from the file field too.
  const [fileField, setFileField] = useState(0);
  const refused = typeof file === "object" && file !== null;
  // The file being read. Contents that are typed, another file and a closed sheet take its place.
  const reading = useRef<File | null>(null);
  useEffect(() => () => void (reading.current = null), []);
  const keeping = !draft.replaceValue;
  const hidden = keeping && saved?.status === "hidden";
  const loading = keeping && saved?.status === "loading";
  const failed = keeping && saved?.status === "failed" ? saved : null;
  const value = keeping ? (saved?.status === "loaded" ? saved.value : "") : (draft.value ?? "");
  const showFileContents = !isSecret || contentsVisible;
  // What comes in place of a saved value that isn't shown stays hidden as well, also after a Show that was cancelled or
  // failed.
  const change = (next: string) => {
    reading.current = null;
    if (hidden || failed) setValueVisible(false);
    if (hidden) setContentsVisible(false);
    update({ value: next, replaceValue: true });
  };
  const keep = () => {
    reading.current = null;
    update({ replaceValue: false, value: "" });
    setFileField((count) => count + 1);
  };
  const read = (chosen: File) => {
    const refuse = (problem: string) => {
      onFile({ problem });
      // Not loaded, so the field doesn't name it either.
      setFileField((count) => count + 1);
    };
    reading.current = null;
    const problem = environmentSizeProblem(chosen.size, "This file");
    if (problem) return refuse(problem);
    reading.current = chosen;
    onFile("reading");
    chosen.text().then(
      (contents) => reading.current === chosen && change(contents),
      () => reading.current === chosen && refuse("This file can't be read."),
    );
  };
  // Show on a hidden saved value, or one that couldn't be loaded, loads it and shows it once it is here.
  const showValue = () => {
    if (hidden || failed) {
      setValueVisible(true);
      (failed ? onRetrySaved : onRevealSaved)?.();
    } else setValueVisible((visible) => !visible);
  };
  const showContents = () => {
    if (hidden) {
      setContentsVisible(true);
      onRevealSaved?.();
    } else setContentsVisible((visible) => !visible);
  };
  const placeholder = loading
    ? "Loading the saved value…"
    : hidden
      ? "Saved value hidden"
      : failed
        ? "Enter a new value to replace it"
        : draft.id && keeping && !saved
          ? "No value saved"
          : undefined;
  const hint = failed ? (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-x-2 text-xs text-destructive">
      <span>{failed.message}</span>
      {onRetrySaved ? (
        <Button type="button" variant="ghost" size="sm" className="h-11 text-xs md:h-6" onClick={onRetrySaved}>
          Try again
        </Button>
      ) : null}
    </div>
  ) : draft.id && (!keeping || refused) && saved ? (
    <div className="flex flex-wrap items-center justify-between gap-x-2 text-xs text-muted-foreground">
      <span>{refused ? null : "Saving replaces the saved value."}</span>
      <Button type="button" variant="ghost" size="sm" className="h-11 text-xs md:h-6" disabled={busy} onClick={keep}>
        Keep the saved value
      </Button>
    </div>
  ) : null;
  return (
    <div className="space-y-4">
      {/* A project's variable is known by its name, which its sheet says; an account's entry can be renamed. */}
      {place === "project" && draft.id ? null : (
        <div className="space-y-2">
          <Label htmlFor="secret-name">Environment variable name</Label>
          <Input
            id="secret-name"
            value={draft.name}
            maxLength={128}
            pattern="[A-Za-z_][A-Za-z0-9_]*"
            title="Letters, digits and underscores, not starting with a digit"
            required
            disabled={busy}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            className={`${FIELD} font-mono`}
            onChange={(event) => {
              const input = event.target, caret = input.selectionStart;
              // A name that comes in one piece, pasted or from the keyboard's suggestions, often brings a space along.
              const typed = (event.nativeEvent as InputEvent).data?.length === 1 ? input.value : input.value.trim();
              if (place === "account") return update({ name: typed });
              // The name replaces what was typed, which leaves the caret at its end.
              flushSync(() => update({ name: projectVariableName(typed) }));
              input.setSelectionRange(caret, caret);
            }}
            placeholder={PLACES[place].name}
          />
        </div>
      )}
      <div className="space-y-2">
        <Label htmlFor="secret-description">Description agents see</Label>
        <Input
          id="secret-description"
          value={draft.description}
          maxLength={2000}
          required
          disabled={busy}
          className={FIELD}
          onChange={(event) => update({ description: event.target.value })}
          placeholder={PLACES[place].description}
        />
      </div>
      <div className="space-y-2">
        <Label id="secret-visibility-label">Type</Label>
        <div role="radiogroup" aria-labelledby="secret-visibility-label" className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            role="radio"
            aria-checked={isSecret}
            variant={isSecret ? "secondary" : "outline"}
            disabled={busy}
            className={cn(FIELD, "justify-start gap-2")}
            onClick={() => update({ secret: true })}
          >
            <KeyRound aria-hidden className="size-4 shrink-0" />
            Secret
          </Button>
          <Button
            type="button"
            role="radio"
            aria-checked={!isSecret}
            variant={!isSecret ? "secondary" : "outline"}
            disabled={busy}
            className={cn(FIELD, "justify-start gap-2")}
            onClick={() => update({ secret: false })}
          >
            <Variable aria-hidden className="size-4 shrink-0" />
            Variable
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          {isSecret
            ? "Hidden in the app and on the command line, and masked as [redacted] in shell output and search."
            : "Visible in the app, on the command line and in shell output (not masked)."}
        </p>
      </div>
      {place === "account" ? (
        <div className="space-y-2">
          <Label htmlFor="secret-kind">Delivery</Label>
          <select
            id="secret-kind"
            className={`block w-full rounded-md border bg-background px-3 text-sm ${FIELD}`}
            value={draft.kind}
            disabled={busy}
            onChange={(event) => {
              reading.current = null;
              update({ kind: event.target.value as "env" | "file" });
            }}
          >
            <option value="env">Environment variable</option>
            <option value="file">{isSecret ? "Protected file; the variable holds its path" : "File; the variable holds its path"}</option>
          </select>
        </div>
      ) : null}
      {draft.kind === "file" ? (
        <div className="space-y-2">
          <Label id="secret-value-label" htmlFor={showFileContents ? "secret-value" : undefined}>
            File contents
          </Label>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Input
              key={fileField}
              type="file"
              aria-label="Load the file"
              disabled={busy}
              className={cn(FIELD, "min-w-0 flex-1 basis-48")}
              onChange={(event) => {
                const chosen = event.target.files?.[0];
                if (chosen) read(chosen);
              }}
            />
            {/* Show and Copy wrap together, below the file field on a phone. */}
            <div className="flex shrink-0 items-center gap-2">
              {isSecret ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className={TOUCH_BUTTON}
                  disabled={loading}
                  onClick={showContents}
                >
                  {contentsVisible && !hidden ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
                  {contentsVisible && !hidden ? "Hide" : "Show"}
                  <span className="sr-only"> file contents</span>
                </Button>
              ) : null}
              {/* Copies the contents the field holds, whether or not they are shown. */}
              <CopyButton
                text={value}
                variant="outline"
                size="sm"
                className={TOUCH_BUTTON}
                label="Copy"
                copiedLabel="Copied"
                title="Copy the file contents"
                copiedTitle="File contents copied"
                disabled={loading || hidden}
              />
            </div>
          </div>
          {showFileContents && !hidden ? (
            <Textarea
              id="secret-value"
              className="min-h-32 font-mono"
              value={value}
              autoComplete="off"
              spellCheck={false}
              placeholder={placeholder}
              disabled={busy || loading}
              onChange={(event) => change(event.target.value)}
            />
          ) : (
            <div
              role="group"
              aria-labelledby="secret-value-label"
              className="flex min-h-32 items-center justify-center rounded-md border border-dashed px-3 py-4 text-center text-sm text-muted-foreground"
            >
              {loading ? "Loading the saved contents…" : hidden ? "Saved contents hidden" : value ? `Hidden: ${contentsSummary(value)}` : placeholder ?? "Empty"}
            </div>
          )}
          {hint}
        </div>
      ) : (
        <div className="space-y-2">
          <Label htmlFor="secret-value">Value</Label>
          {isSecret ? (
            <SecretValueField
              id="secret-value"
              value={value}
              visible={valueVisible && !hidden && !failed}
              onChange={change}
              onToggleVisibility={showValue}
              placeholder={placeholder}
              copyable={!hidden}
              disabled={busy || loading}
              autoComplete="new-password"
            />
          ) : (
            <div className="flex min-w-0 items-center gap-2">
              <Input
                id="secret-value"
                type="text"
                value={value}
                onChange={(event) => change(event.target.value)}
                placeholder={placeholder}
                disabled={busy || loading}
                autoComplete="off"
                spellCheck={false}
                className={cn(FIELD, "min-w-0 flex-1 font-mono")}
              />
              <CopyButton
                text={value}
                variant="outline"
                size="sm"
                className={TOUCH_BUTTON}
                label="Copy"
                copiedLabel="Copied"
                title="Copy value"
                copiedTitle="Value copied"
                disabled={loading || !value}
              />
            </div>
          )}
          {hint}
        </div>
      )}
      <LifetimeField value={draft.lifetime} onChange={(lifetime) => update({ lifetime })} disabled={busy} deadline={draft.deadline} />
    </div>
  );
}

/**
 * The list with its buttons, its sheet and its questions. `entries` null while they load, or with `error`.
 * `resumeKey`: what "Confirm it's you" comes back to, for the entry whose Show asked for it. `readOnly`: the names alone,
 * for a team's members who don't set them up.
 */
export function EnvironmentEntries({
  id,
  place,
  description,
  empty = PLACES[place].empty,
  readOnly = false,
  entries: listed,
  error,
  store,
  resumeKey,
  children,
}: {
  id?: string;
  place: Place;
  description?: ReactNode;
  empty?: string;
  readOnly?: boolean;
  entries: readonly EnvironmentEntry[] | null;
  error?: string;
  store: EnvironmentStore;
  resumeKey: string;
  /** What stands under the list. */
  children?: ReactNode;
}) {
  // An entry whose lifetime ends while the page is open leaves the list then, and the list is
  // read again: the server already leaves it out.
  const [, setDeadlineTick] = useState(0);
  useLifetimeDeadline(listed?.map((entry) => entry.deleteAfter) ?? [], () => {
    setDeadlineTick((tick) => tick + 1);
    void store.refresh();
  });
  const entries = listed ? listed.filter((entry) => !lifetimeEnded(entry)) : null;
  const [draft, setDraft] = useState<Draft | null>(null);
  // Whether the sheet's fields changed: "Confirm it's you" may load the page again, and says so then.
  const [changed, setChanged] = useState(false);
  // The entry whose saved value the open sheet shows: a secret's loads on Show (`revealed`); plain entries already carry their value.
  const [savedId, setSavedId] = useState<string>();
  const [revealed, setRevealed] = useState(false);
  // Back from "Confirm it's you" for Show: the value shows as the sheet opens, not only loads.
  const [showOnOpen, setShowOnOpen] = useState(false);
  const [inlineSaved, setInlineSaved] = useState<SavedValue | null>(null);
  // Showing a secret's value asks for a recent sign-in: back from "Confirm it's you", the entry's sheet opens shown.
  const showRequest = (id: string) => ({ what: "show this secret's value", resume: `${resumeKey}:${id}`, unsaved: changed });
  const guard = useRecentSignInGuard();
  const { saved: revealedSaved, retry } = useSavedValue(draft ? savedId : undefined, revealed, store.reveal, (code) => {
    setRevealed(false);
    if (savedId && isRecentSignInRefusal(code)) askForRecentSignIn(showRequest(savedId));
  });
  const saved = inlineSaved ?? revealedSaved;
  const reveal = () => {
    if (!savedId || !guard(showRequest(savedId))) return;
    setRevealed(true);
  };
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [file, setFile] = useState<ChosenFile | null>(null);
  const { confirm, dialog } = useConfirm();

  const openDraft = (next: Draft, savedValueOf?: string, knownValue?: string | null) => {
    setFormError(null);
    setFile(null);
    setChanged(false);
    setSavedId(savedValueOf);
    setRevealed(false);
    setShowOnOpen(false);
    setInlineSaved(typeof knownValue === "string" ? { status: "loaded", value: knownValue } : null);
    setDraft(next);
  };
  const closeDraft = () => {
    setDraft(null);
    setSavedId(undefined);
    setRevealed(false);
    setInlineSaved(null);
  };
  const edit = (entry: EnvironmentEntry) => {
    openDraft(
      {
        id: entry.id,
        name: entry.name,
        description: entry.description,
        kind: entry.kind,
        secret: entry.secret,
        replaceValue: false,
        value: "",
        lifetime: lifetimeChoiceOf(entry),
        deadline: entry.ttl ? entry.deleteAfter : null,
        opened: entry,
      },
      entry.configured && (entry.secret || typeof entry.value !== "string") ? entry.id : undefined,
      !entry.secret && typeof entry.value === "string" ? entry.value : null,
    );
    // A plain entry's value is no secret: it loads as the sheet opens.
    if (!entry.secret) setRevealed(true);
  };
  // Back from "Confirm it's you" for a secret's Show: its sheet opens with the value loading.
  useResumeAfterRecentSignIn(entries ? resumeKey : null, (id) => {
    const entry = entries?.find((candidate) => candidate.id === id && !candidate.setByAdministrator);
    if (!entry) return;
    edit(entry);
    setRevealed(true);
    setShowOnOpen(true);
  });

  const save = async () => {
    // Nothing is saved while a file is read, nor in place of one that wasn't taken, which the sheet says.
    if (!draft || file) return;
    // A deletion date that passed while the sheet was open, or a value that is too large, is refused here, as the server would.
    const problem =
      lifetimeChoiceProblem(draft.lifetime) ?? (draft.replaceValue ? environmentValueProblem(draft.value ?? "", draft.kind === "file" ? "This file" : "This value") : null);
    if (problem) {
      setFormError(problem);
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      await store.save(entryBody(draft), draft.opened);
      await store.refresh();
      closeDraft();
      toast(`${draft.name} saved`, { description: "New commands get it." });
    } catch (cause) {
      // The desktop app's notice says what only a browser may do, such as making a saved secret a plain variable.
      if (!isBrowserOnlyRefusal(apiErrorCode(cause))) setFormError(apiErrorMessage(cause, "Could not save the entry."));
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (entry: EnvironmentEntry) => {
    const confirmed = await confirm({
      title: `Revoke the value of ${entry.name}?`,
      description: (
        <>
          <p>New commands no longer get it. The entry stays, so you can save a new value later.</p>
          <p>Copies already made on machines remain: rotate the credential at its provider if it may have leaked.</p>
        </>
      ),
      confirmLabel: "Revoke value",
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await store.revoke(entry);
      await store.refresh();
      toast(`${entry.name}'s value revoked`, { description: "New commands no longer get it." });
    } catch (cause) {
      toast.error(`Could not revoke ${entry.name}`, apiErrorMessage(cause, "Try again."));
    }
  };

  const remove = async (entry: EnvironmentEntry) => {
    const confirmed = await confirm({
      title: `Delete ${entry.name}?`,
      description: (
        <>
          <p>The entry and its saved value are removed. New commands no longer get it.</p>
          <p>Copies already made on machines remain: rotate the credential at its provider if it may have leaked.</p>
        </>
      ),
      confirmLabel: "Delete entry",
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await store.remove(entry);
      await store.refresh();
      toast(`${entry.name} deleted`);
    } catch (cause) {
      toast.error(`Could not delete ${entry.name}`, apiErrorMessage(cause, "Try again."));
    }
  };

  return (
    <SettingsSection
      id={id}
      title="Secrets and variables"
      description={description}
      actions={readOnly ? undefined : (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" className={TOUCH_BUTTON} disabled={!entries} onClick={() => openDraft(emptyDraft(false))}>
            <Plus className="size-4" />
            Add variable
          </Button>
          <Button type="button" className={TOUCH_BUTTON} disabled={!entries} onClick={() => openDraft(emptyDraft(true))}>
            <Plus className="size-4" />
            Add secret
          </Button>
        </div>
      )}
    >
      {error && !entries ? (
        <ErrorState message={error} onRetry={() => void store.refresh()} />
      ) : !entries ? (
        <LoadingState label={`Loading ${PLACES[place].list.toLowerCase()}…`} />
      ) : (
        <CompactList
          items={entries}
          label={PLACES[place].list}
          getKey={(entry) => entry.id}
          search={{ placeholder: PLACES[place].search, text: (entry) => `${entry.name} ${entry.description}` }}
          empty={<EmptyState>{empty}</EmptyState>}
          renderItem={(entry) => {
            const leading =
              entry.kind === "file"
                ? entry.secret
                  ? <FileKey aria-hidden className="size-4 text-muted-foreground" />
                  : <FileText aria-hidden className="size-4 text-muted-foreground" />
                : entry.secret
                  ? <KeyRound aria-hidden className="size-4 text-muted-foreground" />
                  : <Variable aria-hidden className="size-4 text-muted-foreground" />;
            const typeBadge = entry.secret ? (entry.kind === "file" ? "Secret file" : "Secret") : entry.kind === "file" ? "File" : "Variable";
            const badges = (
              <>
                <StatusBadge>{typeBadge}</StatusBadge>
                {entry.configured ? <StatusBadge tone="ok">Saved</StatusBadge> : <StatusBadge tone="warn">No value</StatusBadge>}
                <LifetimeChip state={entry} />
              </>
            );
            const plainInlineValue = !entry.secret && entry.kind === "env" && typeof entry.value === "string" && entry.value.length > 0 ? entry.value : null;
            const entrySubtitle = (
              <>
                {plainInlineValue ? (
                  <span className="inline-flex min-w-0 flex-wrap items-baseline gap-x-2">
                    <span className="truncate font-mono text-foreground">{plainInlineValue}</span>
                    <span className="truncate">{entry.description}</span>
                  </span>
                ) : (
                  entry.description
                )}
                <EnteredBy {...entry} />
              </>
            );
            if (readOnly) return <ListRow title={<span className="font-mono">{entry.name}</span>} leading={leading} badges={badges} subtitle={entrySubtitle} />;
            if (entry.setByAdministrator) {
              // An administrator's entry: read-only, its value hidden; only an administrator replaces or deletes it.
              return (
                <ListRow
                  title={<span className="font-mono">{entry.name}</span>}
                  leading={leading}
                  badges={
                    <>
                      {badges}
                      <StatusBadge title="An administrator set this entry. Ask them to change or remove it.">
                        <ShieldCheck aria-hidden className="mr-1 size-3" />
                        Set by an administrator
                      </StatusBadge>
                    </>
                  }
                  subtitle={entry.description}
                />
              );
            }
            return (
              <ListRow
                title={<span className="font-mono">{entry.name}</span>}
                openLabel={`Edit ${entry.name}`}
                onOpen={() => edit(entry)}
                leading={leading}
                badges={badges}
                subtitle={entrySubtitle}
                menu={
                  <RowMenu
                    label={`Actions for ${entry.name}`}
                    items={[
                      { label: "Edit", icon: Pencil, onSelect: () => edit(entry) },
                      { label: "Revoke value", icon: ShieldOff, onSelect: () => void revoke(entry), disabled: !entry.configured, destructive: true, separated: true },
                      { label: "Delete entry", icon: Trash2, onSelect: () => void remove(entry), destructive: true },
                    ]}
                  />
                }
              />
            );
          }}
        />
      )}
      {children}
      <ResponsiveSheet
        open={draft !== null}
        onOpenChange={(open) => !open && closeDraft()}
        dismissible={!busy}
        title={draft?.id ? `Edit ${draft.name}` : draft?.secret === false ? "New variable" : "New secret"}
        description="New commands get the change; running commands keep their current value."
        error={typeof file === "object" && file ? file.problem : formError}
        footer={
          <>
            <Button type="button" variant="ghost" className={TOUCH_BUTTON} disabled={busy} onClick={closeDraft}>
              Cancel
            </Button>
            <Button type="submit" form="secret-form" className={TOUCH_BUTTON} disabled={busy || file === "reading"}>
              {busy ? "Saving…" : "Save entry"}
            </Button>
          </>
        }
      >
        {draft ? (
          <form
            id="secret-form"
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
            className="space-y-4"
          >
            <EntryForm
              key={draft.id ?? "new"}
              place={place}
              draft={draft}
              update={(change) => {
                setChanged(true);
                if ("value" in change || "kind" in change) setFile(null);
                setDraft((current) => (current ? { ...current, ...change } : current));
              }}
              busy={busy}
              file={file}
              onFile={(chosen) => {
                setFormError(null);
                setFile(chosen);
              }}
              saved={saved}
              onRetrySaved={retry}
              onRevealSaved={reveal}
              showSaved={showOnOpen}
            />
          </form>
        ) : null}
      </ResponsiveSheet>
      {dialog}
    </SettingsSection>
  );
}
