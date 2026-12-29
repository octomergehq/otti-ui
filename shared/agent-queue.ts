/**
 * Why a queued session's agent hasn't started, and how the chat says it. The server decides (its runner's own limits);
 * a session that nothing here holds starts within a second.
 */
import { FREE_PLAN } from "./billing-plans";

export type QueuedFor = {
  /** `account`: its account runs as many agents at once as it may. `free_places`: accounts on Free run as many
   * together as they may. `server`: every account together does. */
  reason: "account" | "free_places" | "server";
  /** The limit that holds it. */
  limit: number;
  /** Its account is on Free, so a plan would let it start sooner. */
  free: boolean;
  /** In a team's own chat, the member it works for: the limits are theirs. */
  person?: string;
};

const agents = (count: number) => `${count.toLocaleString("en-US")} ${count === 1 ? "agent" : "agents"}`;

/** What the session waits for, in the words of everyone who reads it: its owner, a teammate, anyone with its link. */
export function queuedForText(queued: QueuedFor): { label: string; detail: string } {
  if (queued.reason === "account")
    return queued.limit === 0
      ? { label: "Waiting", detail: "An administrator stopped this account's agents. This one starts once they run again." }
      : {
          label: "Waiting for another agent to finish",
          detail: queued.person
            ? `It works for ${queued.person}, whose plan runs ${agents(queued.limit)} at once. This one starts by itself.`
            : `${queued.free ? FREE_PLAN.name : "This account"} runs ${agents(queued.limit)} at once. This one starts by itself.`,
        };
  if (queued.reason === "free_places")
    return {
      label: "Waiting for a place",
      detail: queued.limit === 0
        ? `Agents on ${FREE_PLAN.name} are paused right now. This one starts by itself when they run again.`
        : `The accounts on ${FREE_PLAN.name} share a limited number of places, and all are taken right now. This agent starts by itself when one opens.`,
    };
  return { label: "Waiting for a place", detail: "The server runs as many agents as it can right now. This one starts by itself when another finishes." };
}
