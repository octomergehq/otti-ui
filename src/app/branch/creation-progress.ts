/**
 * A running branch creation's step in words. The server records the step a creation runs on its intent, and
 * the project's branch list carries it (`creations[].progress`); the change feed's `branches` family refreshes that
 * list when the step changes, so nothing polls it. The Branches page's row of a creation, the New branch dialog and a
 * remote branch's row while it is added show it: a big repository's branch takes a while to fetch and store, and its
 * checkout may wait for storage, which the step then says instead of a request that ends in an error.
 */
import { useProjectBranches } from "@/app/sidebar/branch-state";

/** A creation's step, as the branch list's `creations` carries it (contract.ts, projectBranchCreationResponseSchema). */
export type BranchCreationProgress = { step: "fetch" | "store" | "prepare" | "checkout" | "wait"; since: string; bytes?: number };

/** "181 MiB": the size of a history being stored. */
function historySize(bytes: number) {
  const mebibytes = bytes / (1024 * 1024);
  return mebibytes >= 1 ? `${mebibytes >= 100 ? mebibytes.toFixed(0) : mebibytes.toFixed(1)} MiB` : `${Math.max(1, Math.round(bytes / 1024))} KiB`;
}

/** The step in words, such as "Fetching from the repository"; null without one. */
export function creationStepText(progress: BranchCreationProgress | null | undefined): string | null {
  switch (progress?.step) {
    case "fetch":
      return "Fetching from the repository";
    case "store":
      return progress.bytes ? `Storing its history (${historySize(progress.bytes)})` : "Storing its history";
    case "prepare":
      return "Its worker prepares its files";
    case "checkout":
      return "Creating its checkout";
    case "wait":
      return "Creating its checkout (storage was busy; asking again)";
    default:
      return null;
  }
}

/** The step of creation `creationId` (the creation request's `requestId`) in project `projectId`, in words, while
 * the project's branch list lists it as running; null otherwise, or while `creationId` is null. */
export function useCreationStep(projectId: string | null | undefined, creationId: string | null | undefined): string | null {
  const branches = useProjectBranches(projectId, !!creationId);
  if (!creationId) return null;
  return creationStepText(branches.data?.payload.creations?.find((creation) => creation.id === creationId)?.progress);
}
