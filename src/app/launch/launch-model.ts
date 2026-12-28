import { isModelEffort, MODEL_EFFORT_LABELS } from "@ricsam/r5d-api/model-efforts";
import { modelLabel } from "../../../shared/model-catalog";
import { sameConnection, type ModelSelection } from "../../../shared/model-selection";
import { modelSelectionText, offeredModel, offeredSelection, selectionOn, type ModelProviders } from "../chat/model-selection";

/**
 * The model and effort the launch dialog preselects, with a
 * notice for each part of the link it can't follow:
 *
 * - the link's model, on the scope's default provider when that offers the
 *   ID, else on the first provider that does, at the link's effort when the
 *   model accepts it, else at its default effort;
 * - else the project's launch default when it is still offered;
 * - else the user's last choice in the dialog, when it is still offered;
 * - else what a new chat on the branch starts with (`initial`).
 *
 * An effort the link names without a model applies to the model chosen this
 * way when that model accepts it. Null without providers.
 */
export function launchModelSelection(
  providers: ModelProviders,
  link: { model?: string; effort?: string },
  projectDefault: ModelSelection | null | undefined,
  lastChoice: ModelSelection | undefined,
): { selection: ModelSelection | null; notices: string[] } {
  const notices: string[] = [];
  const wantedEffort = isModelEffort(link.effort) ? link.effort : undefined;
  const effortNotice = (selection: ModelSelection) => {
    if (!link.effort || selection.effort === link.effort) return;
    const model = offeredModel(
      providers.providers.find((provider) => sameConnection(provider.connection, selection.connection)),
      selection.model,
    );
    const name = model ? modelLabel(model) : selection.model;
    notices.push(
      selection.effort
        ? `The link asks for the effort ${link.effort}, which ${name} doesn't take, so ${MODEL_EFFORT_LABELS[selection.effort]} is preselected.`
        : `The link asks for the effort ${link.effort}, but ${name} takes no effort setting.`,
    );
  };

  if (link.model) {
    const offering = providers.providers.filter((provider) => offeredModel(provider, link.model));
    const provider = offering.find((candidate) => sameConnection(candidate.connection, providers.defaultConnection)) ?? offering[0];
    const model = offeredModel(provider, link.model);
    if (provider && model) {
      const selection = selectionOn(provider, model, wantedEffort ? { effort: wantedEffort } : {});
      effortNotice(selection);
      return { selection, notices };
    }
  }

  const fallback =
    (projectDefault ? offeredSelection(providers, projectDefault) : null) ??
    (lastChoice ? offeredSelection(providers, lastChoice) : null) ??
    providers.initial;
  // An effort named alone runs the fallback model at it, when that model takes it.
  const withLinkEffort = fallback && !link.model && wantedEffort ? offeredSelection(providers, { ...fallback, effort: wantedEffort }) : null;
  const selection = withLinkEffort && withLinkEffort.effort === wantedEffort ? withLinkEffort : fallback;
  if (link.model) {
    notices.push(
      `The link asks for the model ${link.model}, which none of your enabled providers offers, so ${selection ? modelSelectionText(providers, selection) : "another model"} is preselected.`,
    );
  } else if (selection) {
    effortNotice(selection);
  }
  return { selection, notices };
}
