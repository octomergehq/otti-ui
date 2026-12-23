/**
 * The sheets Settings → Models opens, one at a time: Add connection
 * (the type, then that type's form), Edit and Rename; and what happens once
 * one saved. The setup checklist's Models step opens the same Add
 * connection, so a connection is added there exactly as in Settings.
 *
 * With `router` (Settings → Models, where this r5d has Open LLM Router's
 * client), Add connection also offers Open LLM Router, whose step
 * starts the router's flow in this tab. The setup checklist's Models step
 * doesn't pass it: it starts the router's flow from its own Add providers, in
 * a window that returns to the checklist, and its Add an API key opens
 * these sheets for the key types.
 */
import { api } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { toast } from "@/components/ui/toast";
import { invalidateUsageQueries } from "@/app/usage/format";
import type { ConnectionOf, EditableEntry, SavedConnection } from "./connections";
import { refreshAiProviderQueries } from "./provider-api";
import { AddConnectionSheet } from "./AddConnectionSheet";
import { ApiConnectionSheet, type ApiFormTarget } from "./ApiConnectionSheet";
import { BedrockConnectionSheet } from "./BedrockConnectionSheet";
import { RenameConnectionSheet } from "./RenameConnectionSheet";
import { RouterConnectSheet } from "./RouterConnectSheet";

export type ConnectionSheet =
  | { kind: "choose" }
  /** `fromChooser`: Back on the first step returns to the type choice. */
  | { kind: "api"; target: ApiFormTarget; fromChooser: boolean }
  | { kind: "bedrock"; connection?: ConnectionOf<"bedrock">; fromChooser: boolean }
  | { kind: "rename"; entry: EditableEntry }
  /** Connecting Open LLM Router: what it means, then Connect. */
  | { kind: "router-connect" };

function apiSheetKey(target: ApiFormTarget): string {
  return [target.mode, target.provider, target.mode === "edit" ? target.connection.id : (target.source?.id ?? "new")].join(":");
}

/** The open sheet, if any. `onChange(null)` closes it. */
export function ConnectionSheets({
  sheet,
  onChange,
  onSaved,
  router,
}: {
  sheet: ConnectionSheet | null;
  onChange: (sheet: ConnectionSheet | null) => void;
  onSaved: (saved: SavedConnection) => void;
  /** Open LLM Router's client is configured here: Add connection offers its apps. */
  router?: { routerUrl: string | null };
}) {
  const close = () => onChange(null);
  const backToChooser = () => onChange({ kind: "choose" });
  switch (sheet?.kind) {
    case "choose":
      return (
        <AddConnectionSheet
          router={!!router}
          onClose={close}
          onChoose={(type) =>
            onChange(
              type === "open_llm_router"
                ? { kind: "router-connect" }
                : type === "bedrock"
                  ? { kind: "bedrock", fromChooser: true }
                  : { kind: "api", target: { mode: "create", provider: type }, fromChooser: true },
            )
          }
        />
      );
    case "api":
      return (
        <ApiConnectionSheet
          key={apiSheetKey(sheet.target)}
          target={sheet.target}
          onClose={close}
          onBack={sheet.fromChooser ? backToChooser : undefined}
          onSaved={onSaved}
        />
      );
    case "bedrock":
      return (
        <BedrockConnectionSheet
          key={sheet.connection?.id ?? "new"}
          connection={sheet.connection}
          onClose={close}
          onBack={sheet.fromChooser ? backToChooser : undefined}
          onSaved={onSaved}
        />
      );
    case "rename":
      return <RenameConnectionSheet key={sheet.entry.key} entry={sheet.entry} onClose={close} onSaved={onSaved} />;
    case "router-connect":
      return router ? <RouterConnectSheet routerUrl={router.routerUrl} onClose={close} onBack={backToChooser} /> : null;
    default:
      return null;
  }
}

/**
 * What a sheet's save does next: the sheet closes at once and the list
 * refreshes behind it, and so do the costs, since a connection keeps its
 * models' prices. A connection added is enabled; added while none is the
 * default, it becomes the default, so a new account is set up in one step.
 */
export function useConnectionSaved({ hasDefault, onClose }: { hasDefault: boolean; onClose: () => void }) {
  const setProvider = api.setAiProvider.useMutation();
  return (saved: SavedConnection) => {
    onClose();
    const startUsing = saved.created && !hasDefault;
    void (async () => {
      let usingError: string | null = null;
      if (startUsing) {
        try {
          await setProvider.mutateAsync({ body: { provider: saved.provider, connectionId: saved.connectionId } });
        } catch (error) {
          usingError = apiErrorMessage(error, "Choose it in the list to make it the default.");
        }
      }
      await Promise.all([refreshAiProviderQueries(), invalidateUsageQueries()]);
      if (usingError) toast.error(`Added ${saved.name}, but could not make it the default`, usingError);
      else if (saved.created) toast(`Added ${saved.name}`, { description: startUsing ? "It is now the default." : "It is enabled: chats and agents can choose it." });
      else toast(`Saved ${saved.name}`);
    })();
  };
}
