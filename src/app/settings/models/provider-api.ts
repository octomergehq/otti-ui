import { useMemo } from "react";
import type { z } from "zod";
import type { contract } from "../../../../contract";
import type { ListedModel } from "../../../../shared/model-catalog";
import { api, queryClient } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import type { TakenModelIds } from "@/app/components/ModelCatalogEditor";
import { listConnections, takenModelIds } from "./connections";

export type ModelTestBody = z.infer<(typeof contract)["testAiProviderModel"]["body"]>;
export type ModelTestResult = { success: boolean; error?: string; output?: string };
export type LoadModelsBody = z.infer<(typeof contract)["loadOpenAiCompatibleModels"]["body"]>;

/** One model request with a connection's saved or unsaved settings, as the catalog editors' Test Model runs it. */
export function useModelTest() {
  const mutation = api.testAiProviderModel.useMutation();
  const test = async (body: ModelTestBody, fallback = "Model test failed"): Promise<ModelTestResult> => {
    try {
      const result = await mutation.mutateAsync({ body });
      return { success: true, output: result.payload.output };
    } catch (error) {
      return { success: false, error: apiErrorMessage(error, fallback) };
    }
  };
  return { test, isPending: mutation.isPending };
}

/**
 * Load models: the model IDs an OpenAI-compatible endpoint lists at
 * `{baseUrl}/models`, read with a saved connection's settings or unsaved ones
 * (as Test Model), with the name, efforts, context window and output limit the
 * endpoint lists for each. Rejects with the server's or the endpoint's message.
 */
export function useLoadModels() {
  const mutation = api.loadOpenAiCompatibleModels.useMutation();
  const load = async (body: LoadModelsBody): Promise<ListedModel[]> => {
    try {
      return (await mutation.mutateAsync({ body })).payload.models;
    } catch (error) {
      throw new Error(apiErrorMessage(error, "The endpoint did not list its models."));
    }
  };
  return { load, isPending: mutation.isPending };
}

/** The connection list, the models and efforts the composer offers and the names a shared session's transcript reads its models by, after a change. */
export async function refreshAiProviderQueries() {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ["getAiProviderSettings"] }),
    queryClient.invalidateQueries({ queryKey: ["getModelProviders"] }),
    queryClient.invalidateQueries({ queryKey: ["getTeamSessionModel"] }),
  ]);
}

/**
 * The model IDs the account's other connections offer, for an editor of
 * `exceptConnectionId` (none for a new connection): model IDs are unique
 * across the account's connections. Null until the connections are loaded;
 * the server checks again when a catalog is saved.
 */
export function useTakenModelIds(exceptConnectionId?: string): TakenModelIds | null {
  const settings = api.getAiProviderSettings.useQuery({ queryKey: ["getAiProviderSettings"], queryData: {} });
  const payload = settings.data?.status === 200 ? settings.data.payload : null;
  return useMemo(() => (payload ? takenModelIds(listConnections(payload), exceptConnectionId) : null), [payload, exceptConnectionId]);
}
