import { createFileRoute, useParams } from "@richie-router/react";
import { BrowserTakeoverPage } from "@/app/browser/browser-takeover";

/** A tab link opened in remote takeover mode. */
function BrowserTakeoverRoute() {
  const { tabId } = useParams() as { tabId: string };
  return <BrowserTakeoverPage key={tabId} tabId={tabId} />;
}

export const Route = createFileRoute("/browser/tabs/$tabId_/takeover")({ component: BrowserTakeoverRoute });
