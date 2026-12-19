import { Fragment, useState } from "react";
import { Loader2, MessageSquarePlus } from "lucide-react";
import { client } from "@/api/client";
import { Button } from "@/components/ui/button";
import { apiErrorMessage } from "@/api/api-error";
import type { SessionTarget } from "../../../shared/session-target";
import { promptAccessUntil } from "../../../shared/prompt-access";
import { ShareDialog } from "./share-dialog";
import { PersonAvatar } from "./team-ui";
import { promptGranteeName, refreshPromptAccess, useSessionPromptAccess, type PromptGranteeChoice } from "./prompt-access";

/**
 * Above the owner's composer, since requests for prompt access reach the owner in the app: each reader's request for
 * prompt access to the chat, with Review… (the Share dialog's Prompt access, with the requester chosen) and Decline;
 * and, while someone may prompt it, who and until when, with Manage.
 * The change feed's `shares` family brings a new request at once. Both are opaque banners, as the composer's others
 * are: the transcript scrolls under them. Like them they have the page's background and a grey border, so they follow
 * the theme.
 */
export function PromptAccessBanner({ sessionId, target }: { sessionId: string; target: SessionTarget }) {
  const query = useSessionPromptAccess(sessionId);
  const access = query.data?.status === 200 ? query.data.payload : null;
  const [dialog, setDialog] = useState<{ grantee: PromptGranteeChoice | null } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!access) return null;
  const active = access.grants.filter((grant) => grant.active);
  if (!access.requests.length && !active.length && !dialog) return null;
  const shareTarget = target.type === "project"
    ? { kind: "session" as const, sessionId, projectId: target.projectId, branchName: target.branchName }
    : { kind: "session" as const, sessionId, projectId: null, branchName: null };
  const decline = async (requestId: string) => {
    setBusy(requestId);
    setError(null);
    try {
      await client.declineSessionPromptRequest({ params: { sessionId, requestId } });
      await refreshPromptAccess();
    } catch (cause) {
      setError(apiErrorMessage(cause, "The request couldn't be declined."));
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="mb-2 space-y-2">
      {access.requests.map((request) => (
        <div
          key={request.id}
          role="status"
          aria-label={`${request.requester.name} asks for prompt access`}
          className="flex min-w-0 flex-wrap items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground"
        >
          <PersonAvatar person={request.requester} />
          <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
            <span className="font-medium">{request.requester.name}</span> asks to prompt this chat{request.note ? <>: “{request.note}”</> : "."}
          </span>
          <Button type="button" size="sm" variant="outline" className="h-7 shrink-0 px-2.5 text-xs" onClick={() => setDialog({ grantee: { userId: request.requester.id } })}>
            Review…
          </Button>
          <Button type="button" size="sm" variant="ghost" className="h-7 shrink-0 px-2.5 text-xs" disabled={busy !== null} onClick={() => void decline(request.id)}>
            {busy === request.id ? <Loader2 className="size-3.5 animate-spin" /> : null}
            Decline
          </Button>
        </div>
      ))}
      {active.length ? (
        <div role="status" aria-label="Who can prompt this chat" className="flex min-w-0 items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-xs text-muted-foreground">
          <MessageSquarePlus aria-hidden className="h-4 w-4 shrink-0" />
          <p className="min-w-0 flex-1 [overflow-wrap:anywhere]">
            {active.length === 1 ? (
              <>
                <span className="font-medium text-foreground">{promptGranteeName(active[0]!.grantee)}</span> can prompt this chat as you,{" "}
                {promptAccessUntil(active[0]!.expiresAt)}
              </>
            ) : (
              <>
                {active.map((grant, index) => (
                  <Fragment key={grant.id}>
                    {index ? ", " : null}
                    <span className="font-medium text-foreground">{promptGranteeName(grant.grantee)}</span> ({promptAccessUntil(grant.expiresAt)})
                  </Fragment>
                ))}{" "}
                can prompt this chat as you
              </>
            )}
          </p>
          <Button type="button" size="sm" variant="outline" className="h-6 shrink-0 cursor-pointer px-2 text-xs" onClick={() => setDialog({ grantee: null })}>
            Manage
          </Button>
        </div>
      ) : null}
      {error ? <p role="alert" className="rounded-lg border border-destructive/30 bg-background px-3 py-2 text-xs text-destructive">{error}</p> : null}
      {dialog ? (
        <ShareDialog target={shareTarget} open onOpenChange={(open) => { if (!open) setDialog(null); }} promptGrantee={dialog.grantee} focus="prompt-access" />
      ) : null}
    </div>
  );
}
