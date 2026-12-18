import { createFileRoute, useParams } from "@richie-router/react";
import { BrowserTabPage } from "@/app/browser/browser-tab-link";

/** A tab link opened outside a chat. */
function BrowserTabRoute() {
  const { tabId } = useParams() as { tabId: string };
  return <BrowserTabPage key={tabId} tabId={tabId} />;
}

export const Route = createFileRoute("/browser/tabs/$tabId")({ component: BrowserTabRoute });
