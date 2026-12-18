/**
 * Whether this installation's storage keeps branches by any name the rule takes. Until its foundation is upgraded, a
 * new branch's name is also one the earlier rule takes;
 * the dialogs that name a new branch say so under the name, as for the rule's other refusals, and the server refuses
 * such a name anyway (503 `storage_upgrade_required`). Also the line for a code point Unicode may not assign, which
 * the server decides.
 */
import { api } from "@/api/client";
import { earlierRuleTakes, storageUpgradeRefusal } from "@ricsam/r5d-api/branch-names";
import { PRODUCT_NAME } from "@/app/product-name";

/** What the server last read from storage: true, false, or null while unknown (not asked yet, or the read failed;
 * the server then decides when the name is sent). Asked while `enabled` (a dialog that names a new branch is open),
 * again when the answer is a minute old. */
export function useBranchNameStorage(enabled: boolean): boolean | null {
  const query = api.getBranchNameStorage.useQuery({ queryKey: ["getBranchNameStorage"], queryData: {}, enabled, staleTime: 60_000 });
  return query.data?.payload.takesAnyName ?? null;
}

/** The line under a new branch's name when storage can't keep it yet, or null. */
export function storageNameRefusal(name: string, takesAnyName: boolean | null): string | null {
  return takesAnyName === false && name && !earlierRuleTakes(name) ? storageUpgradeRefusal(name, PRODUCT_NAME) : null;
}

/** The line under a new branch's name that holds a code point this browser's Unicode tables say Unicode doesn't
 * assign (`unassignedCodePointsProblem`): shown, not blocking, since the server's tables may be newer and decide. */
export function unassignedCodePointsNote(problem: string): string {
  return `The name ${problem}, by this browser's Unicode tables. ${PRODUCT_NAME} checks it with its own when you create it.`;
}
