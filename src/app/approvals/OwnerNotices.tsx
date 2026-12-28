/**
 * The lines on every page for what only the account's owner settles: the requests that wait for them (the oldest one, and
 * how many more, until they decide it on its page), and lost passkeys that are about to be removed, which they can keep
 * (in the desktop app's window by opening their browser, as every change of a passkey). On a chat, whose page
 * scrolls, they stick under the header (below a maintenance notice) and publish their height for what else sticks there
 * (index.css), as whoever follows a chat reads its end.
 */
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useLocation } from "@richie-router/react";
import { ArrowRight, Loader2, ShieldAlert, ShieldQuestion, type LucideIcon } from "lucide-react";
import { keepPasskeys, PASSKEY_TOASTS } from "@/app/confirmation/confirmation";
import { resetMoment } from "@/app/confirmation/LostPasskey";
import { passkeyErrorText } from "@/app/confirmation/passkey-answer";
import { desktop } from "@/app/desktop/bridge";
import { openInBrowser } from "@/app/desktop/browser-only";
import { AppLink } from "@/app/teams/team-ui";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { approvalPath, type ApprovalSummary } from "../../../shared/approvals";
import { PASSKEYS_PATH, type PasskeyReset } from "../../../shared/confirmation";
import { useWaiting } from "./approvals";

const HEIGHT = "--sticky-approval-height";

export function OwnerNotices({ enabled, sticky = false }: { enabled: boolean; sticky?: boolean }) {
  const lines = useRef<HTMLDivElement>(null);
  const { approvals, passkeyReset } = useWaiting(enabled);
  useLayoutEffect(() => {
    const element = lines.current;
    if (!sticky || !element) return;
    const root = document.documentElement;
    const publish = () => root.style.setProperty(HEIGHT, `${element.getBoundingClientRect().height}px`);
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(element);
    return () => {
      observer.disconnect();
      root.style.removeProperty(HEIGHT);
    };
  }, [sticky]);
  return (
    <div ref={lines} data-page-cover={sticky ? "top" : undefined} className={cn("bg-background", sticky && "sticky top-[calc(3rem+var(--sticky-maintenance-height))] z-30")}>
      <WaitingApproval approvals={approvals} />
      {passkeyReset ? <PasskeysGoing reset={passkeyReset} /> : null}
    </div>
  );
}

const ACTION = "inline-flex shrink-0 items-center gap-1 font-medium underline-offset-4 hover:underline";

function Line({ icon: Icon, text, action }: { icon: LucideIcon; text: string; action: ReactNode }) {
  return (
    <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs text-amber-900 dark:text-amber-200">
      <Icon aria-hidden className="h-4 w-4 shrink-0" />
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{text}</span>
      {action}
    </div>
  );
}

function WaitingApproval({ approvals }: { approvals: readonly ApprovalSummary[] }) {
  const { pathname } = useLocation();
  const [first, ...more] = approvals.filter((approval) => pathname !== approvalPath(approval.id));
  if (!first) return null;
  return (
    <Line
      icon={ShieldQuestion}
      text={`${first.asker} asks to ${first.what}.${more.length ? ` ${more.length} more ${more.length === 1 ? "request waits" : "requests wait"}.` : ""}`}
      action={
        <AppLink href={approvalPath(first.id)} className={ACTION}>
          Review
          <ArrowRight aria-hidden className="h-3.5 w-3.5" />
        </AppLink>
      }
    />
  );
}

/** Lost passkeys that go at a moment (confirmation/LostPasskey.tsx), so that their owner can keep them until then. */
function PasskeysGoing({ reset }: { reset: PasskeyReset }) {
  const [busy, setBusy] = useState(false);
  const keep = async () => {
    if (desktop) return void openInBrowser(PASSKEYS_PATH);
    setBusy(true);
    try {
      if (!(await keepPasskeys())) toast.error("Your passkeys are gone already", "A code by email confirms it's you now. Add a new passkey in Settings.", PASSKEY_TOASTS);
    } catch (error) {
      toast.error("Couldn't keep your passkeys", passkeyErrorText(error, "Try again."), PASSKEY_TOASTS);
    }
    setBusy(false);
  };
  return (
    <Line
      icon={ShieldAlert}
      text={`Your passkeys will be removed on ${resetMoment(reset)}.`}
      action={
        <button type="button" disabled={busy} onClick={() => void keep()} className={ACTION}>
          {busy ? <Loader2 aria-hidden className="h-3.5 w-3.5 animate-spin" /> : null}
          Keep them
        </button>
      }
    />
  );
}
