import { createFileRoute } from "@richie-router/react";
import { SearchPage } from "@/app/search/SearchPage";

// Search: the sessions whose conversations hold a text, as a result page.
export const Route = createFileRoute("/search")({ component: SearchPage });
