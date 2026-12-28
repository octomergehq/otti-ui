import { useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { api, queryClient } from "@/api/client";
import { cn } from "@/lib/utils";
import { History, Wrench, X } from "lucide-react";
import type { MaintenanceView } from "../../contract";
import { restoreBannerText, type RestoreNoticeView } from "../../shared/restore-notice";

export const MAINTENANCE_STATUS_QUERY_KEY = ["getMaintenanceStatus"] as const;

/** The height of the notice stuck under the app's header, which the chat's other sticky parts keep clear of (index.css). */
const STICKY_NOTICE_HEIGHT = "--sticky-maintenance-height";

const at = (value: string) => new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

/** "Maintenance since …, expected until …; your work resumes automatically". */
export function maintenanceBannerText(maintenance: MaintenanceView): string {
  const subject =
    maintenance.affects === "workers"
      ? `Maintenance on ${maintenance.workers.length === 1 ? "worker" : "workers"} ${maintenance.workers.join(", ")}`
      : "Maintenance";
  const until = maintenance.until ? `, expected until ${at(maintenance.until)}` : "";
  const held =
    maintenance.affects === "agents"
      ? "Agents pause after their current step; terminals and chats stay available"
      : "Agents pause after their current step and new shells wait; chats stay available";
  return `${subject} since ${at(maintenance.since)}${until}: ${maintenance.reason}. ${held}. Your work resumes automatically.`;
}

/** The app-wide banners: a maintenance pause that affects this account, and a restore that discarded work of it. */
export function MaintenanceBanner({
  enabled,
  page,
  sticky = false,
  mobileHeaderOffsetReserved = false,
}: {
  enabled: boolean;
  /** The page on screen (its path): each page shows the maintenance notice anew, so a dismissal lasts while it is on screen. */
  page: string;
  /** Whether the maintenance notice sticks under the app's header: on a chat, whose page scrolls. */
  sticky?: boolean;
  mobileHeaderOffsetReserved?: boolean;
}) {
  const status = api.getMaintenanceStatus.useQuery({
    queryKey: [...MAINTENANCE_STATUS_QUERY_KEY],
    queryData: {},
    enabled,
    retry: false,
    // The change feed invalidates this when a pause starts, changes or ends;
    // the slow poll is a safety net.
    refetchInterval: enabled ? 60_000 : false,
    refetchOnWindowFocus: true,
  });
  const payload = status.data?.status === 200 ? status.data.payload : null;
  const maintenance = payload?.maintenance ?? null;
  return (
    <>
      {/* Keyed by the page: opening another page (another chat included) mounts the notice anew, undismissed. */}
      <MaintenanceNotice key={page} maintenance={maintenance} sticky={sticky} mobileHeaderOffsetReserved={mobileHeaderOffsetReserved} />
      <RestoreNotice restore={payload?.restore ?? null} mobileHeaderOffsetReserved={mobileHeaderOffsetReserved || !!maintenance} />
    </>
  );
}

/**
 * A maintenance pause that affects this account. On a chat,
 * whose page scrolls, it sticks under the app's header, so it stays in view
 * however far the reader scrolls, and publishes its height
 * (`--sticky-maintenance-height`) for what else sticks there. The reader can
 * dismiss it to read without it while the page is on screen: mounted anew for
 * the next page they open (MaintenanceBanner keys it by the page) and after a
 * reload, it shows again, and so does another pause. Nothing records the
 * dismissal.
 */
export function MaintenanceNotice({
  maintenance,
  sticky = false,
  mobileHeaderOffsetReserved = false,
}: {
  maintenance: MaintenanceView | null;
  sticky?: boolean;
  mobileHeaderOffsetReserved?: boolean;
}) {
  const noticeRef = useRef<HTMLDivElement>(null);
  // The pause the reader dismissed.
  const [dismissed, setDismissed] = useState<string | null>(null);
  const shown = !!maintenance && dismissed !== maintenance.pauseId;
  const sticks = shown && sticky;
  // A layout effect, so a dismissal (flushSync below) takes the height away
  // before the page is measured again.
  useLayoutEffect(() => {
    const notice = noticeRef.current;
    if (!sticks || !notice) return;
    const root = document.documentElement;
    const publish = () => root.style.setProperty(STICKY_NOTICE_HEIGHT, `${notice.getBoundingClientRect().height}px`);
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(notice);
    return () => {
      observer.disconnect();
      root.style.removeProperty(STICKY_NOTICE_HEIGHT);
    };
  }, [sticks]);
  if (!maintenance || !shown) return null;

  const dismiss = () => {
    // What follows the notice moves up into its place. Where it stuck over a
    // scrolled chat, the page scrolls back by as much, so the transcript stays
    // where the reader has it and what the notice covered shows. Browsers that
    // anchor scrolling, and the end of the page, have already kept it in place.
    let next = noticeRef.current?.nextElementSibling ?? null;
    while (next && !next.getClientRects().length) next = next.nextElementSibling;
    const before = next?.getBoundingClientRect().top;
    flushSync(() => setDismissed(maintenance.pauseId));
    if (!sticky || !next?.isConnected || before === undefined) return;
    const moved = next.getBoundingClientRect().top - before;
    if (moved < -0.5) window.scrollBy({ top: moved, behavior: "instant" });
  };

  return (
    <div
      ref={noticeRef}
      // Stuck on a chat, it covers the page's top under the header: the `@`
      // list, the composer's menus and the transcript's jumps keep clear of it
      // (data-page-cover, page-covers.ts). Opaque, as the transcript passes
      // under it.
      data-page-cover={sticky ? "top" : undefined}
      className={cn("bg-background", sticky && "sticky top-12 z-30", !mobileHeaderOffsetReserved && "mt-12 md:mt-0")}
    >
      <div
        role="status"
        data-maintenance-pause={maintenance.pauseId}
        className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-sky-500/30 bg-sky-500/10 px-4 py-2 text-xs text-sky-900 dark:text-sky-200"
      >
        <Wrench className="h-4 w-4 shrink-0" />
        <span className="min-w-0 flex-1">{maintenanceBannerText(maintenance)}</span>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss the maintenance notice"
          title="Dismiss"
          className="-my-1 inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded hover:bg-sky-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500/50"
        >
          <X aria-hidden className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

/**
 * A restore that discarded work of this account: when its data is from,
 * and how many of the account's conversations it stopped. It shows for a
 * week unless the user dismisses it.
 */
export function RestoreNotice({ restore, mobileHeaderOffsetReserved = false }: { restore: RestoreNoticeView | null; mobileHeaderOffsetReserved?: boolean }) {
  const dismiss = api.dismissRestoreNotice.useMutation();
  const [dismissed, setDismissed] = useState<string | null>(null);
  if (!restore || dismissed === restore.restoreId) return null;
  const close = () => {
    setDismissed(restore.restoreId);
    dismiss
      .mutateAsync({ params: { restoreId: restore.restoreId }, body: {} })
      .then(() => queryClient.invalidateQueries({ queryKey: [...MAINTENANCE_STATUS_QUERY_KEY] }))
      // Not dismissed: the banner shows again.
      .catch((error: unknown) => {
        console.error(error);
        setDismissed(null);
      });
  };
  return (
    <div
      role="status"
      data-restore-notice={restore.restoreId}
      className={cn(
        "flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs text-amber-900 dark:text-amber-200",
        !mobileHeaderOffsetReserved && "mt-12 md:mt-0",
      )}
    >
      <History className="h-4 w-4 shrink-0" />
      <span className="min-w-0 flex-1">{restoreBannerText(restore, at)}</span>
      <button
        type="button"
        onClick={close}
        aria-label="Dismiss the restore notice"
        title="Dismiss"
        className="shrink-0 rounded p-0.5 hover:bg-amber-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/50"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
