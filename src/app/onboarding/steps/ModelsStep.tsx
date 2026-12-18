/**
 * Step 1, Models: the model access agents use.
 *
 * The first choice is the person's own agents: Connect your agents opens
 * Settings → Your agents in a new
 * tab, where the command that starts Otti Connect on their computer is; back
 * here, the step reads the connections again when its tab is focused, and Your
 * agents, the account's default once it offers an agent and no other
 * connection is (`defaultWhenNone`), marks the step done. It names the agents
 * only as examples. A server that doesn't connect agent hosts (`available`
 * false) leaves it out.
 *
 * Then "or" and the others. Where this r5d has Open LLM Router's client
 * (the same condition as Settings → Models):
 * Connect your models via Open LLM Router opens the router in a window, a tab
 * on phones (`router-window.ts`), where the person approves. Back here, the
 * router flow's preview shows the models before Finish saves anything, with the clashes and
 * the default choice it handles. Then "or" and Add an API key,
 * which opens the sheets Settings → Models adds a key with, under the same
 * rule that model IDs are unique across connections. Without the router's
 * client: Add connection and those sheets.
 *
 * Either way the step lists the models chats can use, with their efforts,
 * from every enabled connection, and nothing of how the router works. A
 * connection added while none is the default becomes it, and the
 * step is done.
 */
import { useEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { ArrowRight, ExternalLink, KeyRound, Loader2, Plus } from "lucide-react";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { useAgentHosts } from "@/app/settings/agents/agent-hosts-api";
import { OTTI_CONNECT } from "@/app/settings/agents/agent-names";
import { OttiConnectMark } from "@/app/settings/agents/agent-parts";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/app/settings/settings-ui";
import { annotateConnections, connectionDetail, connectionKindLabel, connectionModels, connectionNameSaysKind, listConnections, type ConnectionEntry } from "@/app/settings/models/connections";
import { ConnectionSheets, useConnectionSaved, type ConnectionSheet } from "@/app/settings/models/ConnectionSheets";
import { RouterPreviewSheet } from "@/app/settings/models/RouterPreviewSheet";
import { ManageInRouterLink } from "@/app/settings/models/RouterClashList";
import { ROUTER_RESULT_TEXT } from "@/app/settings/models/router-api";
import { inDesktop } from "@/app/desktop/bridge";
import { ModelMakerMark } from "@/app/components/ModelMakerMark";
import { modelMakerOf } from "../../../../shared/model-maker";
import { MODEL_EFFORT_LABELS } from "@ricsam/r5d-api/model-efforts";
import { modelLabel } from "../../../../shared/model-catalog";
import { cn } from "@/lib/utils";
import { routerOpensInTab, type RouterWindow } from "../router-window";
import { Callout, STEP_BUTTON, StepFooter, StepLead } from "../onboarding-ui";
import type { StepContext } from "../step-context";
import { PRODUCT_NAME } from "@/app/product-name";
import routerMark from "../../../landing/assets/open-llm-router.png";

/** One enabled connection's models, by ID, with the efforts each accepts and its default. */
function ConnectionModels({ entry, defaultModelId }: { entry: ConnectionEntry; defaultModelId: string | null }) {
  const models = connectionModels(entry);
  const headingId = `models-${entry.key}`;
  // The account's default model: the one chosen, else the default connection's first.
  const accountDefault = entry.connection.isDefault ? (models.find((model) => model.modelId === defaultModelId) ?? models[0]) : undefined;
  // Each model's maker, for its mark; once any has one, the others keep its space, so the names line up.
  const makers = models.map((model) =>
    modelMakerOf({ displayName: model.displayName, modelId: model.modelId, connectionName: entry.connection.name, connectionKind: entry.type }),
  );
  const marked = makers.some(Boolean);
  return (
    <section aria-labelledby={headingId} className="min-w-0 space-y-2">
      <h4 id={headingId} className="text-sm font-medium [overflow-wrap:anywhere]">
        {entry.connection.name}{" "}
        <span className="font-normal text-muted-foreground">
          {connectionNameSaysKind(entry) ? "" : `· ${connectionKindLabel(entry)} `}· {models.length === 1 ? "1 model" : `${models.length} models`}
        </span>
      </h4>
      {entry.connection.modelCatalogUnreadable ? (
        <p className="text-sm text-muted-foreground">Its models can't be read until the connection is saved again in Settings → Models.</p>
      ) : models.length ? (
        <ul aria-labelledby={headingId} className="min-w-0 divide-y overflow-hidden rounded-lg border bg-card">
          {models.map((model, index) => (
            <li key={model.modelId} className="flex min-w-0 flex-col gap-1 px-3 py-2 sm:flex-row sm:items-center sm:gap-3">
              <span className="min-w-0 flex-1">
                <span className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-medium">
                  <span className="flex min-w-0 items-center gap-2">
                    {marked ? <ModelMakerMark maker={makers[index]} reserve /> : null}
                    <span className="min-w-0 truncate">{modelLabel(model)}</span>
                  </span>
                  {model === accountDefault ? <StatusBadge tone="info">Default</StatusBadge> : null}
                </span>
                {modelLabel(model) !== model.modelId ? (
                  <span className={cn("block truncate font-mono text-xs text-muted-foreground", marked && "pl-5.5")}>{model.modelId}</span>
                ) : null}
              </span>
              <span
                className="flex flex-wrap items-center gap-1"
                aria-label={model.efforts.length ? `Efforts: ${model.efforts.map((effort) => MODEL_EFFORT_LABELS[effort]).join(", ")}` : "No effort setting"}
              >
                {model.efforts.length ? (
                  model.efforts.map((effort) => (
                    <code
                      key={effort}
                      title={effort === model.defaultEffort ? "Its default effort" : undefined}
                      className={cn("rounded px-1.5 py-0.5 font-mono text-[11px]", effort === model.defaultEffort ? "border border-foreground/40 text-foreground" : "bg-muted text-muted-foreground")}
                    >
                      {effort}
                    </code>
                  ))
                ) : (
                  <span className="text-xs text-muted-foreground">No effort setting</span>
                )}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No models yet: add them in its form in Settings → Models.</p>
      )}
    </section>
  );
}

const CHOICE_BUTTON = "h-auto min-h-14 w-full justify-start gap-3 whitespace-normal px-4 py-3 text-left";

function OrDivider() {
  return (
    <div aria-hidden className="flex items-center gap-3 text-xs text-muted-foreground">
      <span className="h-px flex-1 bg-border" />
      or
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}

/** The first way to models: the person's own agents, through Settings → Your agents in a new tab. */
function AgentsChoice({ primary }: { primary: boolean }) {
  return (
    <Button asChild size="lg" variant={primary ? "default" : "outline"} className={CHOICE_BUTTON}>
      <a href={APP_ROUTE_PATHS.settingsAgents} target="_blank" rel="noopener noreferrer">
        <span className="min-w-0 flex-1 space-y-1">
          <span className="block text-[15px] font-medium leading-snug">Connect your agents</span>
          <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm font-normal opacity-80">
            Such as Claude Code and Codex, via
            <span className="flex items-center gap-1.5">
              <OttiConnectMark className="size-[18px]" />
              <span className="font-medium">{OTTI_CONNECT.name}</span>
            </span>
          </span>
        </span>
        <ExternalLink aria-hidden className="size-4 shrink-0 opacity-70" />
        <span className="sr-only"> (opens Settings → Your agents in a new tab)</span>
      </a>
    </Button>
  );
}

/**
 * The ways to models, "or" between them: the person's own agents first, where
 * the server connects agent hosts, then Open LLM Router, then an API key added
 * here.
 */
function ProviderChoice({
  agents,
  addProviders,
  starting,
  connected,
  surface,
  onRouter,
  onApiKey,
}: {
  agents: boolean;
  addProviders: Ref<HTMLButtonElement>;
  starting: boolean;
  connected: boolean;
  surface: "window" | "tab";
  onRouter: () => void;
  onApiKey: () => void;
}) {
  return (
    <div className="min-w-0 max-w-xl space-y-3">
      {agents ? (
        <>
          <AgentsChoice primary={!connected} />
          <OrDivider />
        </>
      ) : null}
      <div className="space-y-1.5">
        <Button
          ref={addProviders}
          type="button"
          size="lg"
          variant={connected || agents ? "outline" : "default"}
          className={CHOICE_BUTTON}
          disabled={starting}
          onClick={onRouter}
        >
          <span className="min-w-0 flex-1 space-y-1">
            <span className="block text-[15px] font-medium leading-snug">Connect your models</span>
            <span className="flex items-center gap-1.5 text-sm font-normal opacity-80">
              via
              <img src={routerMark} alt="" className="size-[18px]" />
              <span className="font-medium">Open LLM Router</span>
            </span>
          </span>
          {starting ? <Loader2 aria-hidden className="size-4 shrink-0 animate-spin" /> : <ExternalLink aria-hidden className="size-4 shrink-0 opacity-70" />}
          <span className="sr-only"> (opens in a new {surface})</span>
        </Button>
      </div>
      <OrDivider />
      <Button type="button" variant="outline" className={cn(STEP_BUTTON, "w-full")} onClick={onApiKey}>
        <KeyRound aria-hidden />
        Add an API key
      </Button>
    </div>
  );
}

/** Moves focus to an element when it appears, without scrolling: the next control after the one that went away. */
function useFocusOnMount<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => ref.current?.focus({ preventScroll: true }), []);
  return ref;
}

/** While the router's window is open: finish there, with Reopen and Cancel. */
function WaitingCallout({ surface, onReopen, onCancel }: { surface: "window" | "tab"; onReopen: () => void; onCancel: () => void }) {
  const reopen = useFocusOnMount<HTMLButtonElement>();
  return (
    <Callout
      tone="info"
      role="status"
      icon={Loader2}
      iconClassName="motion-safe:animate-spin"
      title={`Finish in the Open LLM Router ${surface}`}
      actions={
        <>
          <Button ref={reopen} type="button" variant="outline" size="sm" className={STEP_BUTTON} onClick={onReopen}>
            {surface === "tab" ? "Open the tab again" : "Reopen window"}
          </Button>
          <Button type="button" variant="ghost" size="sm" className={STEP_BUTTON} onClick={onCancel}>
            Cancel
          </Button>
        </>
      }
    >
      <p>This page updates when you approve there.</p>
    </Callout>
  );
}

/** The browser blocked the window: open the consent page in a new tab instead. */
function BlockedCallout({ authorizationUrl, onOpened, dismiss }: { authorizationUrl: string; onOpened: () => void; dismiss: ReactNode }) {
  const link = useFocusOnMount<HTMLAnchorElement>();
  return (
    <Callout
      tone="warn"
      role="alert"
      title="Your browser blocked the pop-up"
      actions={
        <>
          <Button asChild variant="outline" size="sm" className={STEP_BUTTON}>
            <a ref={link} href={authorizationUrl} target="_blank" rel="noopener" onClick={onOpened}>
              Open in a new tab
              <ExternalLink aria-hidden />
              <span className="sr-only"> (Open LLM Router)</span>
            </a>
          </Button>
          {dismiss}
        </>
      }
    >
      <p>Allow pop-ups for this site and try again, or open Open LLM Router in a new tab. This page updates when you approve there.</p>
    </Callout>
  );
}

/** While the router's window is open, and what became of it: notices, with the router flow's results in words. */
function RouterStatus({ router, surface, onCancel }: { router: RouterWindow; surface: "window" | "tab"; onCancel: () => void }) {
  const dismiss = (
    <Button type="button" variant="ghost" size="sm" className={STEP_BUTTON} onClick={router.dismissNotice}>
      Dismiss
    </Button>
  );
  if (router.phase === "waiting") return <WaitingCallout surface={surface} onReopen={router.reopen} onCancel={onCancel} />;
  const notice = router.notice;
  if (!notice) return null;
  switch (notice.kind) {
    case "blocked":
      return <BlockedCallout authorizationUrl={notice.authorizationUrl} onOpened={router.openedInTab} dismiss={dismiss} />;
    case "closed":
      return (
        <Callout tone="info" role="status" title={`The ${surface} closed before you approved`} actions={dismiss}>
          <p>Nothing changed in {PRODUCT_NAME}.</p>
        </Callout>
      );
    case "result":
      return <Callout tone="warn" role="status" title={ROUTER_RESULT_TEXT[notice.result]} actions={dismiss} />;
    case "gone":
      return (
        <Callout tone="info" role="status" title="That Open LLM Router preview was finished, cancelled or expired" actions={dismiss}>
          <p>Connect again if you still need it.</p>
        </Callout>
      );
    case "failed":
      return (
        <Callout tone="error" role="alert" title="Could not open Open LLM Router" actions={dismiss}>
          <p>{notice.message}</p>
        </Callout>
      );
  }
}

export function ModelsStep({ ctx }: { ctx: StepContext }) {
  const providers = ctx.facts.providers;
  const router = ctx.router;
  const routerState = router.state;
  // Without the router's client this r5d shows no router UI.
  const routerUi = !!routerState?.configured;
  // Connect your agents, unless the server says it doesn't connect agent hosts; when the list can't be read, the
  // choice stays and Settings → Your agents says what is wrong. Inside Otti Desktop the list isn't read (a browser
  // session's): the choice stays.
  const agentHosts = useAgentHosts();
  const agentHostsPending = !inDesktop && agentHosts.isPending;
  const agents = agentHosts.data ? agentHosts.data.available : !agentHostsPending;
  const entries = providers ? annotateConnections(listConnections(providers), routerState) : [];
  const defaultEntry = entries.find((entry) => entry.connection.isDefault) ?? null;
  const enabled = entries.filter((entry) => entry.connection.enabled);
  const [sheet, setSheet] = useState<ConnectionSheet | null>(null);
  const onSaved = useConnectionSaved({ hasDefault: !!defaultEntry, onClose: () => setSheet(null) });
  const modelsHeading = useRef<HTMLHeadingElement>(null);
  const addProviders = useRef<HTMLButtonElement>(null);
  // After Finish, focus goes to the models it added once they are listed.
  const [focusModels, setFocusModels] = useState(false);
  const surface = routerOpensInTab() ? "tab" : "window";
  const previewFlow = routerUi && router.preview ? routerState.flows.find((flow) => flow.flowId === router.preview) : undefined;
  const waitingPreviews = routerUi ? routerState.flows.filter((flow) => flow.status === "previewing" && flow.flowId !== previewFlow?.flowId) : [];

  const closePreview = () => {
    router.closePreview();
    setFocusModels(true);
  };
  useEffect(() => {
    if (!focusModels) return;
    const heading = modelsHeading.current;
    // Unless focus went somewhere already, such as a toast's action.
    if (heading && (!document.activeElement || document.activeElement === document.body)) heading.focus();
    if (heading) setFocusModels(false);
    const stop = window.setTimeout(() => setFocusModels(false), 5000);
    return () => window.clearTimeout(stop);
  }, [focusModels, enabled.length]);
  // Cancel puts Add providers back, and focus on it.
  const cancelWaiting = () => {
    router.cancel();
    window.requestAnimationFrame(() => addProviders.current?.focus());
  };

  return (
    <div className="min-w-0 space-y-5">
      <StepLead>{PRODUCT_NAME} runs no models of its own. Connect the agents or the model access you already pay for; your providers bill you for what agents use.</StepLead>

      {entries.length ? (
        <ul aria-label="Your model connections" className="min-w-0 divide-y overflow-hidden rounded-lg border bg-card">
          {entries.map((entry) => (
            <li key={entry.key} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-medium">
                  <span className="min-w-0 truncate">{entry.connection.name}</span>
                  {entry.connection.isDefault ? <StatusBadge tone="ok">Default</StatusBadge> : entry.connection.enabled ? <StatusBadge>Enabled</StatusBadge> : <StatusBadge>Not enabled</StatusBadge>}
                </span>
                <span className="block truncate text-xs text-muted-foreground">
                  {connectionNameSaysKind(entry) ? "" : `${connectionKindLabel(entry)} · `}
                  {connectionDetail(entry).text}
                </span>
              </span>
              {entry.router?.available && entry.router.view.manageUrl ? <ManageInRouterLink href={entry.router.view.manageUrl} variant="link" /> : null}
            </li>
          ))}
        </ul>
      ) : null}

      {router.loading || agentHostsPending ? (
        <div role="status" className="flex min-h-11 items-center gap-2 text-sm text-muted-foreground">
          <Loader2 aria-hidden className="size-4 animate-spin" />
          Loading your model options…
        </div>
      ) : routerUi ? (
        <div className="min-w-0 space-y-4">
          {waitingPreviews.map((flow) => (
            <Callout
              key={flow.flowId}
              tone="info"
              title="Open LLM Router is waiting for you to finish or cancel connecting it"
              actions={
                <Button type="button" size="sm" className={STEP_BUTTON} onClick={() => router.review(flow.flowId)}>
                  Review
                </Button>
              }
            />
          ))}
          {router.phase === "waiting" ? null : (
            <ProviderChoice
              agents={agents}
              addProviders={addProviders}
              starting={router.phase === "starting"}
              connected={!!defaultEntry}
              surface={surface}
              onRouter={router.open}
              onApiKey={() => setSheet({ kind: "choose" })}
            />
          )}
          <RouterStatus router={router} surface={surface} onCancel={cancelWaiting} />
        </div>
      ) : (
        <div className="min-w-0 max-w-xl space-y-3">
          {agents ? (
            <>
              <AgentsChoice primary={!defaultEntry} />
              <OrDivider />
            </>
          ) : null}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
            <Button type="button" variant={defaultEntry || agents ? "outline" : "default"} className={STEP_BUTTON} onClick={() => setSheet({ kind: "choose" })}>
              <Plus aria-hidden />
              {entries.length ? "Add another connection" : "Add connection"}
            </Button>
            <p className="text-xs text-muted-foreground">An Anthropic or OpenAI API key, AWS Bedrock, or an OpenAI-compatible endpoint such as LiteLLM.</p>
          </div>
        </div>
      )}

      {enabled.length ? (
        <section aria-labelledby="onboarding-models-heading" className="min-w-0 space-y-4">
          <h3 id="onboarding-models-heading" ref={modelsHeading} tabIndex={-1} className="text-sm font-semibold outline-none">
            Models {PRODUCT_NAME} can use
          </h3>
          {enabled.map((entry) => (
            <ConnectionModels key={entry.key} entry={entry} defaultModelId={providers?.defaultModelId ?? null} />
          ))}
          <p className="text-xs text-muted-foreground">
            A request runs at one effort; in a chat, the model menu chooses the model and its effort, and agents list them with <code className="font-mono">otti get models</code>.
            {entries.some((entry) => entry.router)
              ? " When Open LLM Router offers other models, Refresh its connection in Settings → Models to take them here."
              : ""}
          </p>
        </section>
      ) : null}

      <ConnectionSheets sheet={sheet} onChange={setSheet} onSaved={onSaved} />
      {previewFlow ? (
        <RouterPreviewSheet key={previewFlow.flowId} flow={previewFlow} entries={entries} onClose={closePreview} />
      ) : null}

      <StepFooter>
        {defaultEntry ? (
          <Button type="button" className={STEP_BUTTON} onClick={() => ctx.next()}>
            Continue
            <ArrowRight aria-hidden />
          </Button>
        ) : (
          <Button type="button" variant="ghost" className={STEP_BUTTON} onClick={() => ctx.next()}>
            Set up later
          </Button>
        )}
      </StepFooter>
    </div>
  );
}
