import { createFileRoute, useParams } from "@richie-router/react";
import { ApprovalPage } from "@/app/approvals/ApprovalPage";

/** A request that waits for the account's owner: /approve/<id>. */
function ApprovalRoute() {
  const { approvalId } = useParams() as { approvalId: string };
  return <ApprovalPage key={approvalId} approvalId={approvalId} />;
}

export const Route = createFileRoute("/approve/$approvalId")({ component: ApprovalRoute });
