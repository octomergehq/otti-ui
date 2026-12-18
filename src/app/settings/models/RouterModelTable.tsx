/**
 * An Open LLM Router connection's models as its preview, its Refresh and its
 * sheet show them: those r5d imports, each by the router's name for it
 * ("Claude Opus 5.5", its display name in menus) with its ID, which requests
 * send, its efforts and default effort, the efforts it can't run
 * now and its limits; then those it doesn't import, with the reason. One row
 * per model, wrapping on narrow screens; an imported model's ID has its
 * maker's mark when the ID names one (shared/model-maker.ts).
 *
 * With the connection's chosen default efforts (`defaultEfforts`), a model
 * shows the effort it runs at when a chat or agent names none: the chosen
 * one, else Open LLM Router's default. In the connection's sheet
 * (`onChooseDefaultEffort`) each model
 * with efforts has its Default effort choice, saved at once. A chosen effort
 * a newer manifest dropped is kept, and the model runs at Open LLM Router's
 * default until the router offers it again: the row says so.
 */
import { useId } from "react";
import { Loader2 } from "lucide-react";
import { MODEL_EFFORT_LABELS, isModelEffort, type ModelEffort } from "@ricsam/r5d-api/model-efforts";
import type { DefaultEfforts } from "../../../../shared/model-catalog";
import type { OpenLlmRouterModelRow } from "../../../../shared/open-llm-router";
import { DefaultEffortSelect, formatTokens } from "@/app/components/ModelCatalogEditor";
import { ModelMakerMark } from "@/app/components/ModelMakerMark";
import { modelMakerOf } from "../../../../shared/model-maker";
import { formatCompactRateSummary } from "../../../../shared/model-pricing";
import { cn } from "@/lib/utils";

const effortName = (effort: string) => (isModelEffort(effort) ? MODEL_EFFORT_LABELS[effort] : effort);
const tokens = (value: number | null) => (value === null ? "unknown" : formatTokens(value));
/** What the router's own default is called next to the account's choice. */
export const ROUTER_DEFAULT_LABEL = "Open LLM Router's default";

/** The effort a model runs at when a message names none: the chosen one while it is one of its efforts, else the router's default. */
function runsAt(model: OpenLlmRouterModelRow, chosen: ModelEffort | undefined): ModelEffort | undefined {
  return chosen && model.efforts.includes(chosen) ? chosen : model.defaultEffort;
}

function ModelEfforts({ model, chosen }: { model: OpenLlmRouterModelRow; chosen?: ModelEffort }) {
  if (!model.efforts.length)
    return <span className="text-muted-foreground">Takes no effort setting</span>;
  const effort = runsAt(model, chosen);
  const yours = !!effort && effort === chosen;
  return (
    <span
      className="flex min-w-0 flex-wrap items-center gap-1"
      aria-label={`Efforts: ${model.efforts.map(effortName).join(", ")}; default ${effort ? `${effortName(effort)}${yours ? ", your choice" : ""}` : "none"}`}
    >
      {model.efforts.map((option) => (
        <code
          key={option}
          title={option === effort ? (yours ? "Its default effort, your choice" : "Its default effort") : undefined}
          className={cn(
            "rounded px-1.5 py-0.5 font-mono text-[11px]",
            option === effort ? "border border-foreground/40 text-foreground" : "bg-muted text-muted-foreground",
          )}
        >
          {option}
        </code>
      ))}
      {effort ? (
        <span className="text-muted-foreground">
          default {effortName(effort)}
          {yours ? " (your choice)" : ""}
        </span>
      ) : null}
    </span>
  );
}

/** A model's Default effort in the connection's sheet: Open LLM Router's default, or one of its efforts, saved at once. */
function DefaultEffortChoice({
  model,
  chosen,
  pending,
  onChoose,
}: {
  model: OpenLlmRouterModelRow;
  chosen: ModelEffort | undefined;
  pending: boolean;
  onChoose: (effort: ModelEffort | undefined) => void;
}) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 pt-0.5">
      <label htmlFor={`${id}-default-effort`} className="text-muted-foreground">
        Default effort
      </label>
      <DefaultEffortSelect
        id={`${id}-default-effort`}
        efforts={model.efforts}
        providerDefault={model.defaultEffort}
        providerLabel={ROUTER_DEFAULT_LABEL}
        value={chosen}
        disabled={pending}
        onChange={onChoose}
        className="md:h-7 md:text-xs"
      />
      {pending ? <Loader2 aria-label="Saving the default effort" role="img" className="size-3.5 animate-spin text-muted-foreground" /> : null}
    </div>
  );
}

export function RouterModelTable({
  models,
  emptyText,
  defaultEfforts,
  onChooseDefaultEffort,
  pendingModelId,
}: {
  models: readonly OpenLlmRouterModelRow[];
  emptyText?: string;
  /** The default efforts chosen for the connection's models, by model ID: each model shows the effort it runs at. */
  defaultEfforts?: DefaultEfforts;
  /** The connection's sheet: each model with efforts offers its Default effort choice; undefined goes back to Open LLM Router's default. */
  onChooseDefaultEffort?: (modelId: string, effort: ModelEffort | undefined) => void;
  /** The model whose default effort is being saved. */
  pendingModelId?: string | null;
}) {
  const imported = models.filter((model) => model.imported);
  const skipped = models.filter((model) => !model.imported);
  // Once any imported model has a mark, the others keep its space, so the IDs line up.
  const marked = imported.some((model) => modelMakerOf({ displayName: model.name, modelId: model.modelId }));
  return (
    <div className="min-w-0 space-y-3">
      {imported.length ? (
        <ul aria-label="Models imported" className="min-w-0 divide-y overflow-hidden rounded-lg border bg-card">
          {imported.map((model) => {
            const chosen = defaultEfforts?.[model.modelId];
            // A chosen effort the model no longer takes: it runs at the router's default meanwhile.
            const dropped = chosen && model.efforts.length > 0 && !model.efforts.includes(chosen) ? chosen : undefined;
            return (
              <li key={model.key} className="min-w-0 space-y-1 px-3 py-2 text-xs">
                <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                  <span className="flex min-w-0 items-baseline gap-1.5">
                    {marked ? <ModelMakerMark maker={modelMakerOf({ displayName: model.name, modelId: model.modelId })} reserve className="self-center" /> : null}
                    {model.name ? (
                      <span className="flex min-w-0 flex-wrap items-baseline gap-x-1.5">
                        <span className="min-w-0 text-[13px] font-medium [overflow-wrap:anywhere]">{model.name}</span>
                        <code className="min-w-0 font-mono text-[11px] text-muted-foreground [overflow-wrap:anywhere]">{model.modelId}</code>
                      </span>
                    ) : (
                      <code className="min-w-0 font-mono text-[13px] font-medium [overflow-wrap:anywhere]">{model.modelId}</code>
                    )}
                  </span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">
                    {tokens(model.contextWindow)} context · {tokens(model.maxOutputTokens)} output
                    {model.pricing ? ` · ${formatCompactRateSummary(model.pricing)} / 1M` : ""}
                  </span>
                </div>
                <ModelEfforts model={model} chosen={chosen} />
                {model.unavailableEfforts.length ? (
                  <p className="text-amber-700 dark:text-amber-400">
                    Not available now in Open LLM Router: {model.unavailableEfforts.map(effortName).join(", ")}.
                  </p>
                ) : null}
                {onChooseDefaultEffort && model.efforts.length ? (
                  <DefaultEffortChoice
                    model={model}
                    chosen={chosen}
                    pending={pendingModelId === model.modelId}
                    onChoose={(effort) => onChooseDefaultEffort(model.modelId, effort)}
                  />
                ) : null}
                {dropped ? (
                  <p role="note" className="text-amber-700 dark:text-amber-400">
                    Your default effort, {effortName(dropped)}, isn't one of its efforts{onChooseDefaultEffort ? " any more" : " in this revision"}: it runs at{" "}
                    {ROUTER_DEFAULT_LABEL}
                    {model.defaultEffort ? `, ${effortName(model.defaultEffort)},` : ""} until Open LLM Router offers {effortName(dropped)} again.
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2.5 text-sm text-destructive">{emptyText ?? "None of the models can be imported now."}</p>
      )}
      {skipped.length ? (
        <div className="min-w-0 space-y-1 text-xs">
          <p className="font-medium text-foreground">Not imported</p>
          <ul className="min-w-0 space-y-1 text-muted-foreground">
            {skipped.map((model) => (
              <li key={model.key} className="[overflow-wrap:anywhere]">
                {model.name ? <span className="text-foreground">{model.name} </span> : null}
                <code className="font-mono text-foreground">{model.modelId}</code>: {model.reason}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
