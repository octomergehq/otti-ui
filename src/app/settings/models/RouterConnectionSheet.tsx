/**
 * An Open LLM Router connection, opened from its row's menu in
 * Settings → Models: the router account it was granted by, its status,
 * manifest revision, last sync and last error, the models of the person's
 * subscriptions there with each one's Default effort (saved at once; it
 * outlasts Refresh and Reconnect), and
 * its actions: Refresh (what changed, then Apply or Keep), Disconnect,
 * Reconnect, Manage in router, Test model, Rename and Delete. Its base URL,
 * headers and models are the router's, so the manual edit form never opens
 * for it. Inside the desktop app, Refresh, Disconnect and Reconnect open the
 * person's browser, where this sheet does it by itself (`action`).
 */
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { CheckCircle2, ExternalLink, Loader2, Plug, RefreshCw, TextCursorInput, Trash2, Unplug, XCircle } from "lucide-react";
import { api } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { clearDialogErrors, toast } from "@/components/ui/toast";
import { inDesktop } from "@/app/desktop/bridge";
import { MODEL_EFFORT_LABELS, type ModelEffort } from "@ricsam/r5d-api/model-efforts";
import type { OpenLlmRouterRefresh } from "../../../../shared/open-llm-router";
import { ResponsiveSheet, StatusBadge, TOUCH_BUTTON, formatDateTime, formatRelativeTime, useConfirm } from "../settings-ui";
import { routerStatus, connectionDefaultEfforts, connectionModels, type ConnectionEntry, type RouterEntryInfo } from "./connections";
import { refreshAiProviderQueries, useModelTest, type ModelTestResult } from "./provider-api";
import { ManageInRouterLink, RouterClashList } from "./RouterClashList";
import { ROUTER_DEFAULT_LABEL, RouterModelTable } from "./RouterModelTable";
import { connectedAs, refreshRouterQueries, routerActionInBrowser, startRouterConnection, type RouterConnectionAction } from "./router-api";
import { PRODUCT_NAME } from "@/app/product-name";

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 sm:grid sm:grid-cols-[9rem_1fr] sm:gap-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-sm [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

/** The chosen default efforts with one model's changed: `effort` undefined goes back to the router's default. */
function withChosen(chosen: Record<string, ModelEffort>, modelId: string, effort: ModelEffort | undefined): Record<string, ModelEffort> {
  const { [modelId]: _previous, ...rest } = chosen;
  return effort ? { ...rest, [modelId]: effort } : rest;
}

/** One short request to one of the connection's models, through Open LLM Router: what it answers, and what its error means. */
function RouterModelTest({ entry, disabled }: { entry: ConnectionEntry; disabled: boolean }) {
  const id = useId();
  const models = connectionModels(entry);
  const [modelId, setModelId] = useState(models[0]?.modelId ?? "");
  const [result, setResult] = useState<ModelTestResult | null>(null);
  const { test, isPending } = useModelTest();
  if (!models.length) return null;
  const run = async () => {
    setResult(null);
    setResult(await test({ provider: "openai_compatible", connectionId: entry.connection.id, modelId, prompt: "Reply with a short one-line greeting." }));
  };
  return (
    <section aria-labelledby={`${id}-heading`} className="min-w-0 space-y-2">
      <h3 id={`${id}-heading`} className="text-sm font-medium">
        Test a model
      </h3>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <label htmlFor={`${id}-model`} className="sr-only">
          Model to test
        </label>
        <select
          id={`${id}-model`}
          className="h-11 w-full min-w-0 max-w-full rounded-md border bg-background px-2 text-base sm:w-auto md:h-8 md:text-sm"
          value={modelId}
          disabled={isPending}
          onChange={(event) => {
            setModelId(event.target.value);
            setResult(null);
          }}
        >
          {models.map((model) => (
            <option key={model.modelId} value={model.modelId}>
              {model.displayName ? `${model.displayName} (${model.modelId})` : model.modelId}
            </option>
          ))}
        </select>
        <Button type="button" variant="outline" size="sm" className={TOUCH_BUTTON} disabled={disabled || isPending || !modelId} onClick={() => void run()}>
          {isPending ? <Loader2 aria-hidden className="animate-spin" /> : null}
          Test model
        </Button>
      </div>
      {result ? (
        <p role="status" className={`flex min-w-0 gap-1.5 text-xs [overflow-wrap:anywhere] ${result.success ? "text-emerald-700 dark:text-emerald-400" : "text-destructive"}`}>
          {result.success ? <CheckCircle2 aria-hidden className="mt-px size-3.5 shrink-0" /> : <XCircle aria-hidden className="mt-px size-3.5 shrink-0" />}
          <span>{result.success ? `It answered: ${result.output?.trim() || "(empty)"}` : result.error}</span>
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">Sends one short prompt through Open LLM Router, as chats do.</p>
      )}
    </section>
  );
}

export function RouterConnectionSheet({
  entry,
  router,
  entries,
  action,
  onClose,
  onRename,
  onDelete,
}: {
  entry: ConnectionEntry;
  router: RouterEntryInfo;
  entries: readonly ConnectionEntry[];
  /** What the person chose in the desktop app, done as the sheet opens. */
  action?: RouterConnectionAction;
  onClose: () => void;
  onRename: () => void;
  onDelete: () => void;
}) {
  const connection = router.view;
  const preview = api.previewOpenLlmRouterRefresh.useMutation();
  const apply = api.applyOpenLlmRouterRefresh.useMutation();
  const disconnect = api.disconnectOpenLlmRouterConnection.useMutation();
  const setDefaultEffort = api.setAiProviderModelDefaultEffort.useMutation();
  const { confirm, dialog } = useConfirm();
  const [changes, setChanges] = useState<OpenLlmRouterRefresh | null>(null);
  const [starting, setStarting] = useState(false);
  // A model's default effort being saved, shown chosen until the connections refresh.
  const [pendingEffort, setPendingEffort] = useState<{ modelId: string; effort: ModelEffort | undefined } | null>(null);
  const status = routerStatus(router);
  const busy = preview.isPending || apply.isPending || disconnect.isPending || starting;
  const params = { connectionId: connection.connectionId };
  const account = connectedAs(connection.account);
  const imported = connection.models.filter((model) => model.imported).length;
  const chosenEfforts = connectionDefaultEfforts(entry);
  const shownEfforts = pendingEffort ? withChosen(chosenEfforts, pendingEffort.modelId, pendingEffort.effort) : chosenEfforts;

  // A model's Default effort: saved at once, for the next chat or agent that names it without an effort.
  const chooseDefaultEffort = async (modelId: string, effort: ModelEffort | undefined) => {
    if (pendingEffort) return;
    clearDialogErrors();
    setPendingEffort({ modelId, effort });
    const row = connection.models.find((model) => model.modelId === modelId);
    const routerDefault = row?.defaultEffort;
    const label = row?.name ?? modelId;
    try {
      await setDefaultEffort.mutateAsync({ params: { provider: "openai_compatible", connectionId: connection.connectionId }, body: { modelId, effort: effort ?? null } });
      await refreshAiProviderQueries();
      toast(
        effort
          ? `${label} runs at ${MODEL_EFFORT_LABELS[effort]} by default`
          : `${label} runs at ${ROUTER_DEFAULT_LABEL}${routerDefault ? `, ${MODEL_EFFORT_LABELS[routerDefault]}` : ""}`,
        { description: "When a chat or agent names it without an effort, from the next message on." },
      );
    } catch (error) {
      toast.error("Could not change the default effort", apiErrorMessage(error, "Failed to change the default effort"));
    } finally {
      setPendingEffort(null);
    }
  };

  const readChanges = async (quiet = false) => {
    if (!quiet) clearDialogErrors();
    try {
      const result = (await preview.mutateAsync({ params, body: {} })).payload;
      if (result.unchanged) {
        // The server recorded the check (the manifest it read and when): show the new last sync and "connected as".
        setChanges(null);
        await refreshRouterQueries();
        if (!quiet) toast(`${entry.connection.name} is up to date`, { description: `Its models haven't changed since ${PRODUCT_NAME} last read them.` });
      } else setChanges(result);
    } catch (error) {
      toast.error("Could not refresh", apiErrorMessage(error, "Refresh failed"));
      await refreshRouterQueries();
    }
  };
  const onApply = async () => {
    if (!changes) return;
    clearDialogErrors();
    try {
      await apply.mutateAsync({ params, body: { revision: changes.revision } });
      setChanges(null);
      await refreshRouterQueries();
      toast(`Updated ${entry.connection.name}`, { description: "Its models are up to date." });
    } catch (error) {
      toast.error("Could not apply the changes", apiErrorMessage(error, "Apply failed"));
      setChanges(null);
      await refreshRouterQueries();
    }
  };
  const runDisconnect = async () => {
    clearDialogErrors();
    try {
      const result = (await disconnect.mutateAsync({ params, body: {} })).payload;
      await refreshRouterQueries();
      toast(result.status === "disconnected" ? `Disconnected ${entry.connection.name}` : `${entry.connection.name} is disconnecting`, {
        description: result.status === "disconnected" ? `${PRODUCT_NAME} revoked its access in Open LLM Router.` : `Open LLM Router can't be reached; ${PRODUCT_NAME} revokes its access as soon as it can. It isn't used meanwhile.`,
      });
    } catch (error) {
      toast.error("Could not disconnect", apiErrorMessage(error, "Disconnect failed"));
      await refreshRouterQueries();
    }
  };
  const onDisconnect = async () => {
    const confirmed = await confirm({
      title: `Disconnect ${entry.connection.name}?`,
      description: (
        <>
          <p>{PRODUCT_NAME} revokes its grant in Open LLM Router. Requests already running finish; new ones fail with "Reconnect Open LLM Router", and nothing falls back to another provider.</p>
          <p>The connection stays in Settings → Models, so chats keep their model choice; Reconnect makes it work again, or delete it.</p>
        </>
      ),
      confirmLabel: "Disconnect",
      destructive: true,
    });
    if (confirmed) await runDisconnect();
  };
  const onReconnect = async () => {
    clearDialogErrors();
    setStarting(true);
    try {
      await startRouterConnection(connection.connectionId);
    } catch (error) {
      setStarting(false);
      toast.error("Could not connect to Open LLM Router", error instanceof Error ? error.message : "Connecting failed");
    }
  };
  // The server lets only a browser session do these, which the desktop app's window isn't: the person's browser does.
  const run = (what: RouterConnectionAction) => {
    if (inDesktop) return void routerActionInBrowser(what, connection.connectionId);
    if (what === "refresh") void readChanges();
    else if (what === "reconnect") void onReconnect();
    else void (connection.status === "revocation_pending" ? runDisconnect() : onDisconnect());
  };
  const runNow = useRef(action);
  useEffect(() => {
    if (!runNow.current) return;
    run(runNow.current);
    runNow.current = undefined;
  }, []);

  return (
    <ResponsiveSheet
      open
      onOpenChange={(open) => !open && onClose()}
      fullScreen
      dismissible={!busy}
      title={entry.connection.name}
      description={
        <span className="inline-flex flex-wrap items-center gap-2">
          Open LLM Router
          <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
        </span>
      }
    >
      <div className="min-w-0 space-y-5">
        {!router.available ? (
          <p role="status" className="rounded-lg border border-amber-500/40 bg-amber-500/5 px-3 py-2.5 text-sm">
            Open LLM Router isn't configured on this installation, so this connection's requests fail. You can rename or delete it.
          </p>
        ) : null}

        <dl className="min-w-0 space-y-2">
          {account ? <Detail label="Connected as">{account}</Detail> : null}
          <Detail label="Status">{status.label}</Detail>
          {connection.manifestRevision ? (
            <Detail label="Manifest revision">
              <code className="font-mono text-xs" title={connection.manifestRevision}>
                {connection.manifestRevision.slice(0, 12)}
              </code>
            </Detail>
          ) : null}
          <Detail label="Last sync">
            {connection.manifestSyncedAt ? <span title={formatDateTime(connection.manifestSyncedAt)}>{formatRelativeTime(connection.manifestSyncedAt)}</span> : "Never"}
          </Detail>
          {connection.lastError ? (
            <Detail label="Last error">
              <span className="text-destructive">{connection.lastError}</span>
            </Detail>
          ) : null}
        </dl>

        {router.available ? (
          <div className="flex flex-wrap gap-2">
            {connection.status === "active" ? (
              <>
                <Button type="button" variant="outline" size="sm" className={TOUCH_BUTTON} disabled={busy} onClick={() => run("refresh")}>
                  {preview.isPending ? <Loader2 aria-hidden className="animate-spin" /> : inDesktop ? <ExternalLink aria-hidden /> : <RefreshCw aria-hidden />}
                  Refresh
                </Button>
                <Button type="button" variant="outline" size="sm" className={TOUCH_BUTTON} disabled={busy} onClick={() => run("disconnect")}>
                  {inDesktop ? <ExternalLink aria-hidden /> : <Unplug aria-hidden />}
                  Disconnect
                </Button>
              </>
            ) : null}
            {connection.status === "revocation_pending" ? (
              <Button type="button" variant="outline" size="sm" className={TOUCH_BUTTON} disabled={busy} onClick={() => run("disconnect")}>
                {inDesktop ? <ExternalLink aria-hidden /> : <Unplug aria-hidden />}
                Try disconnecting again
              </Button>
            ) : null}
            {connection.status !== "revocation_pending" ? (
              <Button type="button" variant={connection.status === "active" ? "outline" : "default"} size="sm" className={TOUCH_BUTTON} disabled={busy} onClick={() => run("reconnect")}>
                {starting ? <Loader2 aria-hidden className="animate-spin" /> : inDesktop ? <ExternalLink aria-hidden /> : <Plug aria-hidden />}
                Reconnect
              </Button>
            ) : null}
            {connection.manageUrl ? <ManageInRouterLink href={connection.manageUrl} /> : null}
          </div>
        ) : null}

        {changes ? (
          <section aria-label="What changed in Open LLM Router" className="min-w-0 space-y-3 rounded-lg border bg-muted/30 p-3">
            <p className="text-sm font-medium">What changed in Open LLM Router</p>
            <ul className="list-disc space-y-0.5 pl-5 text-sm [overflow-wrap:anywhere]">
              {changes.changes.length ? changes.changes.map((change, index) => <li key={`${change.key ?? "manifest"}-${index}`}>{change.text}</li>) : <li>Only the revision changed.</li>}
            </ul>
            <RouterClashList clashes={changes.clashes} entries={entries} onRenamed={() => readChanges(true)} />
            <RouterModelTable models={changes.models} defaultEfforts={chosenEfforts} emptyText={`None of its models can be imported now; ${PRODUCT_NAME} keeps the models it has.`} />
            <p className="text-xs text-muted-foreground">
              A model a chat or default chose that is no longer offered is refused when it runs, never swapped for another. Your default efforts stay as they are.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                className={TOUCH_BUTTON}
                disabled={busy || !changes.models.some((model) => model.imported) || changes.clashes.length > 0}
                onClick={() => void onApply()}
              >
                {apply.isPending ? <Loader2 aria-hidden className="animate-spin" /> : null}
                Apply changes
              </Button>
              <Button type="button" size="sm" variant="outline" className={TOUCH_BUTTON} disabled={busy} onClick={() => setChanges(null)}>
                Keep current models
              </Button>
            </div>
          </section>
        ) : null}

        <section aria-label="Models" className="min-w-0 space-y-2">
          <h3 className="text-sm font-medium">
            Models <span className="font-normal text-muted-foreground">({imported} imported)</span>
          </h3>
          <p className="text-xs text-muted-foreground">
            A model's default effort is what chats and agents that name it without an effort run it at. Choose your own, or keep {ROUTER_DEFAULT_LABEL}; your choice stays
            through Refresh and Reconnect.
          </p>
          <RouterModelTable
            models={connection.models}
            defaultEfforts={shownEfforts}
            onChooseDefaultEffort={(modelId, effort) => void chooseDefaultEffort(modelId, effort)}
            pendingModelId={pendingEffort?.modelId ?? null}
            emptyText={`${PRODUCT_NAME} has no readable description of its models.`}
          />
        </section>

        {router.available && connection.status === "active" ? <RouterModelTest entry={entry} disabled={busy} /> : null}

        <div className="flex flex-wrap gap-2 border-t pt-4">
          <Button type="button" variant="outline" size="sm" className={TOUCH_BUTTON} disabled={busy} onClick={onRename}>
            <TextCursorInput aria-hidden />
            Rename
          </Button>
          <Button type="button" variant="outline" size="sm" className={`${TOUCH_BUTTON} text-destructive hover:text-destructive`} disabled={busy} onClick={onDelete}>
            <Trash2 aria-hidden />
            Delete
          </Button>
        </div>
      </div>
      {dialog}
    </ResponsiveSheet>
  );
}
