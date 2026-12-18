import { createFileRoute } from "@richie-router/react";
import { WrappedPage } from "@/app/wrapped/wrapped-page";

// The owner's Wrapped of a year (`?year=`), as a story they can share.
export const Route = createFileRoute("/wrapped/")({ component: WrappedPage });
