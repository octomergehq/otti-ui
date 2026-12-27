/**
 * All chats, `/sessions`: the session table (SessionTable.tsx) across every live project and the chats without one,
 * with a Project column and filter. Its state is remembered on the device (`r5d:session-table:all`). The
 * account's menu in the sidebar and every project's Sessions page link here. The page's heading stands in the table's toolbar
 * (first in its row on a desktop, above the search on a phone) and the page has no description: the table says what
 * it holds.
 */
import { useDocumentTitle } from "@/app/document-title";
import { ListTree } from "lucide-react";
import { SessionTable } from "./SessionTable";

export function AllSessionsPage() {
  useDocumentTitle("All chats");
  return (
    <main className="h-full min-h-0 overflow-y-auto" aria-labelledby="all-sessions-heading">
      <div className="w-full px-4 pt-4 pb-12">
        <SessionTable
          page="all"
          name="All chats"
          heading={
            <h1 id="all-sessions-heading" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
              <ListTree className="size-4 text-muted-foreground" aria-hidden="true" />
              All chats
            </h1>
          }
        />
      </div>
    </main>
  );
}
