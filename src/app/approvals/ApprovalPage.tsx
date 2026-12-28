/** A request's own page (`/approve/<id>`), which its notification, its email and the line on every page open. Whoever is
 * signed out comes back to it once they signed in (sign-in-return.ts). */
import { Loader2 } from "lucide-react";
import { apiErrorMessage } from "@/api/api-error";
import { useDocumentTitle } from "@/app/document-title";
import { ApprovalPanel } from "./ApprovalPanel";
import { useApproval } from "./approvals";

export function ApprovalPage({ approvalId }: { approvalId: string }) {
  const query = useApproval(approvalId);
  const approval = query.data?.status === 200 ? query.data.payload : null;
  useDocumentTitle(approval?.title ?? "Approve a request");
  return (
    <section className="mx-auto w-full min-w-0 max-w-lg py-6 sm:py-16">
      <div className="sm:rounded-xl sm:border sm:border-border sm:bg-card sm:p-8 sm:shadow-sm">
        {query.isPending ? (
          <Loader2 aria-label="Loading" className="size-5 animate-spin text-muted-foreground" />
        ) : approval ? (
          <ApprovalPanel approval={approval} />
        ) : (
          <p role="alert" className="text-sm text-muted-foreground">
            {apiErrorMessage(query.error, "This request couldn't be loaded. Try again.")}
          </p>
        )}
      </div>
    </section>
  );
}
