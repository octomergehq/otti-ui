/**
 * Add connection → Open LLM Router: what connecting means, then Connect,
 * which starts the flow and opens the router's page to approve. The
 * router sends the browser back to Settings → Models with a preview of the
 * models the person's account there offers; nothing is saved before Finish.
 * It names nothing of how the router works. Inside the desktop app, Connect
 * opens the person's browser, where this sheet goes on by itself (`start`).
 */
import { useEffect, useRef, useState } from "react";
import { ExternalLink, Loader2, Plug } from "lucide-react";
import { Button } from "@/components/ui/button";
import { clearDialogErrors, toast } from "@/components/ui/toast";
import { inDesktop } from "@/app/desktop/bridge";
import { useBackCloses } from "@/app/navigation/use-app-history";
import { DocsLink, ResponsiveSheet, TOUCH_BUTTON } from "../settings-ui";
import { routerActionInBrowser, startRouterConnection } from "./router-api";
import { PRODUCT_NAME } from "@/app/product-name";

export function RouterConnectSheet({ routerUrl, start = false, onClose, onBack }: { routerUrl: string | null; start?: boolean; onClose: () => void; onBack?: () => void }) {
  const [starting, setStarting] = useState(false);
  // On a phone Back is its own: to the choice of a type.
  useBackCloses(!!onBack, () => {
    if (!starting) onBack?.();
  });
  const connect = async () => {
    clearDialogErrors();
    if (inDesktop) {
      if (await routerActionInBrowser("connect")) onClose();
      return;
    }
    setStarting(true);
    try {
      await startRouterConnection();
    } catch (error) {
      setStarting(false);
      toast.error("Could not connect to Open LLM Router", error instanceof Error ? error.message : "Connecting failed");
    }
  };
  // The person chose Connect in the desktop app already.
  const startNow = useRef(start);
  useEffect(() => {
    if (!startNow.current) return;
    startNow.current = false;
    void connect();
  }, []);
  return (
    <ResponsiveSheet
      open
      onOpenChange={(open) => !open && onClose()}
      dismissible={!starting}
      title="Connect Open LLM Router"
      description="Use the models your Open LLM Router account offers."
      footer={
        <>
          <Button type="button" variant="outline" className={TOUCH_BUTTON} disabled={starting} onClick={onBack ?? onClose}>
            {onBack ? "Back" : "Cancel"}
          </Button>
          <Button type="button" className={TOUCH_BUTTON} disabled={starting} onClick={() => void connect()}>
            {starting ? <Loader2 aria-hidden className="animate-spin" /> : inDesktop ? <ExternalLink aria-hidden /> : <Plug aria-hidden />}
            {starting ? "Opening Open LLM Router…" : "Connect"}
          </Button>
        </>
      }
    >
      <div className="min-w-0 space-y-3 text-sm">
        <ul className="list-disc space-y-2 pl-5">
          <li>Open LLM Router is a separate service, with its own account. {PRODUCT_NAME} gets the models your account there offers and sends requests through it, nothing else.</li>
          <li>You approve in Open LLM Router; nothing is saved here until you choose Finish.</li>
        </ul>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
          {routerUrl ? (
            <a href={routerUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-primary underline-offset-4 hover:underline">
              Open Open LLM Router
              <ExternalLink aria-hidden className="size-3" />
              <span className="sr-only"> (in a new tab)</span>
            </a>
          ) : null}
          <DocsLink page="platform/open-llm-router" topic="Open LLM Router" />
        </p>
      </div>
    </ResponsiveSheet>
  );
}
