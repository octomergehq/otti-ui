import { createFileRoute, useParams } from "@richie-router/react";
import { PublicWrappedPage } from "@/app/wrapped/public-wrapped-page";

/** A shared Wrapped: anyone with the link sees it, signed in or not. */
function SharedWrappedRoute() {
  const { shareId } = useParams() as { shareId: string };
  return <PublicWrappedPage key={shareId} shareId={shareId} />;
}

export const Route = createFileRoute("/wrapped/$shareId")({ component: SharedWrappedRoute });
