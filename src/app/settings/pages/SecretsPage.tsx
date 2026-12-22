/**
 * Settings → Secrets: account environment variables and protected
 * files that every agent command on the user's workers receives. One row per
 * entry; add and edit in a sheet; revoking or deleting asks first. How values
 * reach commands is in the manual
 * (https://docs.octomerge.dev/platform/shell-environment#secrets).
 *
 * Editing an entry added by hand shows and copies its saved value as a
 * project's Environment variables page does: a secret's value is hidden until
 * Show, which loads it (showing a secret's value asks for a recent sign-in:
 * "Confirm it's you", src/app/recent-sign-in.tsx), a variable's comes with
 * the list, and changing either replaces it when the entry is saved.
 *
 * An entry an administrator set through the admin API is read-only too,
 * marked "Set by an
 * administrator": its value stays hidden and the row has no actions, since only
 * an administrator replaces or deletes it.
 *
 * An entry added by hand has a lifetime: its row shows
 * it as one chip, and the sheet edits it with the Lifetime field under the
 * value.
 */
import { useEffect, useRef, useState } from "react";
import { Eye, EyeOff, FileKey, FileText, KeyRound, Pencil, Plus, ShieldCheck, ShieldOff, Terminal, Trash2, Variable } from "lucide-react";
import { OTTI_COMMANDS } from "@ricsam/r5d-api/command-names";
import { api, client, queryClient } from "@/api/client";
import { apiErrorCode, apiErrorMessage } from "@/api/api-error";
import { askForRecentSignIn, isRecentSignInRefusal, useRecentSignInGuard, useResumeAfterRecentSignIn } from "@/app/recent-sign-in";
import { formatSize } from "@/app/archive/archive-model";
import { SecretValueField } from "@/app/components/SecretValueField";
import { LifetimeChip, LifetimeField, lifetimeChoiceFields, lifetimeChoiceOf, lifetimeChoiceProblem, lifetimeEnded, NO_LIFETIME, useLifetimeDeadline, type LifetimeChoice } from "@/app/components/EnvLifetime";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import type { AccountEnvironmentMetadata, AccountEnvironmentUpdate } from "../../../../shared/account-settings";
import {
  CompactList,
  EmptyState,
  ErrorState,
  ListRow,
  LoadingState,
  ResponsiveSheet,
  RowMenu,
  SettingsPage,
  SettingsSection,
  StatusBadge,
  TOUCH_BUTTON,
  useConfirm,
} from "../settings-ui";

/**
 * An entry being added or edited: its fields, and whether its value field replaces the saved value: always for a new
 * entry, and for an edited one once its value changes (an unchanged one keeps it). Its lifetime is the one the sheet
 * shows, and `deadline` when the current value of an entry with a ttl goes.
 */
export type EntryDraft = Omit<AccountEnvironmentUpdate, "expiresAt" | "deleteAfter" | "ttl"> & { secret: boolean; replaceValue: boolean; lifetime: LifetimeChoice; deadline?: string | null };
type Draft = EntryDraft;
export const emptyDraft = (secret = true): Draft => ({ name: "", description: "", kind: "env", secret, value: "", replaceValue: true, lifetime: NO_LIFETIME });
/** What saving a draft sends: the value only when it replaces the saved one, and the lifetime the sheet shows. */
export function entryBody(draft: Draft): AccountEnvironmentUpdate {
  const { replaceValue, value, lifetime, deadline: _deadline, ...body } = draft;
  return { ...body, ...(replaceValue ? { value: value ?? "" } : {}), ...lifetimeChoiceFields(lifetime) };
}
const QUERY_KEY = ["getAccountWorkspaceSettings"];
const FIELD = "h-11 md:h-9";

/** An edited entry's saved value: a secret's stays `hidden` until Show, which loads it (a recent sign-in first, as for
 * every secret's value); a plain entry's comes with the list. */
export type SavedValue = { status: "hidden" } | { status: "loading" } | { status: "loaded"; value: string } | { status: "failed"; message: string };

/**
 * The saved value of entry `id` while its sheet is open; null without one. Loaded once `revealed` (Show), never as the
 * sheet opens: showing a secret's value asks a browser session for a recent sign-in, and a refusal for want of one
 * keeps it hidden while "Confirm it's you" asks (`onSignInRequired`). A direct request, never a query: the value lives
 * in this state alone, never in React Query's cache, and goes when the sheet closes (`id` undefined).
 */
function useSavedValue(id: string | undefined, revealed: boolean, onSignInRequired: () => void): { saved: SavedValue | null; retry: () => void } {
  const [state, setState] = useState<{ id: string; saved: SavedValue } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const signInRequired = useRef(onSignInRequired);
  signInRequired.current = onSignInRequired;
  useEffect(() => {
    if (!id || !revealed) {
      setState(null);
      return;
    }
    const controller = new AbortController();
    setState({ id, saved: { status: "loading" } });
    client
      .revealAccountEnvironmentValue({ params: { id }, abortSignal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted) setState({ id, saved: { status: "loaded", value: result.payload.value } });
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        if (isRecentSignInRefusal(apiErrorCode(cause))) {
          setState({ id, saved: { status: "hidden" } });
          signInRequired.current();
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

/** "12 lines, 1.2 KiB": what hidden file contents hold. */
function contentsSummary(value: string): string {
  const lines = value.split("\n").length - (value.endsWith("\n") ? 1 : 0);
  return `${lines} ${lines === 1 ? "line" : "lines"}, ${formatSize(new TextEncoder().encode(value).length)}`;
}

/**
 * The entry's fields: name, description, delivery, value and lifetime. An edited entry's `saved` value fills its
 * value field until the field changes: a secret's stays hidden until Show (`onRevealSaved` loads it), then masked or
 * shown, and copied with Copy, as a project's Environment variables page does.
 */
export function EntryForm({
  draft,
  update,
  busy,
  onFileError,
  saved = null,
  onRetrySaved,
  onRevealSaved,
  showSaved = false,
  withLifetime = true,
}: {
  draft: Draft;
  update: (change: Partial<Draft>) => void;
  busy: boolean;
  onFileError: (message: string) => void;
  /** The edited entry's saved value; null for a new entry, or one without a value. */
  saved?: SavedValue | null;
  onRetrySaved?: () => void;
  /** Loads a hidden saved value, as Show asks. */
  onRevealSaved?: () => void;
  /** Whether the saved value shows as the sheet opens: the person chose Show before confirming it's them. */
  showSaved?: boolean;
  withLifetime?: boolean;
}) {
  const isSecret = draft.secret !== false;
  const [valueVisible, setValueVisible] = useState(showSaved);
  // New contents (and plain non-secret files) are shown directly; saved secret contents stay hidden until Show.
  const [contentsVisible, setContentsVisible] = useState(showSaved || saved === null || !isSecret);
  // Keeping the saved value clears a file chosen to replace it from the file field too.
  const [fileField, setFileField] = useState(0);
  const keeping = !draft.replaceValue;
  const hidden = keeping && saved?.status === "hidden";
  const loading = keeping && saved?.status === "loading";
  const failed = keeping && saved?.status === "failed" ? saved : null;
  const value = keeping ? (saved?.status === "loaded" ? saved.value : "") : (draft.value ?? "");
  const showFileContents = !isSecret || contentsVisible;
  const change = (next: string) => update({ value: next, replaceValue: true });
  const keep = () => {
    update({ replaceValue: false, value: "" });
    setFileField((count) => count + 1);
  };
  // Show on a hidden saved value loads it, and shows it once it is here.
  const showValue = () => {
    if (hidden) {
      setValueVisible(true);
      onRevealSaved?.();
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
  ) : draft.id && !keeping && saved ? (
    <div className="flex flex-wrap items-center justify-between gap-x-2 text-xs text-muted-foreground">
      <span>Saving replaces the saved value.</span>
      <Button type="button" variant="ghost" size="sm" className="h-11 text-xs md:h-6" disabled={busy} onClick={keep}>
        Keep the saved value
      </Button>
    </div>
  ) : null;
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="secret-name">Environment variable name</Label>
        <Input
          id="secret-name"
          value={draft.name}
          maxLength={128}
          pattern="[A-Za-z_][A-Za-z0-9_]*"
          required
          disabled={busy}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          className={`${FIELD} font-mono`}
          onChange={(event) => update({ name: event.target.value })}
          placeholder="KUBECONFIG"
        />
      </div>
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
          placeholder="Kubernetes configuration for my development cluster"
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
            ? "Hidden in Settings and otti, and masked as [redacted] in shell output and search."
            : "Visible in Settings, otti, and shell output (not masked)."}
        </p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="secret-kind">Delivery</Label>
        <select
          id="secret-kind"
          className={`block w-full rounded-md border bg-background px-3 text-sm ${FIELD}`}
          value={draft.kind}
          disabled={busy}
          onChange={(event) => update({ kind: event.target.value as "env" | "file" })}
        >
          <option value="env">Environment variable</option>
          <option value="file">{isSecret ? "Protected file; the variable holds its path" : "File; the variable holds its path"}</option>
        </select>
      </div>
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
                const file = event.target.files?.[0];
                if (!file) return;
                if (file.size > 1048576) {
                  onFileError("Secret files must be at most 1 MiB.");
                  return;
                }
                void file.text().then(change);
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
              maxLength={1048576}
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
              visible={valueVisible && !hidden}
              onChange={change}
              onToggleVisibility={showValue}
              placeholder={placeholder}
              copyable={!hidden}
              compact
              disabled={busy || loading}
              autoComplete="new-password"
              maxLength={1048576}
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
                maxLength={1048576}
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
      {withLifetime ? (
        <LifetimeField value={draft.lifetime} onChange={(lifetime) => update({ lifetime })} disabled={busy} deadline={draft.deadline} />
      ) : null}
    </div>
  );
}

export function SecretsPage() {
  const query = api.getAccountWorkspaceSettings.useQuery({ queryKey: QUERY_KEY, queryData: {} });
  // An entry whose lifetime ends while the page is open leaves the list then, and the list is
  // read again: the server already leaves it out.
  const [, setDeadlineTick] = useState(0);
  const loaded = query.data?.status === 200 ? query.data.payload.entries : null;
  useLifetimeDeadline(loaded?.map((entry) => entry.deleteAfter) ?? [], () => {
    setDeadlineTick((tick) => tick + 1);
    void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
  });
  const entries = loaded ? loaded.filter((entry) => !lifetimeEnded(entry)) : null;
  const [draft, setDraft] = useState<Draft | null>(null);
  // The entry whose saved value the open sheet shows: a secret's loads on Show (`revealed`); plain entries already carry their value.
  const [savedId, setSavedId] = useState<string>();
  const [revealed, setRevealed] = useState(false);
  // Back from "Confirm it's you" for Show: the value shows as the sheet opens, not only loads.
  const [showOnOpen, setShowOnOpen] = useState(false);
  const [inlineSaved, setInlineSaved] = useState<SavedValue | null>(null);
  // Showing a secret's value asks for a recent sign-in: back from "Confirm it's you", the entry's sheet opens shown.
  const signInFirst = (id: string) => askForRecentSignIn({ what: "show this secret's value", resume: `secrets:reveal:${id}` });
  const guard = useRecentSignInGuard();
  const { saved: revealedSaved, retry } = useSavedValue(draft ? savedId : undefined, revealed, () => {
    setRevealed(false);
    if (savedId) signInFirst(savedId);
  });
  const saved = inlineSaved ?? revealedSaved;
  const reveal = () => {
    if (!savedId || !guard({ what: "show this secret's value", resume: `secrets:reveal:${savedId}` })) return;
    setRevealed(true);
  };
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const { confirm, dialog } = useConfirm();

  const refresh = () => queryClient.invalidateQueries({ queryKey: QUERY_KEY });
  const openDraft = (next: Draft, savedValueOf?: string, knownValue?: string | null) => {
    setFormError(null);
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
  const edit = (entry: AccountEnvironmentMetadata) => {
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
      },
      entry.configured && (entry.secret || typeof entry.value !== "string") ? entry.id : undefined,
      !entry.secret && typeof entry.value === "string" ? entry.value : null,
    );
    // A plain entry's value is no secret: it loads as the sheet opens.
    if (!entry.secret) setRevealed(true);
  };
  // Back from "Confirm it's you" for a secret's Show: its sheet opens with the value loading.
  useResumeAfterRecentSignIn(entries ? "secrets:reveal" : null, (id) => {
    const entry = entries?.find((candidate) => candidate.id === id && !candidate.setByAdministrator);
    if (!entry) return;
    edit(entry);
    setRevealed(true);
    setShowOnOpen(true);
  });

  const save = async () => {
    if (!draft) return;
    // A deletion date that passed while the sheet was open is refused here, as the server would.
    const problem = lifetimeChoiceProblem(draft.lifetime);
    if (problem) {
      setFormError(problem);
      return;
    }
    const body = entryBody(draft);
    setBusy(true);
    setFormError(null);
    try {
      await client.saveAccountEnvironmentEntry({ body });
      await refresh();
      closeDraft();
      toast(`${body.name} saved`, { description: "New jobs receive it." });
    } catch (cause) {
      setFormError(apiErrorMessage(cause, "Could not save the entry."));
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (entry: AccountEnvironmentMetadata) => {
    const confirmed = await confirm({
      title: `Revoke the value of ${entry.name}?`,
      description: (
        <>
          <p>New jobs no longer receive it. The entry stays, so you can save a new value later.</p>
          <p>Copies already made on machines remain: rotate the credential at its provider if it may have leaked.</p>
        </>
      ),
      confirmLabel: "Revoke value",
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await client.revokeAccountEnvironmentEntry({ params: { id: entry.id } });
      await refresh();
      toast(`${entry.name}'s value revoked`, { description: "New jobs no longer receive it." });
    } catch (cause) {
      toast.error(`Could not revoke ${entry.name}`, apiErrorMessage(cause, "Try again."));
    }
  };

  const remove = async (entry: AccountEnvironmentMetadata) => {
    const confirmed = await confirm({
      title: `Delete ${entry.name}?`,
      description: (
        <>
          <p>The entry and its saved value are removed. New jobs no longer receive it.</p>
          <p>Copies already made on machines remain: rotate the credential at its provider if it may have leaked.</p>
        </>
      ),
      confirmLabel: "Delete entry",
      destructive: true,
    });
    if (!confirmed) return;
    try {
      await client.deleteAccountEnvironmentEntry({ params: { id: entry.id } });
      await refresh();
      toast(`${entry.name} deleted`);
    } catch (cause) {
      toast.error(`Could not delete ${entry.name}`, apiErrorMessage(cause, "Try again."));
    }
  };

  const envListCmd = `${OTTI_COMMANDS.cli} account env list`;
  const secretsListCmd = `${OTTI_COMMANDS.cli} account secrets list`;

  return (
    <SettingsPage
      title="Secrets & variables"
      description="Secrets, environment variables, and files that every agent command on your workers receives. Secrets are hidden and masked in shell output; plain environment variables stay visible."
      docs={{ page: "platform/shell-environment", anchor: "secrets" }}
    >
      <SettingsSection
        title="Secrets and variables"
        actions={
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
        }
      >
        {query.isError && !entries ? (
          <ErrorState message={apiErrorMessage(query.error, "Could not load your secrets.")} onRetry={() => void query.refetch()} />
        ) : !entries ? (
          <LoadingState label="Loading secrets…" />
        ) : (
          <CompactList
            items={entries}
            label="Secrets"
            getKey={(entry) => entry.id}
            search={{ placeholder: "Search secrets", text: (entry) => `${entry.name} ${entry.description}` }}
            empty={<EmptyState>No secrets yet. Add one for credentials your agents' commands need.</EmptyState>}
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
              const entrySubtitle = plainInlineValue ? (
                <span className="inline-flex min-w-0 flex-wrap items-baseline gap-x-2">
                  <span className="truncate font-mono text-foreground">{plainInlineValue}</span>
                  <span className="truncate">{entry.description}</span>
                </span>
              ) : (
                entry.description
              );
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
        <div className="mt-4 min-w-0 space-y-2.5 rounded-lg border bg-muted/40 p-3.5 sm:p-4">
          <div className="space-y-1">
            <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Terminal aria-hidden className="size-4 shrink-0 text-cyan-700 dark:text-cyan-400" />
              List names and lifetimes from the CLI
            </p>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Agents and scripts can list environment variables and protected files; secret values are never printed.
            </p>
          </div>
          <div className="grid min-w-0 gap-2 sm:grid-cols-2">
            {[
              { cmd: envListCmd, sub: "Environment variable names, descriptions & lifetimes", label: "Copy env list command" },
              { cmd: secretsListCmd, sub: "Protected file variables, sizes & lifetimes", label: "Copy secrets list command" },
            ].map((item) => (
              <div key={item.cmd} className="flex min-w-0 items-center justify-between gap-2 rounded-md border bg-background px-3 py-2">
                <div className="min-w-0">
                  <code className="block truncate font-mono text-xs text-foreground">{item.cmd}</code>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">{item.sub}</p>
                </div>
                <CopyButton text={item.cmd} variant="ghost" size="icon-sm" title={item.label} copiedTitle="Copied" className="shrink-0" />
              </div>
            ))}
          </div>
        </div>
      </SettingsSection>
      <ResponsiveSheet
        open={draft !== null}
        onOpenChange={(open) => !open && closeDraft()}
        dismissible={!busy}
        title={draft?.id ? `Edit ${draft.name}` : draft?.secret === false ? "New variable" : "New secret"}
        description="New jobs receive the change; running jobs keep their current value."
        footer={
          <>
            <Button type="button" variant="ghost" className={TOUCH_BUTTON} disabled={busy} onClick={closeDraft}>
              Cancel
            </Button>
            <Button type="submit" form="secret-form" className={TOUCH_BUTTON} disabled={busy}>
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
              draft={draft}
              update={(change) => setDraft((current) => (current ? { ...current, ...change } : current))}
              busy={busy}
              onFileError={setFormError}
              saved={saved}
              onRetrySaved={retry}
              onRevealSaved={reveal}
              showSaved={showOnOpen}
            />
            {formError ? (
              <p role="alert" className="text-sm text-destructive">
                {formError}
              </p>
            ) : null}
          </form>
        ) : null}
      </ResponsiveSheet>
      {dialog}
    </SettingsPage>
  );
}
