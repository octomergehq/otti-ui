/**
 * Refusals that wait for the person, as the API clients read them. Any route may answer 403 with what it waits for:
 * `confirmation`, which "Confirm it's you" asks (src/app/confirmation/questions.ts), or `approval`, the request that the
 * desktop app's window opens (src/app/approvals/approval-requests.ts), and `code`, which says so. A client keeps only what the
 * route's own schema names, so a route that doesn't name these would show the refusal's words and never ask. Read here,
 * for every route, whatever its 403 declares; a route that declares none already hands on the whole answer.
 */
import type { Contract } from "@richie-rpc/core";
import { z } from "zod";

/** What says that a refusal waits, and for what. Not checked here: whoever asks reads them with their own schemas. */
const waitsFor = z.object({ code: z.unknown().optional(), confirmation: z.unknown().optional(), approval: z.unknown().optional() });

/** The contract, with what a refusal waits for kept on every route. */
export function withRefusals<T extends Contract>(contract: T): T {
  return Object.fromEntries(
    Object.entries(contract).map(([name, endpoint]) => {
      const refusal = endpoint.errorResponses?.[403];
      return [name, refusal ? { ...endpoint, errorResponses: { ...endpoint.errorResponses, 403: refusal.and(waitsFor) } } : endpoint];
    }),
  ) as T;
}
