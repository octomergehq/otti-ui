/**
 * What the desktop app's window shows while the person decides in their browser: the page asks there, and brings the
 * answer back to the app by itself. An app or a server from before that page shows a code in both places, to compare.
 */
import { ExternalLink, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { desktop, type SignInState } from "./bridge";

export function WaitingForBrowser({ waiting, host, className }: { waiting: Extract<SignInState, { state: "waiting" }>; host: string; className?: string }) {
  return (
    <div role="status" className={cn("space-y-3", className)}>
      {waiting.userCode ? (
        <>
          <p className="text-sm">Your browser opened {host}'s approval page. Approve the sign-in there if it shows this code:</p>
          <p className="select-all rounded-lg border border-border bg-muted/40 py-3 text-center font-mono text-2xl font-semibold tracking-[0.2em]">{waiting.userCode}</p>
        </>
      ) : null}
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 aria-hidden className="size-4 animate-spin" />
        {waiting.userCode ? "Waiting for the approval…" : "Authorize the app in your browser."}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => void desktop?.openExternal(waiting.verificationUriComplete)}>
          <ExternalLink aria-hidden /> Open the page again
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => void desktop?.cancelSignIn()}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
