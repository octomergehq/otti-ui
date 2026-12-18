/**
 * Model IDs an Open LLM Router connection would import that other connections
 * of the account offer. Finish and Apply wait until
 * none is left; nothing is renamed or dropped silently:
 * - another router connection's ID can't be renamed: the router names its
 *   models itself, so that connection has to go first;
 * - a key's model is renamed here, to a free ID, after a confirmation, and
 *   keeps sending its provider's ID (`requestModelId`).
 */
import { useState } from "react";
import { AlertTriangle, ExternalLink, Loader2 } from "lucide-react";
import { api } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { requestModelIdOf, type ModelCatalog } from "../../../../shared/model-catalog";
import type { OpenLlmRouterClash } from "../../../../shared/open-llm-router";
import { TOUCH_BUTTON, useConfirm } from "../settings-ui";
import { providerLabel, storedConnectionModels, type ConnectionEntry } from "./connections";
import { PRODUCT_NAME } from "@/app/product-name";

/** "Manage in router": your accounts on Open LLM Router, in a new tab. */
export function ManageInRouterLink({ href, label = "Manage in router", variant = "outline" }: { href: string; label?: string; variant?: "outline" | "link" }) {
  if (variant === "link")
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-primary underline-offset-4 hover:underline">
        {label}
        <ExternalLink aria-hidden className="size-3" />
        <span className="sr-only"> (opens Open LLM Router in a new tab)</span>
      </a>
    );
  return (
    <Button asChild variant="outline" size="sm" className={TOUCH_BUTTON}>
      <a href={href} target="_blank" rel="noopener noreferrer">
        <ExternalLink aria-hidden />
        {label}
        <span className="sr-only"> (opens Open LLM Router in a new tab)</span>
      </a>
    </Button>
  );
}

/** Renames a key's model to `clash.suggestedId`, keeping what it sends to its provider. The catalog saved is the
 * stored one; the default effort chosen for the model follows it to its new ID on the server. */
function useRenameKeyModel() {
  const anthropic = api.updateAnthropicApiKeyConnection.useMutation();
  const openai = api.updateOpenAiApiKeyConnection.useMutation();
  const bedrock = api.updateBedrockConnection.useMutation();
  const compatible = api.updateOpenAiCompatibleConnection.useMutation();
  return async (entry: ConnectionEntry, clash: OpenLlmRouterClash) => {
    const newId = clash.suggestedId!;
    const modelCatalog: ModelCatalog = {
      models: storedConnectionModels(entry).map((model) => (model.modelId === clash.modelId ? { ...model, modelId: newId, requestModelId: requestModelIdOf(model) } : model)),
    };
    const params = { connectionId: entry.connection.id };
    // Only the models change: no key, region or endpoint, so no model request.
    if (entry.type === "anthropic_api_key") await anthropic.mutateAsync({ params, body: { modelCatalog } });
    else if (entry.type === "openai_api_key") await openai.mutateAsync({ params, body: { modelCatalog } });
    else if (entry.type === "bedrock") await bedrock.mutateAsync({ params, body: { modelCatalog } });
    else await compatible.mutateAsync({ params, body: { modelCatalog } });
  };
}

export function RouterClashList({
  clashes,
  entries,
  onRenamed,
}: {
  clashes: readonly OpenLlmRouterClash[];
  /** The account's connections, for a key's models. */
  entries: readonly ConnectionEntry[];
  /** After a key's model was renamed: read the clashes again. */
  onRenamed: () => Promise<unknown> | void;
}) {
  const rename = useRenameKeyModel();
  const { confirm, dialog } = useConfirm();
  const [renaming, setRenaming] = useState<string | null>(null);
  if (!clashes.length) return null;

  const renameKey = async (clash: OpenLlmRouterClash) => {
    const entry = entries.find((candidate) => candidate.connection.id === clash.connectionId);
    if (!entry || !clash.suggestedId) return;
    const confirmed = await confirm({
      title: `Rename ${clash.modelId} on ${entry.connection.name}?`,
      description: (
        <>
          <p>
            In {PRODUCT_NAME} it becomes <code className="font-mono">{clash.suggestedId}</code>. It keeps sending <code className="font-mono">{clash.requestModelId ?? clash.modelId}</code> to{" "}
            {providerLabel(entry.type)}, so it works as before.
          </p>
          <p>
            Your defaults that chose it follow its new ID. Chats and agents that chose {clash.modelId} on {entry.connection.name} must choose it again, as{" "}
            {clash.suggestedId}.
          </p>
        </>
      ),
      confirmLabel: `Rename to ${clash.suggestedId}`,
    });
    if (!confirmed) return;
    setRenaming(`${clash.connectionId}:${clash.modelId}`);
    try {
      await rename(entry, clash);
      toast(`Renamed ${clash.modelId} on ${entry.connection.name}`, { description: `It is ${clash.suggestedId} in ${PRODUCT_NAME} now.` });
      await onRenamed();
    } catch (error) {
      toast.error(`Could not rename ${clash.modelId}`, apiErrorMessage(error, "Renaming the model failed"));
    } finally {
      setRenaming(null);
    }
  };

  return (
    <section aria-label="Model IDs your other connections use" className="min-w-0 space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/5 px-3 py-3 text-sm">
      <p className="flex gap-2 font-medium">
        <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
        Model IDs are unique across your connections
      </p>
      <ul className="min-w-0 space-y-3 pl-6">
        {clashes.map((clash) => {
          const key = `${clash.connectionId}:${clash.modelId}`;
          return (
            <li key={key} className="min-w-0 space-y-1.5">
              <p className="[overflow-wrap:anywhere]">
                <code className="font-mono">{clash.modelId}</code>{" "}
                {clash.managed ? (
                  <>
                    is imported by your Open LLM Router connection <strong className="font-medium">{clash.connectionName}</strong> too, and Open LLM Router's model IDs
                    can't be renamed: delete {clash.connectionName} first, then try again.
                  </>
                ) : (
                  <>
                    is a model of <strong className="font-medium">{clash.connectionName}</strong> ({providerLabel(clash.provider)}) too. Rename it there; it keeps sending{" "}
                    <code className="font-mono">{clash.requestModelId ?? clash.modelId}</code> to its provider.
                  </>
                )}
              </p>
              {!clash.managed && clash.suggestedId ? (
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" size="sm" className={TOUCH_BUTTON} disabled={renaming !== null} onClick={() => void renameKey(clash)}>
                    {renaming === key ? <Loader2 aria-hidden className="animate-spin" /> : null}
                    Rename to {clash.suggestedId}
                  </Button>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      {dialog}
    </section>
  );
}
