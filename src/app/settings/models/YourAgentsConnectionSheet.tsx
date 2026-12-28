/**
 * The connection Your agents, opened from its row's menu
 * in Settings → Models: the agents of the account's agent hosts as its models,
 * read-only (the server keeps them, and Settings → Your agents manages the
 * computers and their agents), each with its Default effort, saved at
 * once; then Rename, and Delete while it offers no agent. Its address,
 * headers and models are the server's, so the
 * manual edit form never opens for it, and nothing is loaded from or tested
 * on it.
 */
import { useId, useState } from "react";
import { Link } from "@richie-router/react";
import { Bot, Loader2, TextCursorInput, Trash2 } from "lucide-react";
import { api } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { clearDialogErrors, toast } from "@/components/ui/toast";
import { DefaultEffortSelect } from "@/app/components/ModelCatalogEditor";
import { ModelMakerMark } from "@/app/components/ModelMakerMark";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { PRODUCT_NAME } from "@/app/product-name";
import { MODEL_EFFORT_LABELS, type ModelEffort } from "@ricsam/r5d-api/model-efforts";
import { effectiveDefaultEffort, modelLabel, type CatalogModel, type DefaultEfforts } from "../../../../shared/model-catalog";
import { ResponsiveSheet, StatusBadge, TOUCH_BUTTON } from "../settings-ui";
import { connectionDefaultEfforts, connectionModelMaker, connectionNameSaysKind, storedConnectionModels, YOUR_AGENTS_KIND, type ConnectionEntry } from "./connections";
import { refreshAiProviderQueries } from "./provider-api";

/** What the server's own default effort for an agent is called next to the account's choice. */
const SERVER_DEFAULT_LABEL = `${PRODUCT_NAME}'s default`;

/** The chosen default efforts with one model's changed: `effort` undefined goes back to the server's default. */
function withChosen(chosen: DefaultEfforts, modelId: string, effort: ModelEffort | undefined): DefaultEfforts {
  const { [modelId]: _previous, ...rest } = chosen;
  return effort ? { ...rest, [modelId]: effort } : rest;
}

/** One agent's model: its name and ID, and its Default effort. */
function ModelRow({
  entry,
  model,
  chosen,
  pending,
  onChoose,
}: {
  entry: ConnectionEntry;
  /** As the catalog stores it, with the server's default effort. */
  model: CatalogModel;
  chosen: ModelEffort | undefined;
  pending: boolean;
  onChoose: (effort: ModelEffort | undefined) => void;
}) {
  const id = useId();
  const runsAt = effectiveDefaultEffort(model, chosen);
  return (
    <li className="min-w-0 space-y-1.5 px-3 py-2.5 text-xs">
      <p className="flex min-w-0 items-baseline gap-1.5">
        <ModelMakerMark maker={connectionModelMaker(entry, model)} reserve className="self-center" />
        <span className="flex min-w-0 flex-wrap items-baseline gap-x-1.5">
          <span className="min-w-0 text-[13px] font-medium [overflow-wrap:anywhere]">{modelLabel(model)}</span>
          <code className="min-w-0 font-mono text-[11px] text-muted-foreground [overflow-wrap:anywhere]">{model.modelId}</code>
        </span>
      </p>
      {model.efforts.length ? (
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 pl-5">
          <label htmlFor={`${id}-effort`} className="text-muted-foreground">
            Default effort
          </label>
          <DefaultEffortSelect
            id={`${id}-effort`}
            efforts={model.efforts}
            providerDefault={model.defaultEffort}
            providerLabel={SERVER_DEFAULT_LABEL}
            value={chosen}
            disabled={pending}
            onChange={onChoose}
            describedBy={`${id}-runs`}
            className="md:h-7 md:text-xs"
          />
          {pending ? <Loader2 aria-label="Saving the default effort" role="img" className="size-3.5 animate-spin text-muted-foreground" /> : null}
          <span id={`${id}-runs`} className="sr-only">
            {runsAt ? `It runs at ${MODEL_EFFORT_LABELS[runsAt]} when a chat or agent names no effort.` : ""}
          </span>
        </div>
      ) : (
        <p className="pl-5 text-muted-foreground">Takes no effort setting</p>
      )}
    </li>
  );
}

export function YourAgentsConnectionSheet({ entry, onClose, onRename, onDelete }: { entry: ConnectionEntry; onClose: () => void; onRename: () => void; onDelete: () => void }) {
  const setDefaultEffort = api.setAiProviderModelDefaultEffort.useMutation();
  // A model's default effort being saved, shown chosen until the connections refresh.
  const [pendingEffort, setPendingEffort] = useState<{ modelId: string; effort: ModelEffort | undefined } | null>(null);
  const models = storedConnectionModels(entry);
  const chosenEfforts = connectionDefaultEfforts(entry);
  const shownEfforts = pendingEffort ? withChosen(chosenEfforts, pendingEffort.modelId, pendingEffort.effort) : chosenEfforts;

  // A model's Default effort: saved at once, for the next chat or agent that names it without an effort.
  const chooseDefaultEffort = async (model: CatalogModel, effort: ModelEffort | undefined) => {
    if (pendingEffort) return;
    clearDialogErrors();
    setPendingEffort({ modelId: model.modelId, effort });
    try {
      await setDefaultEffort.mutateAsync({ params: { provider: "openai_compatible", connectionId: entry.connection.id }, body: { modelId: model.modelId, effort: effort ?? null } });
      await refreshAiProviderQueries();
      toast(
        effort
          ? `${modelLabel(model)} runs at ${MODEL_EFFORT_LABELS[effort]} by default`
          : `${modelLabel(model)} runs at ${SERVER_DEFAULT_LABEL}${model.defaultEffort ? `, ${MODEL_EFFORT_LABELS[model.defaultEffort]}` : ""}`,
        { description: "When a chat or agent names it without an effort, from the next message on." },
      );
    } catch (error) {
      toast.error("Could not change the default effort", apiErrorMessage(error, "Failed to change the default effort"));
    } finally {
      setPendingEffort(null);
    }
  };

  return (
    <ResponsiveSheet
      open
      wide
      onOpenChange={(open) => !open && onClose()}
      dismissible={!pendingEffort}
      title={entry.connection.name}
      description={
        <span className="inline-flex flex-wrap items-center gap-2">
          {/* Named "Your agents", as the server names it: the kind would only repeat the name. */}
          {connectionNameSaysKind(entry) ? "The coding agents on your computers" : `${YOUR_AGENTS_KIND}: the coding agents on your computers`}
          {entry.connection.isDefault ? <StatusBadge tone="ok">Default</StatusBadge> : null}
        </span>
      }
    >
      <div className="min-w-0 space-y-5">
        <div className="min-w-0 space-y-3">
          <p className="text-sm text-muted-foreground">
            Its models come from the signed-in agents on your connected computers. {PRODUCT_NAME} keeps them in sync as your computers connect; choose which models
            appear in chats on Settings → Models, and manage computers and sign-ins in Settings → Your agents.
          </p>
          <Button asChild variant="outline" size="sm" className={TOUCH_BUTTON}>
            <Link to={APP_ROUTE_PATHS.settingsAgents}>
              <Bot aria-hidden />
              Manage in Settings → Your agents
            </Link>
          </Button>
        </div>

        <section aria-label="Models" className="min-w-0 space-y-2">
          <h3 className="text-sm font-medium">
            Models <span className="font-normal text-muted-foreground">({models.length})</span>
          </h3>
          {models.length ? (
            <>
              <p className="text-xs text-muted-foreground">
                A model&apos;s default effort is what chats and agents that name it without an effort run it at. Choose your own, or keep {SERVER_DEFAULT_LABEL}.
              </p>
              <ul aria-label="Models of Your agents" className="min-w-0 divide-y overflow-hidden rounded-lg border bg-card">
                {models.map((model) => (
                  <ModelRow
                    key={model.modelId}
                    entry={entry}
                    model={model}
                    chosen={shownEfforts[model.modelId]}
                    pending={pendingEffort?.modelId === model.modelId}
                    onChoose={(effort) => void chooseDefaultEffort(model, effort)}
                  />
                ))}
              </ul>
            </>
          ) : (
            <p className="rounded-lg border border-dashed px-3 py-2.5 text-sm text-muted-foreground">
              It has no signed-in agents right now: connect a computer and sign in to an agent in Settings → Your agents.
            </p>
          )}
        </section>

        <div className="flex flex-wrap gap-2 border-t pt-4">
          <Button type="button" variant="outline" size="sm" className={TOUCH_BUTTON} disabled={!!pendingEffort} onClick={onRename}>
            <TextCursorInput aria-hidden />
            Rename
          </Button>
          {/* It goes only while it offers no agent: the server keeps it for the agents its computers offer. */}
          {models.length ? null : (
            <Button type="button" variant="outline" size="sm" className={`${TOUCH_BUTTON} text-destructive hover:text-destructive`} disabled={!!pendingEffort} onClick={onDelete}>
              <Trash2 aria-hidden />
              Delete
            </Button>
          )}
        </div>
      </div>
    </ResponsiveSheet>
  );
}
