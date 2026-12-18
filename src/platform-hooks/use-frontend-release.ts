import { useCallback, useEffect, useSyncExternalStore } from "react";
import { frontendRelease, holdReload, type FrontendReleaseState, type ReloadHoldReason } from "@/platform-lib/frontend-release";

const CURRENT: FrontendReleaseState = { status: "current" };
const noSubscription = () => () => {};

/** Whether a new release is waiting for this tab; always current in development builds. */
export function useFrontendRelease(): { state: FrontendReleaseState; reloadNow: () => void } {
  const release = frontendRelease();
  const subscribe = useCallback(
    (listener: () => void) => (release ? release.subscribe(listener) : noSubscription()),
    [release],
  );
  const state = useSyncExternalStore(subscribe, () => release?.getState() ?? CURRENT, () => CURRENT);
  const reloadNow = useCallback(() => release?.reloadNow(), [release]);
  return { state, reloadNow };
}

/** Keep automatic reloads away while `reason` is set: work an automatic reload must not interrupt. */
export function useReloadHold(reason: ReloadHoldReason | null | false | undefined) {
  useEffect(() => {
    if (!reason) return;
    return holdReload(reason);
  }, [reason]);
}
