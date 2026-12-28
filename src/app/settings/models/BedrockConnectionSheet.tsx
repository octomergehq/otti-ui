/**
 * Create and edit an AWS Bedrock connection. `BedrockConfigForm` is the sheet
 * with the form, which takes the whole screen on phones. Its Save checks the
 * connection with a model request. Its model
 * editor flags IDs the account's other connections offer through
 * `TakenModelIdsContext`; the server refuses them on Save.
 */
import { useMemo } from "react";
import { api } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { BedrockConfigForm, type BedrockConnectionConfig, type BedrockSavePayload } from "@/app/components/BedrockConfigForm";
import { TakenModelIdsContext } from "@/app/components/ModelCatalogEditor";
import { useBackCloses } from "@/app/navigation/use-app-history";
import type { ConnectionOf, SavedConnection } from "./connections";
import { useModelTest, useTakenModelIds } from "./provider-api";

export function BedrockConnectionSheet({
  connection,
  onClose,
  onBack,
  onSaved,
}: {
  /** The connection to edit; none to create one. */
  connection?: ConnectionOf<"bedrock">;
  onClose: () => void;
  /** Back from a create, to choose another type. */
  onBack?: () => void;
  onSaved: (saved: SavedConnection) => void;
}) {
  const create = api.createBedrockConnection.useMutation();
  const update = api.updateBedrockConnection.useMutation();
  const { test } = useModelTest();
  const taken = useTakenModelIds(connection?.id);
  const saving = create.isPending || update.isPending;
  // On a phone Back is the form's own: to the choice of a type.
  useBackCloses(!connection && !!onBack, () => {
    if (!saving) onBack?.();
  });

  // Stable while the sheet is open: the form resets its fields when this changes.
  const config = useMemo<BedrockConnectionConfig | undefined>(
    () =>
      connection
        ? {
            id: connection.id,
            name: connection.name,
            region: connection.region,
            modelCatalog: connection.modelCatalog,
            ...(connection.defaultEfforts ? { defaultEfforts: connection.defaultEfforts } : {}),
            ...(connection.modelCatalogUnreadable ? { modelCatalogUnreadable: true } : {}),
          }
        : undefined,
    [connection],
  );

  const handleSave = async (payload: BedrockSavePayload, connectionId?: string) => {
    try {
      if (connectionId) {
        await update.mutateAsync({
          params: { connectionId },
          body: {
            name: payload.name,
            awsAccessKey: payload.awsAccessKey,
            awsSecretKey: payload.awsSecretKey,
            awsSessionToken: payload.awsSessionToken ?? null,
            awsRegion: payload.awsRegion,
            modelCatalog: payload.modelCatalog,
            defaultEfforts: payload.defaultEfforts,
            validate: payload.validate,
          },
        });
        onSaved({ provider: "bedrock", connectionId, name: payload.name, created: false });
        return { success: true };
      }
      if (!payload.awsAccessKey || !payload.awsSecretKey) {
        return { success: false, error: "Access key and secret key are required for new Bedrock connections" };
      }
      const response = await create.mutateAsync({
        body: {
          name: payload.name,
          awsAccessKey: payload.awsAccessKey,
          awsSecretKey: payload.awsSecretKey,
          awsSessionToken: payload.awsSessionToken,
          awsRegion: payload.awsRegion,
          modelCatalog: payload.modelCatalog,
          defaultEfforts: payload.defaultEfforts,
          validate: payload.validate,
        },
      });
      onSaved({ provider: "bedrock", connectionId: response.payload.connectionId, name: payload.name, created: true });
      return { success: true, connectionId: response.payload.connectionId };
    } catch (error) {
      return { success: false, error: apiErrorMessage(error, "Failed to save Bedrock connection") };
    }
  };

  return (
    <TakenModelIdsContext.Provider value={taken}>
      <BedrockConfigForm
        connection={config}
        onSave={handleSave}
        isSaving={saving}
        onTestModel={({ connectionId, awsAccessKey, awsSecretKey, awsSessionToken, awsRegion, modelId, prompt }) =>
          test({ provider: "bedrock", connectionId, awsAccessKey, awsSecretKey, awsSessionToken, awsRegion, modelId, prompt }, "Connection failed")
        }
        onClose={onClose}
        onBack={onBack}
      />
    </TakenModelIdsContext.Provider>
  );
}
