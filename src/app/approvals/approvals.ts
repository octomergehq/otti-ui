/**
 * Requests that wait for the account's owner: what an agent, an API key or a program on one of their computers asked
 * that gives lasting access. The app shows them on every page and decides each on its own page.
 */
import { api, client, queryClient } from "@/api/client";
import type { ApprovalSummary, ApprovalView } from "../../../shared/approvals";

const LIST_KEY = ["listApprovals"] as const;
const viewKey = (id: string) => ["getApproval", id] as const;

/** The requests that wait, which the change feed refreshes at once. */
export function useWaitingApprovals(enabled: boolean): readonly ApprovalSummary[] {
  const query = api.listApprovals.useQuery({ queryKey: [...LIST_KEY], queryData: {}, enabled, retry: false });
  const now = Date.now();
  return enabled && query.data?.status === 200 ? query.data.payload.approvals.filter((approval) => Date.parse(approval.expiresAt) > now) : [];
}

/** One request, as its page shows it; read again now and then for who may prompt its chat and until when it waits. */
export function useApproval(id: string, enabled: boolean) {
  return api.getApproval.useQuery({ queryKey: [...viewKey(id)], queryData: { params: { approvalId: id } }, enabled, retry: false, refetchInterval: 30_000 });
}

async function decided(id: string, view: ApprovalView): Promise<ApprovalView> {
  await Promise.all([queryClient.invalidateQueries({ queryKey: [...viewKey(id)] }), queryClient.invalidateQueries({ queryKey: [...LIST_KEY] })]);
  return view;
}

export const sendApprovalCode = async (id: string) => (await client.sendApprovalCode({ params: { approvalId: id } })).payload;
/** Approves the request with the emailed code, or with a sign-in made since it was asked. */
export const approveRequest = async (id: string, proof: { code?: string }) => decided(id, (await client.approveApproval({ params: { approvalId: id }, body: proof })).payload);
export const denyRequest = async (id: string) => decided(id, (await client.denyApproval({ params: { approvalId: id } })).payload);
