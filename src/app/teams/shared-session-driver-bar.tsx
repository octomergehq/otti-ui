/**
 * The driver bar: what a shared session shows in its composer's place. Each session has one driver, its owner;
 * everyone else follows it, read-only. One line, as the owner's composer reads at a glance: the driver's picture, their
 * name, and the model and effort the session runs on (its latest message's, as the owner's composer chip shows them;
 * the model named as the owner's catalog names it, since the reader has none of the owner's providers).
 *
 * - **A teammate** reads only that: the session's link is the page's address, and Copy link in the session's menu in
 *   their sidebar copies it (team-session-actions.tsx). They may ask its owner for prompt access:
 *   **Request prompt access**, with an optional note, then **Requested** with Withdraw until the
 *   owner answers. With prompt access the page shows their composer instead of this bar (shared-session-composer.tsx).
 *   Who else may prompt it shows as a count whose title names them.
 * - **The owner**, reading their own session through a team link, has **Open your chat** at its end: their chat,
 *   where they send messages.
 * - **A session whose owner's account is disabled** is read-only too: a chip says so, and nobody can be asked for
 *   prompt access.
 * - **A session its owner archived** (or its branch: `archived`, frozen) carries the Archived chip, whose title says
 *   that it's read-only until they unarchive it.
 * - **A published conversation's page** (`/p/<id>`) has its own bar (public-session-page.tsx): never a request.
 *
 * Nothing on it changes the session. It docks where the composer does, in `.chat-composer`, which sticks to the
 * bottom of the pane over the scrolling transcript, so its fill is opaque like `ArchivedComposerNotice`'s.
 */
import { useState } from "react";
import { ArrowRight, Loader2, MessageSquarePlus } from "lucide-react";
import { api, client } from "@/api/client";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { apiErrorMessage } from "@/api/api-error";
import { ArchivedChip } from "@/app/archive/session-archive";
import { ModelChipLabel } from "@/app/chat/model-selector";
import { recordedModelChip } from "@/app/chat/model-selection";
import { runOptionLabels } from "@ricsam/r5d-api/model-options";
import { MODEL_EFFORT_LABELS } from "@ricsam/r5d-api/model-efforts";
import type { ContextSelection } from "../../../shared/model-selection";
import type { ReaderPromptAccess } from "../../../contract";
import { PROMPT_REQUEST_NOTE_MAX, promptAccessUntil } from "../../../shared/prompt-access";
import { AppLink, PersonAvatar } from "./team-ui";
import type { SharedSessionInfo } from "./shared-session-info";
import { promptGranteeName, refreshPromptAccess } from "./prompt-access";

/** The bar's button, as the header's Open your chat (shared-session-header.tsx). */
const BAR_BUTTON = "h-7 shrink-0 gap-1.5 px-2.5 text-xs";

export function SharedSessionDriverBar({
  team,
  sessionId,
  info,
  selection,
  promptAccess = null,
}: {
  team: string;
  sessionId: string;
  info: SharedSessionInfo;
  /** The model and effort the session runs on: its latest message's (the conversation's head's context). */
  selection: ContextSelection | null;
  /** The reader's prompt access (a member on the team's page): their request, and who may prompt the chat. */
  promptAccess?: ReaderPromptAccess | null;
}) {
  const owner = info.session.owner;
  const own = !!info.sourceSessionPath;
  const frozen = info.session.archived
    ? own
      ? "You archived this chat: it's read-only until you unarchive it."
      : `${owner.name} archived this chat: it's read-only until they unarchive it.`
    : null;
  const disabled = promptAccess?.ownerDisabled ? `${owner.name}'s account is disabled: this chat is read-only.` : null;
  // The model as its owner's catalog names it: the transcript's dividers ask the same, once per model and session.
  const modelId = selection?.model;
  const sharedModel = api.getTeamSessionModel.useQuery({
    queryKey: ["getTeamSessionModel", team, sessionId, modelId ?? null],
    queryData: { params: { team, sessionId }, query: { id: modelId ?? "" } },
    enabled: !!modelId,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const shared = sharedModel.data?.status === 200 ? (sharedModel.data.payload.model ?? null) : null;
  const model = selection ? recordedModelChip(null, selection, shared) : null;
  const prompters = promptAccess?.prompters ?? [];
  const prompting = prompters.length ? `${prompters.map((entry) => `${promptGranteeName(entry)} (${promptAccessUntil(entry.expiresAt, owner.name)})`).join(", ")} can prompt it` : null;
  const label = [
    `${own ? "You drive" : `${owner.name} drives`} this chat`,
    model ? [`on ${model.name}`, ...(model.effort ? [`${MODEL_EFFORT_LABELS[model.effort]} effort`] : []), ...runOptionLabels(model)].join(", ") : null,
    prompting,
    frozen,
    disabled,
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <div
      role="note"
      aria-label={label}
      className="flex min-h-10 items-center gap-2.5 rounded-xl border border-border bg-[color-mix(in_oklab,var(--muted)_40%,var(--background))] py-1.5 pr-1.5 pl-3 text-sm"
    >
      <PersonAvatar person={owner} />
      <span className="min-w-0 shrink truncate font-medium">{owner.name}</span>
      {model ? (
        <span className="flex min-w-0 shrink-[2] text-xs text-muted-foreground" title={model.title}>
          <ModelChipLabel maker={model.maker} name={model.name} efforts={model.efforts} effort={model.effort} speed={model.speed} daybreak={model.daybreak} />
        </span>
      ) : null}
      {frozen ? <ArchivedChip title={frozen} /> : null}
      {disabled ? (
        <span
          title={disabled}
          className="inline-flex h-5 shrink-0 items-center rounded-md border border-border bg-muted/60 px-1.5 text-[11px] font-medium leading-none text-muted-foreground"
        >
          Account disabled
        </span>
      ) : null}
      <span className="flex-1" aria-hidden="true" />
      {prompting ? (
        <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground" title={prompting}>
          <MessageSquarePlus aria-hidden className="size-3.5" />
          {prompters.length}
        </span>
      ) : null}
      {/* A member who reads a teammate's live chat may ask for prompt access. */}
      {promptAccess && !own && !info.session.archived && !promptAccess.grant && !disabled ? (
        <PromptAccessRequest team={team} sessionId={sessionId} ownerName={owner.name} request={promptAccess.request} />
      ) : null}
      {info.sourceSessionPath ? (
        <Button asChild variant="outline" size="sm" className={BAR_BUTTON}>
          <AppLink href={info.sourceSessionPath}>
            Open your chat
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </AppLink>
        </Button>
      ) : null}
    </div>
  );
}

/** Request prompt access (with an optional note for the owner), or Requested with Withdraw while it waits. */
function PromptAccessRequest({ team, sessionId, ownerName, request }: { team: string; sessionId: string; ownerName: string; request: ReaderPromptAccess["request"] }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ask = async () => {
    setBusy(true);
    setError(null);
    try {
      await client.requestTeamSessionPromptAccess({ params: { team, sessionId }, body: note.trim() ? { note: note.trim() } : {} });
      await refreshPromptAccess();
      setOpen(false);
      setNote("");
    } catch (cause) {
      setError(apiErrorMessage(cause, "The request couldn't be sent."));
    } finally {
      setBusy(false);
    }
  };
  const withdraw = async () => {
    setBusy(true);
    setError(null);
    try {
      await client.cancelTeamSessionPromptRequest({ params: { team, sessionId } });
      await refreshPromptAccess();
    } catch (cause) {
      setError(apiErrorMessage(cause, "The request couldn't be withdrawn."));
    } finally {
      setBusy(false);
    }
  };
  if (request)
    return (
      <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground" title={`You asked ${ownerName} for prompt access${request.note ? `: “${request.note}”` : ""}`}>
        <span className="max-sm:hidden">Prompt access requested</span>
        <span className="sm:hidden">Requested</span>
        <Button type="button" variant="ghost" size="sm" className={BAR_BUTTON} disabled={busy} onClick={() => void withdraw()}>
          {busy ? <Loader2 className="size-3.5 animate-spin" /> : null}
          Withdraw
        </Button>
        {error ? <span role="alert" className="text-destructive" title={error}>Failed</span> : null}
      </span>
    );
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" size="sm" className={BAR_BUTTON} title={`Ask ${ownerName} to let you prompt this chat as them`}>
          <MessageSquarePlus className="size-3.5" aria-hidden="true" />
          <span className="max-sm:hidden">Request prompt access</span>
          <span className="sm:hidden">Request</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" side="top" className="w-80 space-y-2 p-3 text-sm">
        <p className="font-medium">Ask {ownerName} for prompt access</p>
        <p className="text-xs text-muted-foreground">
          With it you send this chat messages, stop its agent and answer its questions, as {ownerName}, on the model and worker they choose, and pin messages in
          it. They see your request in the chat.
        </p>
        <Textarea
          value={note}
          onChange={(event) => setNote(event.target.value.slice(0, PROMPT_REQUEST_NOTE_MAX))}
          placeholder="A note for them (optional)"
          aria-label={`A note for ${ownerName}`}
          rows={3}
          className="text-sm"
        />
        {error ? <p role="alert" className="text-xs text-destructive">{error}</p> : null}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>Cancel</Button>
          <Button type="button" size="sm" disabled={busy} onClick={() => void ask()}>
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : null}
            Request
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
