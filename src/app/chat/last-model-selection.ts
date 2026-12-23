import { client, queryClient } from "@/api/client";
import type { ModelSelection } from "../../../shared/model-selection";
import { offeredSelection, type ModelProviders } from "./model-selection";

const PROVIDERS_QUERY_KEY = ["getModelProviders"] as const;

/**
 * Remembers, for the account, the model and effort a composer sent with, saved a draft with or created an empty chat
 * with: a new chat starts with them where they are offered. In this tab it does at once, so that a chat opened before
 * the save is answered does too. A save that failed leaves the previous choice remembered, which is then read again.
 */
export function rememberModelSelection(selection: ModelSelection) {
  queryClient.setQueriesData<{ status: number; payload: ModelProviders }>({ queryKey: PROVIDERS_QUERY_KEY }, (data) => {
    const initial = data?.status === 200 ? offeredSelection(data.payload, selection) : null;
    return data && initial ? { ...data, payload: { ...data.payload, initial } } : data;
  });
  void client
    .setLastModelSelection({ body: selection })
    .catch(() => undefined)
    .then(() => queryClient.invalidateQueries({ queryKey: PROVIDERS_QUERY_KEY }));
}
