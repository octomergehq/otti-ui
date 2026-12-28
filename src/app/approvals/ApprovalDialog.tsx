/** Inside Otti Desktop, the request the page's own call waits for, decided in place (approval-requests.ts). */
import { useEffect, useSyncExternalStore } from "react";
import { Loader2 } from "lucide-react";
import { apiErrorMessage } from "@/api/api-error";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ApprovalPanel } from "./ApprovalPanel";
import { openApproval, subscribeToApproval, type OpenApproval } from "./approval-requests";
import { denyRequest, useApproval } from "./approvals";

export function ApprovalDialog() {
  const open = useSyncExternalStore(subscribeToApproval, openApproval, () => null);
  // Closing it takes the request back: the page's call is over, so nothing of it is left waiting.
  const close = ({ approval, settle }: OpenApproval) => {
    settle(false);
    void denyRequest(approval.id).catch(() => undefined);
  };
  return (
    <Dialog open={open !== null} onOpenChange={(next) => !next && open && close(open)}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-md">{open ? <Request key={open.approval.id} open={open} /> : null}</DialogContent>
    </Dialog>
  );
}

function Request({ open }: { open: OpenApproval }) {
  const query = useApproval(open.approval.id, true);
  const approval = query.data?.status === 200 ? query.data.payload : null;
  // Decided elsewhere meanwhile, in the browser or on the phone: the page's call goes on, or ends.
  const status = approval?.status ?? "pending";
  useEffect(() => {
    if (status !== "pending") open.settle(status === "approved" || status === "used");
  }, [status, open]);
  return (
    <>
      <DialogTitle className="sr-only">{approval?.title ?? "Approve this"}</DialogTitle>
      <DialogDescription className="sr-only">Confirm it's you to go on.</DialogDescription>
      {approval ? (
        <ApprovalPanel approval={approval} own onDecided={(approved) => open.settle(approved)} />
      ) : query.isPending ? (
        <Loader2 aria-label="Loading" className="size-5 animate-spin text-muted-foreground" />
      ) : (
        <p role="alert" className="text-sm text-muted-foreground">
          {apiErrorMessage(query.error, "This request couldn't be loaded. Try again.")}
        </p>
      )}
    </>
  );
}
