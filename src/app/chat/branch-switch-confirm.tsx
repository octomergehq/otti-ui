/**
 * Prompt shown before forking, rolling back ("Continue from here"), or editing
 * an earlier message when the conversation was operating on a different branch
 * at that point in time than its current branch.
 *
 * Lets the user choose whether to switch (or start the fork) on that earlier
 * branch or stay on the current branch. Commits and files on disk are never
 * modified.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { GitBranch } from "lucide-react";
import { client as apiClient } from "@/api/client";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export type BranchSwitchAction = "fork" | "rollback" | "edit";

export type BranchSwitchDecision =
  | { proceed: false }
  | { proceed: true; branchName?: string };

type BranchStatus = "live" | "archived" | "archiving" | "deleting" | "deleted";

type PendingChoice = {
  action: BranchSwitchAction;
  currentBranch: string;
  nodeBranch: string;
  branchStatus: BranchStatus;
  resolve: (decision: BranchSwitchDecision) => void;
};

function unavailableStatusPhrase(status: Exclude<BranchStatus, "live">): string {
  switch (status) {
    case "archived":
      return "has been archived";
    case "archiving":
      return "is being archived";
    case "deleting":
      return "is being deleted";
    case "deleted":
      return "no longer exists";
  }
}

function actionLabel(action: BranchSwitchAction): { titleVerb: string; stayLabel: string; switchPrefix: string; fallbackVerb: string; fallbackButton: string } {
  switch (action) {
    case "fork":
      return {
        titleVerb: "Start fork on branch",
        stayLabel: "Keep current branch",
        switchPrefix: "Fork on",
        fallbackVerb: "fork this conversation",
        fallbackButton: "Fork on current branch",
      };
    case "rollback":
      return {
        titleVerb: "Switch back to branch",
        stayLabel: "Stay on current branch",
        switchPrefix: "Switch to",
        fallbackVerb: "continue from here",
        fallbackButton: "Continue on current branch",
      };
    case "edit":
      return {
        titleVerb: "Switch back to branch",
        stayLabel: "Stay on current branch",
        switchPrefix: "Switch to",
        fallbackVerb: "send the edited message",
        fallbackButton: "Send on current branch",
      };
  }
}

/**
 * Promise-based dialog for optional branch switching on fork, rollback, and
 * message edit. When `hasBranchHistory` is false, resolves immediately without
 * making a network request.
 */
export function useBranchSwitchConfirm({
  sessionId,
  hasBranchHistory,
}: {
  sessionId: string;
  hasBranchHistory: boolean;
}) {
  const [pending, setPending] = useState<PendingChoice | null>(null);
  const [checking, setChecking] = useState(false);
  const pendingRef = useRef<PendingChoice | null>(null);
  const checkingRef = useRef(false);

  const settle = useCallback((decision: BranchSwitchDecision) => {
    const current = pendingRef.current;
    if (!current) return;
    pendingRef.current = null;
    setPending(null);
    current.resolve(decision);
  }, []);

  useEffect(() => {
    return () => {
      if (pendingRef.current) {
        const current = pendingRef.current;
        pendingRef.current = null;
        current.resolve({ proceed: false });
      }
    };
  }, []);

  const confirmBranchSwitch = useCallback(
    async (action: BranchSwitchAction, nodeId: string | null): Promise<BranchSwitchDecision> => {
      if (!hasBranchHistory) return { proceed: true };
      if (pendingRef.current || checkingRef.current) return { proceed: false };
      checkingRef.current = true;
      setChecking(true);
      try {
        const response = await apiClient.getChatSessionBranchAt({
          params: { sessionId },
          query: nodeId ? { nodeId } : {},
        });
        if (response.status !== 200) {
          throw new Error("Could not check which branch this conversation was on at that point.");
        }
        const info = response.payload;
        if (!info.applicable || !info.differs) {
          return { proceed: true };
        }
        return await new Promise<BranchSwitchDecision>((resolve) => {
          const next: PendingChoice = {
            action,
            currentBranch: info.currentBranch,
            nodeBranch: info.nodeBranch,
            branchStatus: info.branchStatus,
            resolve,
          };
          pendingRef.current = next;
          setPending(next);
        });
      } finally {
        checkingRef.current = false;
        setChecking(false);
      }
    },
    [hasBranchHistory, sessionId],
  );

  const labels = pending ? actionLabel(pending.action) : null;
  const live = pending?.branchStatus === "live";

  const branchSwitchDialog = (
    <AlertDialog
      open={pending !== null}
      onOpenChange={(open) => {
        if (!open) settle({ proceed: false });
      }}
    >
      <AlertDialogContent>
        {pending && labels ? (
          <>
            <AlertDialogHeader>
              <AlertDialogTitle className="flex items-center gap-2">
                <GitBranch className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 break-all">
                  {live ? `${labels.titleVerb} ${pending.nodeBranch}?` : `Branch ${pending.nodeBranch} is unavailable`}
                </span>
              </AlertDialogTitle>
              <AlertDialogDescription asChild>
                <div className="space-y-2">
                  {live ? (
                    <>
                      <p>
                        {pending.action === "edit" ? "When this message was sent" : "At that point in the conversation"}, this session was operating on{" "}
                        <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground break-all">{pending.nodeBranch}</code>{" "}
                        (it is currently on{" "}
                        <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground break-all">{pending.currentBranch}</code>).
                      </p>
                      <p>
                        {pending.action === "fork"
                          ? "Choose whether to start the forked conversation on that earlier branch or keep the current branch."
                          : "Would you like to switch this conversation back to that branch as well? Only the conversation's branch changes — commits and files on disk are left untouched."}
                      </p>
                    </>
                  ) : (
                    <>
                      <p>
                        {pending.action === "edit" ? "When this message was sent" : "At that point in the conversation"}, this session was operating on{" "}
                        <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground break-all">{pending.nodeBranch}</code>, which{" "}
                        {unavailableStatusPhrase(pending.branchStatus as Exclude<BranchStatus, "live">)}.
                      </p>
                      <p>
                        You can still {labels.fallbackVerb} on the current branch (
                        <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground break-all">{pending.currentBranch}</code>).
                      </p>
                    </>
                  )}
                </div>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter className="sm:flex-wrap sm:gap-2">
              <AlertDialogCancel onClick={() => settle({ proceed: false })}>Cancel</AlertDialogCancel>
              {live ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    title={pending.currentBranch}
                    onClick={() => settle({ proceed: true })}
                  >
                    {labels.stayLabel}
                  </Button>
                  <AlertDialogAction
                    title={pending.nodeBranch}
                    onClick={() => settle({ proceed: true, branchName: pending.nodeBranch })}
                  >
                    <span className="max-w-[16rem] truncate">
                      {labels.switchPrefix} {pending.nodeBranch}
                    </span>
                  </AlertDialogAction>
                </>
              ) : (
                <AlertDialogAction title={pending.currentBranch} onClick={() => settle({ proceed: true })}>
                  {labels.fallbackButton}
                </AlertDialogAction>
              )}
            </AlertDialogFooter>
          </>
        ) : null}
      </AlertDialogContent>
    </AlertDialog>
  );

  return { confirmBranchSwitch, branchSwitchDialog, branchSwitchChecking: checking };
}
