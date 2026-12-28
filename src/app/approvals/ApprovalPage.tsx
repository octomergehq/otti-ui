/** A request's own page (`/approve/<id>`), which its notification, its email and the line on every page open. */
import { Loader2, LogIn } from "lucide-react";
import { apiErrorMessage } from "@/api/api-error";
import { useDocumentTitle } from "@/app/document-title";
import { Button } from "@/components/ui/button";
import { authClient } from "@/platform-lib/auth-client";
import { approvalPath } from "../../../shared/approvals";
import { ApprovalPanel } from "./ApprovalPanel";
import { useApproval } from "./approvals";

export function ApprovalPage({ approvalId }: { approvalId: string }) {
  // The session, not an API call: a signed-out visitor's 401 from the API leaves for `/`, and this page keeps its address.
  const session = authClient.useSession();
  const query = useApproval(approvalId, !!session.data);
  const approval = query.data?.status === 200 ? query.data.payload : null;
  useDocumentTitle(approval?.title ?? "Approve a request");
  return (
    <section className="mx-auto w-full min-w-0 max-w-lg py-6 sm:py-16">
      <div className="sm:rounded-xl sm:border sm:border-border sm:bg-card sm:p-8 sm:shadow-sm">
        {session.isPending || (session.data && query.isPending) ? (
          <Loader2 aria-label="Loading" className="size-5 animate-spin text-muted-foreground" />
        ) : !session.data ? (
          <div className="space-y-4">
            <h1 className="text-2xl font-semibold tracking-tight">Sign in to see this request</h1>
            <Button className="h-11 w-full" onClick={() => window.location.assign(`/api/auth/login?returnTo=${encodeURIComponent(approvalPath(approvalId))}`)}>
              <LogIn aria-hidden className="size-4" />
              Sign in
            </Button>
          </div>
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
