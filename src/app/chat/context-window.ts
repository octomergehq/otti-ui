import { DEFAULT_CONTEXT_WINDOW } from "../../../shared/model-catalog";
import type { ModelSelection } from "../../../shared/model-selection";
import { offeredModel, providerOf, type ModelProviders } from "./model-selection";

/** The context window of the model the composer selected, for its usage meter before the conversation reports one. */
export function selectedModelContextWindow(providers: ModelProviders, selection: ModelSelection | null | undefined, fallback = DEFAULT_CONTEXT_WINDOW): number {
  return offeredModel(providerOf(providers, selection?.connection), selection?.model)?.contextWindow ?? fallback;
}
