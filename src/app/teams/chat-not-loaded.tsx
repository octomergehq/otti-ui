import { Loader2 } from "lucide-react";
import { apiErrorMessage } from "@/api/api-error";
import { isHistoryMissingError, isHistoryUnavailableError } from "@/app/chat/chat-session-registry";
import { useDocumentTitle } from "@/app/document-title";
import { PRODUCT_NAME } from "@/app/product-name";

const TITLE = "This chat could not be loaded";

/** What stands in the place of a chat its reader opened while its reads fail for now (`isFailedForNow`): the server or
 * the network is away, or its archived history can't be read. The page asks again by itself. */
export function ChatNotLoaded({ error }: { error: unknown }) {
  useDocumentTitle(TITLE);
  const reason = isHistoryUnavailableError(error) ? apiErrorMessage(error, "") : `Can't reach ${PRODUCT_NAME}`;
  return (
    <main className="flex h-full flex-1 items-center justify-center p-8">
      <div role="status" className="max-w-md space-y-3 text-center">
        <h1 className="text-xl font-semibold">{TITLE}</h1>
        <p className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
          {/* A damaged history doesn't come back by itself. */}
          {isHistoryMissingError(error) ? (
            `${reason}.`
          ) : (
            <>
              <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
              {reason}. Trying again…
            </>
          )}
        </p>
      </div>
    </main>
  );
}
