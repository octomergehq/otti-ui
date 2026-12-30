/**
 * Step 1, Models: the model access agents use.
 *
 * The first choice is the person's own agents: Connect your agents opens
 * Settings → Your agents in a new
 * tab, where the command that starts the connector on their computer is; back
 * here, the step reads the connections again when its tab is focused, and Your
 * agents, the account's default once it offers an agent and no other
 * connection is (`defaultWhenNone`), marks the step done. It names the agents
 * only as examples. A server that doesn't connect agent hosts (`available`
 * false) leaves it out.
 *
 * Then "or" and Add an API key, which opens the sheets Settings → Models adds
 * a key with, under the same rule that model IDs are unique across
 * connections.
 *
 * Either way the step lists the models chats can use, with their efforts,
 * from every enabled connection. A connection added while none is the default
 * becomes it, and the step is done.
 *
 * Inside the desktop app the person's agents on this computer come first,
 * which the app connects with one button (desktop/AgentsHere.tsx); an API key
 * is the second way there too.
 */
import { useState } from "react";
import { ArrowRight, ExternalLink, KeyRound, Loader2 } from "lucide-react";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { useAgentHosts } from "@/app/settings/agents/agent-hosts-api";
import { OTTI_CONNECT } from "@/app/settings/agents/agent-names";
import { OttiConnectMark } from "@/app/settings/agents/agent-parts";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/app/settings/settings-ui";
import { connectionDetail, connectionKindLabel, connectionModels, connectionNameSaysKind, isYourAgents, listConnections, type ConnectionEntry } from "@/app/settings/models/connections";
import { ConnectionSheets, useConnectionSaved, type ConnectionSheet } from "@/app/settings/models/ConnectionSheets";
import { ModelMakerMark } from "@/app/components/ModelMakerMark";
import { modelMakerOf } from "../../../../shared/model-maker";
import { MODEL_EFFORT_LABELS } from "@ricsam/r5d-api/model-efforts";
import { modelLabel } from "../../../../shared/model-catalog";
import { cn } from "@/lib/utils";
import { AgentsHere, agentsState } from "../desktop/AgentsHere";
import { browserComing } from "../desktop/BrowserHere";
import { computerComing, computerState } from "../desktop/ComputerHere";
import { NO_NEED_TO_WAIT } from "../desktop/parts";
import type { SetupHere } from "../desktop/setup-here";
import { WindowsAgents } from "../desktop/Windows";
import { defaultConnection } from "../onboarding-state";
import { STEP_BUTTON, StepFooter, StepLead } from "../onboarding-ui";
import type { StepContext } from "../step-context";
import { PRODUCT_NAME } from "@/app/product-name";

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

/** The account's connections, each with whether chats use it. */
function Connections({ entries }: { entries: ConnectionEntry[] }) {
  if (!entries.length) return null;
  return (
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
        </li>
      ))}
    </ul>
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

/** The second way to models: a key added here, in the sheets Settings → Models adds one with. */
function ApiKeyChoice({ primary, onClick }: { primary: boolean; onClick: () => void }) {
  return (
    <Button type="button" variant={primary ? "default" : "outline"} className={cn(STEP_BUTTON, "w-full")} onClick={onClick}>
      <KeyRound aria-hidden />
      Add an API key
    </Button>
  );
}

/** Continue once chats have a model, or are about to without anything more from the person (`onItsWay`); else Set up
 * later. `onward`: where Continue leads, unless to the next step. */
function Onward({ ctx, ready, onItsWay = false, onward = () => ctx.next() }: { ctx: StepContext; ready: boolean; onItsWay?: boolean; onward?: () => void }) {
  return (
    <StepFooter hint={onItsWay && !ready ? NO_NEED_TO_WAIT : undefined}>
      {ready || onItsWay ? (
        <Button type="button" className={STEP_BUTTON} onClick={onward}>
          Continue
          <ArrowRight aria-hidden />
        </Button>
      ) : (
        <Button type="button" variant="ghost" className={STEP_BUTTON} onClick={() => ctx.next()}>
          Set up later
        </Button>
      )}
    </StepFooter>
  );
}

export function ModelsStep({ ctx }: { ctx: StepContext }) {
  return ctx.here ? <ModelsHere ctx={ctx} here={ctx.here} /> : <ModelsAnywhere ctx={ctx} />;
}

/** The step inside the desktop app: the agents on this computer, or an API key. */
function ModelsHere({ ctx, here }: { ctx: StepContext; here: SetupHere }) {
  const [sheet, setSheet] = useState<ConnectionSheet | null>(null);
  const entries = ctx.facts.providers ? listConnections(ctx.facts.providers) : [];
  const hasDefault = defaultConnection(ctx.facts.providers) !== null;
  const onSaved = useConnectionSaved({ hasDefault, onClose: () => setSheet(null) });
  const hosts = ctx.agentHosts?.hosts ?? [];
  const agents = agentsState(here, hosts);
  // A server that doesn't connect agents has the API key alone.
  const connectsAgents = ctx.agentHosts?.available !== false;
  const windows = here.platform === "win32";
  return (
    <div className="min-w-0 space-y-5">
      <StepLead>
        {windows
          ? `${PRODUCT_NAME} runs on the coding agents or the API key you already have.`
          : "Use the coding agents you already have. Their sign-ins stay on this computer."}
      </StepLead>
      <div className="min-w-0 max-w-xl space-y-5">
        {connectsAgents ? (
          <>
            {windows ? <WindowsAgents host={agents.host} command={ctx.agentHosts?.connectCommand ?? null} /> : <AgentsHere here={here} hosts={hosts} approvalOpened={ctx.approvalOpened} />}
            <OrDivider />
          </>
        ) : null}
        <ApiKeyChoice primary={!connectsAgents && !hasDefault} onClick={() => setSheet({ kind: "choose" })} />
      </div>
      <Connections entries={entries.filter((entry) => !isYourAgents(entry))} />
      <ConnectionSheets sheet={sheet} onChange={setSheet} onSaved={onSaved} />
      <Onward
        ctx={ctx}
        ready={hasDefault || agents.usable.length > 0 || agents.unread}
        onItsWay={agents.underWay && !agents.code && here.connect.phase !== "asking"}
        // This computer came along with the agents, and maybe its browser: their steps have nothing left to do.
        onward={computerComing(here, computerState(here, ctx.facts)) ? () => ctx.go(browserComing(here) ? "project" : "browser") : undefined}
      />
    </div>
  );
}

function ModelsAnywhere({ ctx }: { ctx: StepContext }) {
  const providers = ctx.facts.providers;
  // Connect your agents, unless the server says it doesn't connect agent hosts; when the list can't be read, the
  // choice stays and Settings → Your agents says what is wrong.
  const agentHosts = useAgentHosts();
  const agents = agentHosts.data ? agentHosts.data.available : !agentHosts.isPending;
  const entries = providers ? listConnections(providers) : [];
  const hasDefault = defaultConnection(providers) !== null;
  // Your agents without one that is signed in offers no model, which its row above says.
  const enabled = entries.filter((entry) => entry.connection.enabled && !(isYourAgents(entry) && !connectionModels(entry).length));
  const [sheet, setSheet] = useState<ConnectionSheet | null>(null);
  const onSaved = useConnectionSaved({ hasDefault, onClose: () => setSheet(null) });

  return (
    <div className="min-w-0 space-y-5">
      <StepLead>{PRODUCT_NAME} runs no models of its own. Connect the agents or the model access you already pay for; your providers bill you for what agents use.</StepLead>

      <Connections entries={entries} />

      {agentHosts.isPending ? (
        <div role="status" className="flex min-h-11 items-center gap-2 text-sm text-muted-foreground">
          <Loader2 aria-hidden className="size-4 animate-spin" />
          Loading your model options…
        </div>
      ) : (
        <div className="min-w-0 max-w-xl space-y-3">
          {agents ? (
            <>
              <AgentsChoice primary={!hasDefault} />
              <OrDivider />
            </>
          ) : null}
          <ApiKeyChoice primary={!agents && !hasDefault} onClick={() => setSheet({ kind: "choose" })} />
        </div>
      )}

      {enabled.length ? (
        <section aria-labelledby="onboarding-models-heading" className="min-w-0 space-y-4">
          <h3 id="onboarding-models-heading" className="text-sm font-semibold">
            Models {PRODUCT_NAME} can use
          </h3>
          {enabled.map((entry) => (
            <ConnectionModels key={entry.key} entry={entry} defaultModelId={providers?.defaultModelId ?? null} />
          ))}
          <p className="text-xs text-muted-foreground">A request runs at one effort; in a chat, the model menu chooses the model and its effort.</p>
        </section>
      ) : null}

      <ConnectionSheets sheet={sheet} onChange={setSheet} onSaved={onSaved} />
      <Onward ctx={ctx} ready={hasDefault} />
    </div>
  );
}
