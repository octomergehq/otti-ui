/**
 * Unified account Default model picker on Settings → Models: chooses one model
 * across every enabled AI connection (CLI agents from Your agents, Open LLM
 * Router, and API key / Bedrock connections) in one step, without switching
 * connections first.
 */
import { useId } from "react";
import { Loader2 } from "lucide-react";
import { ModelMakerMark } from "@/app/components/ModelMakerMark";
import { cn } from "@/lib/utils";
import { MODEL_EFFORT_LABELS } from "@ricsam/r5d-api/model-efforts";
import { effortSummary, modelEffortFor, modelLabel, type CatalogModel } from "../../../../shared/model-catalog";
import { StatusBadge } from "../settings-ui";
import {
  connectionDefaultEfforts,
  connectionEnabledModels,
  connectionModelMaker,
  type ConnectionEntry,
} from "./connections";

const SEP = "\u0000";

function encodeChoice(entry: ConnectionEntry, modelId: string): string {
  return `${entry.type}${SEP}${entry.connection.id}${SEP}${modelId}`;
}

export function DefaultModelField({
  entries,
  defaultSelection,
  pendingChoice,
  onChange,
}: {
  entries: readonly ConnectionEntry[];
  /** Currently effective default connection + model, or null when none is set. */
  defaultSelection: { entry: ConnectionEntry; model: CatalogModel } | null;
  /** Encoded `${entry.key}:${modelId}` while a change is saving. */
  pendingChoice: { entry: ConnectionEntry; modelId: string } | null;
  onChange: (entry: ConnectionEntry, modelId: string) => void;
}) {
  const id = useId();
  const groups = entries
    .filter((entry) => !(entry.router && !entry.router.available))
    .map((entry) => ({
      entry,
      models: connectionEnabledModels(entry, defaultSelection),
    }))
    .filter((group) => group.models.length > 0);

  const active = pendingChoice
    ? {
        entry: pendingChoice.entry,
        model:
          groups
            .find((group) => group.entry.key === pendingChoice.entry.key)
            ?.models.find((model) => model.modelId === pendingChoice.modelId) ?? defaultSelection?.model ?? null,
      }
    : defaultSelection;

  if (!groups.length || !active?.model) {
    return (
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-3 text-sm">
        <StatusBadge tone="error">Not set up</StatusBadge>
        <p className="min-w-0 flex-1">
          {entries.length
            ? "No default model is selected: turn on a model below or add a connection so chats have a default model."
            : "Add a connection or connect an agent host in Settings → Your agents so chats have a model."}
        </p>
      </div>
    );
  }

  const currentEntry = active.entry;
  const currentModel = active.model;
  const value = encodeChoice(currentEntry, currentModel.modelId);
  const effort = modelEffortFor(currentModel, undefined);
  const defaultEffort = "effort" in effort ? effort.effort : undefined;
  const chosenEffort = !!defaultEffort && connectionDefaultEfforts(currentEntry)[currentModel.modelId] === defaultEffort;
  const maker = connectionModelMaker(currentEntry, currentModel);

  const lookup = new Map<string, { entry: ConnectionEntry; modelId: string }>();
  for (const group of groups) {
    for (const model of group.models) {
      lookup.set(encodeChoice(group.entry, model.modelId), { entry: group.entry, modelId: model.modelId });
    }
  }

  return (
    <div className="min-w-0 space-y-2 rounded-lg border bg-card p-4">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
        <label htmlFor={id} className="text-sm font-medium">
          Default model
        </label>
        <span className="relative flex w-full min-w-0 max-w-full sm:w-auto sm:min-w-[18rem]">
          <ModelMakerMark maker={maker} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2" />
          <select
            id={id}
            className={cn("h-11 w-full min-w-0 max-w-full rounded-md border bg-background px-2.5 text-base md:h-9 md:text-sm", maker && "pl-8")}
            value={value}
            disabled={!!pendingChoice}
            aria-describedby={`${id}-hint`}
            onChange={(event) => {
              const target = lookup.get(event.target.value);
              if (target) onChange(target.entry, target.modelId);
            }}
          >
            {groups.map((group) => (
              <optgroup key={group.entry.key} label={group.entry.connection.name}>
                {group.models.map((model) => (
                  <option key={model.modelId} value={encodeChoice(group.entry, model.modelId)}>
                    {modelLabel(model)}
                    {model.efforts.length ? ` (${effortSummary(model.efforts)})` : ""}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </span>
        {pendingChoice ? <Loader2 aria-label="Saving the default model" role="img" className="size-4 animate-spin text-muted-foreground" /> : null}
      </div>
      <p id={`${id}-hint`} className="text-xs text-muted-foreground">
        Runs on <span className="font-medium text-foreground">{currentEntry.connection.name}</span>
        {defaultEffort ? ` at ${MODEL_EFFORT_LABELS[defaultEffort]}${chosenEffort ? " (your choice)" : ""}` : ""} when a chat or agent chooses no model. A project or branch can
        choose its own default model.
      </p>
    </div>
  );
}
