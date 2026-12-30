/**
 * Compact context…: the session menu's item that compacts a session's context on purpose, as a full context
 * window does, with the user's optional instructions for the summary. It asks what `r5dctl session compact` asks,
 * through the web app's route (`POST /api/sessions/:id/compact`), so the server decides as it does for r5dctl: a working session compacts at its next
 * settled tool boundary and works on, an idle one right away and stays idle, a stopped one right away and stays
 * stopped (after a model failure or with tool calls to run again, when it continues), each also without its worker,
 * and a compaction in progress is not started twice. The chat then shows who asked, with the instructions, and the
 * usual Compacting context status.
 *
 * The item is in the menu of the user's own sessions only (`ChatActionsMenu`: a teammate's session has its own menu
 * and a read-only view), in each of them: a row's, the header's at every width (beside a large desktop's sidebar, whose
 * Usage tab has it too as Compact now…) and Latest's preview's. It is left out for an archived branch's chat, which
 * takes no input until its branch is unarchived, and for one that goes on with an agent of Your agents, which compacts
 * its own context; and disabled while the session compacts.
 */
import { useCallback, useId, useRef, useState, useSyncExternalStore } from "react";
import { FoldVertical, Loader2 } from "lucide-react";
import { api } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { useArchivedBranch } from "@/app/archive/use-archive";
import { chatSessionQueryOptions, connectedChatSessionClient } from "@/app/chat/chat-session-registry";
import { formatCount } from "@/app/chat/transcript-words";
import { MenuItem } from "@/app/sidebar/menu";
import type { ChatSession } from "../../../shared/chat-session";
import type { SessionTarget } from "../../../shared/session-target";
import { COMPACTION_INSTRUCTIONS_MAX_CHARS, type SessionCompactionReceipt } from "@ricsam/r5d-api/context-compaction";

const LABEL = "Compact context…";

/**
 * Something about the chat. The chat this tab shows knows it at once, from its transport; any other session is read when
 * the menu opens (the menu mounts its items only while it is open, so rows don't read every session).
 */
function useChatFact<Fact extends string | boolean | undefined>(sessionId: string, fact: (chat: ChatSession) => Fact): Fact | undefined {
  const live = connectedChatSessionClient(sessionId);
  const subscribe = useCallback((listener: () => void) => (live ? live.subscribe(listener) : () => {}), [live]);
  const liveFact = useSyncExternalStore(subscribe, () => (live ? fact(live.getState()) : undefined));
  const query = api.getChatSession.useQuery({
    // Only without the chat's transport; a chat this tab deleted, whose transport went with it, isn't asked for again.
    ...chatSessionQueryOptions(sessionId, { enabled: !live }),
    // What it does now, not when its window was last read (Mute chat reads the same query).
    staleTime: 0,
  });
  return live ? liveFact : query.data?.status === 200 ? fact(query.data.payload) : undefined;
}

/**
 * Whether the session is compacting its context now (the chat's `compacting` status). A request that races a compaction
 * anyway is answered `already_compacting` and records nothing. The large desktop's Usage tab reads it too, for its
 * Compact now….
 */
export const useCompactingNow = (sessionId: string): boolean => useChatFact(sessionId, (chat) => chat.status?.status) === "compacting";

/** Whether the chat goes on with an agent of Your agents, which makes room in its context by itself. */
export const useAgentKeepsContext = (sessionId: string): boolean => useChatFact(sessionId, (chat) => chat.agentKeepsContext) === true;

/** The menu's item; `onSelect` opens `CompactContextDialog`. */
export function CompactContextMenuItem({ chat, onSelect }: { chat: { id: string; target: SessionTarget }; onSelect: () => void }) {
  const project = chat.target.type === "project" ? chat.target : null;
  const archived = useArchivedBranch(project?.projectId, project?.branchName);
  const compacting = useCompactingNow(chat.id);
  const itsOwn = useAgentKeepsContext(chat.id);
  if (archived || itsOwn) return null;
  return (
    <MenuItem icon={<FoldVertical />} reason={compacting ? "The chat is compacting its context now." : null} onSelect={onSelect}>
      {LABEL}
    </MenuItem>
  );
}

/** What the request did, said once the dialog has closed: the session may not be on screen (a row's menu), and a
 * request for a later boundary shows nothing in the chat until then. */
function announce(receipt: SessionCompactionReceipt["compaction"], displayName: string) {
  const name = `“${displayName}”`;
  switch (receipt.status) {
    case "already_compacting":
      toast.info("Already compacting", `${name} is compacting its context already, so this request wasn't recorded${receipt.instructions ? " and its instructions weren't used" : ""}.`);
      return;
    case "requested":
      toast(
        "Compaction requested",
        receipt.when === "on_continue"
          ? { description: `${name} is stopped: it compacts its context when you continue it, with a message or Resume.` }
          : { description: `${name} compacts its context after its current tool round, then works on from the summary.` },
      );
      return;
    default:
      toast(
        "Compacting context",
        receipt.stopped
          ? { description: `${name} is compacting its context now and stays stopped: Resume continues from the summary.` }
          : { description: `${name} is compacting its context now. Its next turn starts from the summary.` },
      );
  }
}

/**
 * The dialog: optional additional instructions for the summary (what it must keep or may drop), Compact and Cancel.
 * The server appends them to its usual summary request, labeled as the user's words; they never replace it. A refusal
 * (nothing to compact since the context started or was last compacted, a session paused for recovery, one that can't
 * run) keeps the dialog open with the server's reason. Asking again with the same instructions is the same request
 * (`inputId`): after an answer that was lost, the server answers what it did, instead of recording a second request.
 */
export function CompactContextDialog({ sessionId, displayName, onClose }: { sessionId: string; displayName: string; onClose: () => void }) {
  const mutation = api.compactChatSession.useMutation();
  const [instructions, setInstructions] = useState("");
  const [error, setError] = useState<string | null>(null);
  const request = useRef<{ instructions: string; inputId: string } | null>(null);
  const fieldId = useId();
  const pending = mutation.isPending;
  const compact = async () => {
    if (pending) return;
    const text = instructions.trim();
    if (request.current?.instructions !== text) request.current = { instructions: text, inputId: crypto.randomUUID() };
    setError(null);
    try {
      const response = await mutation.mutateAsync({ params: { sessionId }, body: { inputId: request.current.inputId, ...(text ? { instructions: text } : {}) } });
      // The chat open here shows the compaction as soon as it starts, instead of at its next idle poll.
      connectedChatSessionClient(sessionId)?.refresh();
      onClose();
      announce(response.payload.compaction, displayName);
    } catch (cause) {
      setError(apiErrorMessage(cause, "The context could not be compacted."));
    }
  };
  const nearLimit = instructions.length >= COMPACTION_INSTRUCTIONS_MAX_CHARS * 0.9;
  return (
    <Dialog open onOpenChange={(next) => !next && !pending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Compact context</DialogTitle>
          <DialogDescription>
            The chat's model writes a summary of the conversation, and “{displayName}” continues in a fresh context that starts from it. A working
            chat compacts after its current tool round, an idle or stopped one right away: a stopped one stays stopped until you resume it.
          </DialogDescription>
        </DialogHeader>
        <form
          className="min-w-0 space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            void compact();
          }}
        >
          <div className="space-y-2">
            <Label htmlFor={fieldId}>
              Additional instructions for the summary <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>
            <Textarea
              id={fieldId}
              autoFocus
              value={instructions}
              maxLength={COMPACTION_INSTRUCTIONS_MAX_CHARS}
              disabled={pending}
              placeholder="What the summary must keep or may drop, such as: The naming is done. Keep the decisions and the launch work."
              onChange={(event) => setInstructions(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  void compact();
                }
              }}
              className="max-h-64 min-h-24 resize-none"
            />
            <p className="flex justify-between gap-3 text-xs text-muted-foreground">
              <span>Added to the usual summary request as your words, not instead of it: the summary still covers the task, decisions, progress and next steps.</span>
              {nearLimit ? (
                <span className="shrink-0 tabular-nums">
                  {formatCount(instructions.length)} / {formatCount(COMPACTION_INSTRUCTIONS_MAX_CHARS)}
                </span>
              ) : null}
            </p>
          </div>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2 className="size-4 animate-spin" /> : <FoldVertical className="size-4" />}
              Compact
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
