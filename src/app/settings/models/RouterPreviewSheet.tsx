/**
 * The preview of an Open LLM Router connection after the router's consent
 * page: the router account it was granted by, the models that account
 * offers that Finish imports with their efforts and limits,
 * those it doesn't and why, the IDs other connections offer (Finish waits for
 * them), and for a new connection the choice to make the first model the
 * account's default. Finish saves; Cancel revokes the grant.
 * With nothing importable only Cancel is offered, with the router's page. It
 * names nothing of how the router works.
 */
import { useId, useState } from "react";
import { Loader2 } from "lucide-react";
import { api } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { clearDialogErrors, toast } from "@/components/ui/toast";
import { MODEL_EFFORT_LABELS } from "@ricsam/r5d-api/model-efforts";
import type { OpenLlmRouterFlowView } from "../../../../shared/open-llm-router";
import { ResponsiveSheet, TOUCH_BUTTON, formatRelativeTime } from "../settings-ui";
import type { ConnectionEntry } from "./connections";
import { ManageInRouterLink, RouterClashList } from "./RouterClashList";
import { RouterModelTable } from "./RouterModelTable";
import { connectedAs, refreshRouterQueries } from "./router-api";
import { PRODUCT_NAME } from "@/app/product-name";

export function RouterPreviewSheet({
  flow,
  entries,
  onClose,
}: {
  flow: OpenLlmRouterFlowView;
  entries: readonly ConnectionEntry[];
  onClose: () => void;
}) {
  const id = useId();
  const finish = api.finishOpenLlmRouterFlow.useMutation();
  const cancel = api.cancelOpenLlmRouterFlow.useMutation();
  const [makeDefault, setMakeDefault] = useState(flow.defaultChoice?.checked ?? false);
  const busy = finish.isPending || cancel.isPending;
  const importable = flow.models.some((model) => model.imported);
  const appName = flow.app?.name ?? "Open LLM Router";
  const account = connectedAs(flow.account);
  const blocked = flow.clashes.length > 0;
  // The default the preview offers, by the router's name for it when it has one.
  const defaultName = flow.defaultChoice ? (flow.defaultChoice.name ?? flow.defaultChoice.modelId) : null;

  const onFinish = async () => {
    clearDialogErrors();
    try {
      const result = (await finish.mutateAsync({ params: { flowId: flow.flowId }, body: flow.defaultChoice ? { makeDefault } : {} })).payload;
      onClose();
      await refreshRouterQueries();
      toast(result.created ? `Added ${result.name}` : `Connected ${result.name} again`, {
        description: result.madeDefault && flow.defaultChoice ? `${defaultName} is your default model now.` : "Its models are offered in each chat's model menu.",
      });
    } catch (error) {
      toast.error("Could not finish connecting", apiErrorMessage(error, "Finish failed"));
      await refreshRouterQueries();
    }
  };
  const onCancel = async () => {
    clearDialogErrors();
    try {
      const result = (await cancel.mutateAsync({ params: { flowId: flow.flowId } })).payload;
      onClose();
      await refreshRouterQueries();
      toast("Cancelled", { description: result.revoked ? `${PRODUCT_NAME} revoked the access Open LLM Router granted.` : `Open LLM Router can't be reached; ${PRODUCT_NAME} revokes the access it granted as soon as it can.` });
    } catch (error) {
      toast.error("Could not cancel", apiErrorMessage(error, "Cancel failed"));
      await refreshRouterQueries();
    }
  };

  return (
    <ResponsiveSheet
      open
      onOpenChange={(open) => !open && onClose()}
      fullScreen
      dismissible={!busy}
      title={flow.replaces ? `Connect ${flow.replaces.name} again` : `Connect ${appName}`}
      description={
        <>
          The models of your Open LLM Router account{account ? `, connected as ${account}` : ""}. Nothing is saved until Finish.
          {flow.expiresAt ? ` The preview expires ${formatRelativeTime(flow.expiresAt) ?? "soon"}.` : null}
        </>
      }
      footer={
        <>
          <Button type="button" variant="outline" className={TOUCH_BUTTON} disabled={busy} onClick={() => void onCancel()}>
            {cancel.isPending ? <Loader2 aria-hidden className="animate-spin" /> : null}
            Cancel
          </Button>
          {importable ? (
            <Button type="button" className={TOUCH_BUTTON} disabled={busy || blocked} onClick={() => void onFinish()}>
              {finish.isPending ? <Loader2 aria-hidden className="animate-spin" /> : null}
              Finish
            </Button>
          ) : null}
        </>
      }
    >
      <div className="min-w-0 space-y-4">
        <div className="min-w-0 space-y-1">
          <h3 className="text-base font-semibold [overflow-wrap:anywhere]">{appName}</h3>
          <p className="text-sm text-muted-foreground">
            {flow.replaces
              ? `Finish connects ${flow.replaces.name} again with this approval; its name, its defaults and the chats that use it stay. Open LLM Router replaced its previous access when you approved, so Cancel leaves it to be reconnected.`
              : `Finish adds the connection ${flow.connectionName ?? appName} with the models below. Chats and agents send their requests to them through Open LLM Router.`}
          </p>
        </div>

        <RouterClashList clashes={flow.clashes} entries={entries} onRenamed={refreshRouterQueries} />

        <section aria-labelledby={`${id}-models`} className="min-w-0 space-y-2">
          <h4 id={`${id}-models`} className="text-sm font-medium">
            Models
          </h4>
          <RouterModelTable models={flow.models} emptyText="None of the models can be imported now, so there is nothing to connect." />
          {!importable ? (
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
              Connect again once Open LLM Router offers a model {PRODUCT_NAME} can import.
              {flow.manageUrl ? <ManageInRouterLink href={flow.manageUrl} variant="link" /> : null}
            </p>
          ) : null}
        </section>

        {importable && flow.defaultChoice ? (
          <div className="flex min-w-0 items-start gap-3 rounded-lg border px-3 py-3">
            <Checkbox id={`${id}-default`} className="mt-0.5" checked={makeDefault} disabled={busy} onCheckedChange={(checked) => setMakeDefault(checked === true)} />
            <label htmlFor={`${id}-default`} className="min-w-0 space-y-0.5 text-sm">
              <span className="block font-medium [overflow-wrap:anywhere]">
                Use {defaultName} as my default
                {flow.defaultChoice.name ? <code className="ml-1.5 font-mono text-xs font-normal text-muted-foreground">{flow.defaultChoice.modelId}</code> : null}
              </span>
              <span className="block text-xs text-muted-foreground">
                {flow.defaultChoice.effort ? `At its default effort, ${MODEL_EFFORT_LABELS[flow.defaultChoice.effort]}. ` : ""}
                {flow.defaultChoice.checked
                  ? "You have no default model yet: chats and agents that choose no model run on it."
                  : "Your current default stays unless you tick this. Projects and branches keep their own defaults."}
              </span>
            </label>
          </div>
        ) : importable && flow.replaces ? (
          <p className="text-xs text-muted-foreground">Connecting again never changes your defaults.</p>
        ) : null}

        {importable && blocked ? <p className="text-sm text-amber-700 dark:text-amber-400">Finish waits until no model ID clashes with your other connections.</p> : null}
      </div>
    </ResponsiveSheet>
  );
}
