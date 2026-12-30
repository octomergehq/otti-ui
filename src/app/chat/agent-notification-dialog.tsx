/**
 * Agent notification modal: when the user opens a conversation from an agent
 * notification email, a phone's push or the desktop app's notification
 * (`?notification=<id>`), the chat loads the notification from the server and
 * shows its full subject and text in a modal, taking `?notification=` out of
 * the address bar so a reload or Back does not reopen it.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "@richie-router/react";
import { Bell, CornerDownRight, Loader2, Mail, RefreshCw, Smartphone } from "lucide-react";
import { api, isErrorResponse } from "@/api/client";
import { addressWith, replaceAddress } from "@/app/replace-address";
import { formatDateTime } from "@/app/settings/settings-ui";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AGENT_NOTIFICATION_LINK_PARAM, readAgentNotificationLink } from "../../../shared/agent-notifications";
import { formatConversationTimestamp } from "./utils";

export type AgentNotificationLinkRequest = { id: string; navigation: number };

/** Reads `?notification=<id>` from the chat address once per link followed,
 * and removes it from the URL while leaving other query parameters intact. */
export function useAgentNotificationLink(): { request: AgentNotificationLinkRequest | null; dismiss: () => void } {
  const searchStr = useLocation().searchStr;
  const [request, setRequest] = useState<AgentNotificationLinkRequest | null>(null);
  const sequence = useRef(0);
  useEffect(() => {
    const id = readAgentNotificationLink(searchStr);
    if (!id) return;
    setRequest({ id, navigation: ++sequence.current });
    replaceAddress(addressWith({ [AGENT_NOTIFICATION_LINK_PARAM]: null }));
  }, [searchStr]);
  const dismiss = useCallback(() => setRequest(null), []);
  return { request, dismiss };
}

const DELIVERY_LABEL = {
  phone: "Sent to your phone",
  email: "Sent by email",
  email_and_phone: "Sent by email and to your phone",
} as const;

export interface AgentNotificationDialogProps {
  sessionId: string;
  notificationId: string | null;
  onClose: () => void;
  onShowInChat?: (toolCallId: string) => void;
}

/** Shows the full subject and message of an agent's `send_notification` call. */
export function AgentNotificationDialog({ sessionId, notificationId, onClose, onShowInChat }: AgentNotificationDialogProps) {
  const open = notificationId !== null;
  const query = api.getSessionAgentNotification.useQuery({
    queryKey: ["session-agent-notification", sessionId, notificationId ?? ""],
    queryData: { params: { sessionId, notificationId: notificationId ?? "" } },
    enabled: open,
    retry: (count, error) => !(isErrorResponse(error) && error.status < 500) && count < 1,
  });

  const notification = query.data?.status === 200 ? query.data.payload : null;
  const notFound = isErrorResponse(query.error) && (query.error.status === 404 || query.error.status === 400);
  const delivery = notification?.delivery;
  const DeliveryIcon = !notification || delivery === "email" ? Mail : delivery === "phone" ? Smartphone : Bell;
  const timestamp = notification ? formatConversationTimestamp(notification.requestedAt) : null;

  const pendingReveal = useRef<string | null>(null);
  // Wait until Radix Dialog finishes its close animation and releases body
  // scroll lock (`data-scroll-locked`) before scrolling the transcript.
  useEffect(() => {
    if (open) {
      pendingReveal.current = null;
      return;
    }
    if (!pendingReveal.current) return;
    const toolCallId = pendingReveal.current;
    const deadline = performance.now() + 400;
    let frame = 0;
    const runWhenUnlocked = () => {
      if (document.body.hasAttribute("data-scroll-locked") && performance.now() < deadline) {
        frame = window.requestAnimationFrame(runWhenUnlocked);
        return;
      }
      frame = window.requestAnimationFrame(() => {
        pendingReveal.current = null;
        onShowInChat?.(toolCallId);
      });
    };
    frame = window.requestAnimationFrame(runWhenUnlocked);
    return () => window.cancelAnimationFrame(frame);
  }, [open, onShowInChat]);

  const handleShowInChat = () => {
    const toolCallId = notification?.toolCallId;
    if (toolCallId) pendingReveal.current = toolCallId;
    onClose();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent className="flex max-h-[85dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl">
        <DialogHeader className="shrink-0 gap-1.5 border-b px-5 py-4 pr-12 text-left">
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <DeliveryIcon
              aria-hidden="true"
              className={notification ? "size-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" : "size-3.5 shrink-0"}
            />
            <span>Agent notification</span>
          </div>
          <DialogTitle className="text-base leading-snug font-semibold [overflow-wrap:anywhere] sm:text-lg">
            {notification ? notification.subject : notFound ? "Notification not found" : query.isError ? "Could not load notification" : "Loading notification…"}
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
            {notification ? (
              <>
                {delivery ? DELIVERY_LABEL[delivery] : null}
                {delivery && timestamp ? " · " : null}
                {timestamp ? (
                  <time dateTime={notification.requestedAt} title={formatDateTime(notification.requestedAt)}>
                    {timestamp}
                  </time>
                ) : null}
              </>
            ) : notFound ? (
              "This notification is not in this chat."
            ) : query.isError ? (
              "The server could not load this notification just now."
            ) : (
              "Fetching the full notification message."
            )}
          </DialogDescription>
        </DialogHeader>

        <div
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4"
          tabIndex={0}
          role="region"
          aria-label="Notification message"
        >
          {notification ? (
            <p className="whitespace-pre-wrap break-words text-sm leading-6 text-foreground">{notification.message}</p>
          ) : query.isLoading || query.isFetching ? (
            <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
              <Loader2 aria-hidden="true" className="size-4 animate-spin" />
              <span>Loading notification…</span>
            </div>
          ) : notFound ? (
            <p className="text-sm leading-6 text-muted-foreground">
              The notification link may be out of date or belong to another chat.
            </p>
          ) : (
            <div className="space-y-3">
              <p className="text-sm leading-6 text-muted-foreground">Please try again in a moment.</p>
              <Button type="button" variant="outline" size="sm" className="cursor-pointer" onClick={() => void query.refetch()}>
                <RefreshCw aria-hidden="true" className="size-3.5" />
                Try again
              </Button>
            </div>
          )}
        </div>

        <DialogFooter className="shrink-0 border-t px-5 py-3 sm:items-center sm:justify-between">
          {notification?.toolCallId && onShowInChat ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="min-h-10 cursor-pointer justify-center text-muted-foreground hover:text-foreground sm:min-h-9"
              onClick={handleShowInChat}
            >
              <CornerDownRight aria-hidden="true" className="size-3.5" />
              Show in chat
            </Button>
          ) : (
            <span className="hidden sm:block" aria-hidden="true" />
          )}
          <Button type="button" variant="outline" size="sm" className="min-h-10 cursor-pointer sm:min-h-9" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
