/**
 * What waits for the account's owner: the requests of an agent, an API key or a program on one of their computers that
 * give lasting access, and lost passkeys that are about to be removed. The app shows them on every page
 * (OwnerNotices.tsx) and decides each request on its own page.
 */
import { api, client, queryClient } from "@/api/client";
import type { PasskeyQuestions } from "@/app/confirmation/passkey-answer";
import { keepProof } from "@/app/confirmation/proof";
import { serverNow } from "@/platform-lib/server-clock";
import type { ApprovalSummary, ApprovalView } from "../../../shared/approvals";
import type { ConfirmationAnswer, PasskeyReset } from "../../../shared/confirmation";

export const WAITING_KEY = ["listApprovals"] as const;
const viewKey = (id: string) => ["getApproval", id] as const;

/** What waits, which the change feed refreshes at once, also in a page that is open already. */
export function useWaiting(enabled = true): { approvals: readonly ApprovalSummary[]; passkeyReset: PasskeyReset | null } {
  const query = api.listApprovals.useQuery({ queryKey: [...WAITING_KEY], queryData: {}, enabled, retry: false });
  if (!enabled || query.data?.status !== 200) return { approvals: [], passkeyReset: null };
  const { approvals, passkeyReset } = query.data.payload, now = serverNow();
  return { approvals: approvals.filter((approval) => Date.parse(approval.expiresAt) > now), passkeyReset };
}

/** One request, as its page shows it; read again now and then for who may prompt its chat and until when it waits. */
export function useApproval(id: string) {
  return api.getApproval.useQuery({ queryKey: [...viewKey(id)], queryData: { params: { approvalId: id } }, retry: false, refetchInterval: 30_000 });
}

async function decided(id: string, view: ApprovalView): Promise<ApprovalView> {
  await Promise.all([queryClient.invalidateQueries({ queryKey: [...viewKey(id)] }), queryClient.invalidateQueries({ queryKey: [...WAITING_KEY] })]);
  return view;
}

export const sendApprovalCode = async (id: string) => (await client.sendApprovalCode({ params: { approvalId: id } })).payload;
/** Where its confirmation gets the passkey's question. */
export const approvalQuestions = (id: string): PasskeyQuestions => ({
  ask: async () => (await client.askApprovalPasskey({ params: { approvalId: id } })).payload,
  openSheet: async () => (await client.openApprovalSheet({ params: { approvalId: id } })).payload.ticket,
});
/** Approves the request with the owner's answer, or with a sign-in made since it was asked. The page holds its proof
 * from then on, for what the person does there themselves. */
export async function approveRequest(id: string, answer?: ConfirmationAnswer): Promise<ApprovalView> {
  const { proof, ...view } = (await client.approveApproval({ params: { approvalId: id }, body: answer ?? {} })).payload;
  if (proof) keepProof(proof);
  return decided(id, view);
}
export const denyRequest = async (id: string) => decided(id, (await client.denyApproval({ params: { approvalId: id } })).payload);
