import { parseLaunchPayload, type LaunchPayload } from "../../../shared/launch-link";
import { discardComposerDraft, launchDraftOwner } from "../chat/draft-storage";
import { modelSelectionOf, type ModelSelection } from "../../../shared/model-selection";
import { runOptionsOf } from "@ricsam/r5d-api/model-options";

/**
 * The launch link being confirmed lives in sessionStorage: it survives
 * sign-in (GitHub's pages may drop the fragment) and a reload, after the
 * fragment has been removed from the address bar. Once Start chat hands the
 * first message to New Chat's first-message queue, the
 * link keeps that queue entry's id (`entryId`) until the dialog opens its chat
 * or closes, so a reload shows the entry instead of a composer that would
 * start the launch a second time. The composer's draft of the first message
 * belongs to the link (`launchDraftOwner`) and goes when the link goes.
 */
const LINK_KEY = "r5d:launch-link";
const SELECTION_KEY = "r5d:launch-selection";

export type StoredLaunchLink = { id: string; payload: LaunchPayload; entryId: string | null };

function read(): StoredLaunchLink | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(LINK_KEY) ?? "null") as Partial<StoredLaunchLink> | null;
    if (!value || typeof value.id !== "string") return null;
    return { id: value.id, payload: parseLaunchPayload(value.payload), entryId: typeof value.entryId === "string" && value.entryId ? value.entryId : null };
  } catch {
    return null;
  }
}
function write(link: StoredLaunchLink | null) {
  try {
    if (link) sessionStorage.setItem(LINK_KEY, JSON.stringify(link));
    else sessionStorage.removeItem(LINK_KEY);
  } catch {
    /* Storage can be disabled or full; the dialog still works until a reload. */
  }
}
/** The link's draft of the first message goes with the link. */
function forget(link: StoredLaunchLink | null) {
  if (link) void discardComposerDraft(launchDraftOwner(link.id));
}

/** Keeps a link just read from the address bar. The same link again keeps its
 * queue entry and its draft, so opening it twice cannot launch twice. */
export function storeLaunchLink(payload: LaunchPayload): StoredLaunchLink {
  const current = read();
  if (current && JSON.stringify(current.payload) === JSON.stringify(payload)) return current;
  forget(current);
  const link = { id: crypto.randomUUID(), payload, entryId: null };
  write(link);
  return link;
}
export const readLaunchLink = read;
export function clearLaunchLink() {
  const current = read();
  write(null);
  forget(current);
}
/** The queue entry the link's first message went to, or null once the dialog starts over. */
export function saveLaunchEntry(linkId: string, entryId: string | null) {
  const current = read();
  if (current?.id === linkId) write({ ...current, entryId });
}

/** The user's last model, its options and worker in the launch dialog: the
 * fallback after the link and the project's launch defaults. Stored as
 * `{ connection, model, effort?, speed?, daybreak?, workerLabel }`; a value stored with a tier
 * (by an earlier version of the app) names no model. */
export function loadLaunchSelection(): { selection?: ModelSelection; workerLabel?: string } {
  try {
    const value = JSON.parse(localStorage.getItem(SELECTION_KEY) ?? "null") as Record<string, unknown> | null;
    const selection = value ? modelSelectionOf({ connection: value.connection, model: value.model, ...runOptionsOf(value) }) : undefined;
    return {
      ...(selection ? { selection } : {}),
      ...(typeof value?.workerLabel === "string" && value.workerLabel ? { workerLabel: value.workerLabel } : {}),
    };
  } catch {
    return {};
  }
}
export function saveLaunchSelection({ selection, workerLabel }: { selection: ModelSelection | null; workerLabel: string }) {
  try {
    localStorage.setItem(SELECTION_KEY, JSON.stringify({ ...(selection ?? {}), workerLabel }));
  } catch {
    /* Storage can be disabled or full. */
  }
}
