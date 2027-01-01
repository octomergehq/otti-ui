/**
 * Prompt access to a chat: its owner lets a team that reads the chat, or one member who does (of such a team, or one the
 * chat is shared with), prompt it as the owner (send messages, with files, stop the agent, answer its questions) on a
 * model and worker the owner chooses, and pin its messages, for 1 hour, 8 hours, 1 day, 7 days or until revoked. The
 * owner gives it in the Share dialog (`PromptAccessSection`), also from a reader's request (the chat's banner,
 * prompt-access-banner.tsx); the reader asks for it and prompts on the shared chat's page
 * (shared-session-driver-bar.tsx, shared-session-composer.tsx).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, MessageSquarePlus, Pencil, Users, X } from "lucide-react";
import { api, client, queryClient } from "@/api/client";
import { Button } from "@/components/ui/button";
import { apiErrorMessage } from "@/api/api-error";
import { ModelChipLabel, ModelSelector } from "@/app/chat/model-selector";
import { withNamedAgents } from "@/app/chat/cli-availability";
import { modelProvidersQueryKey, recordedModelChip, resolveModelSelection, withoutDaybreak, type ModelProviders } from "@/app/chat/model-selection";
import { WorkerSelector } from "@/app/chat/worker-selector";
import { promptWorkers } from "@/app/chat/worker-selection";
import { chatSessionQueryKey, connectedChatSessionClient } from "@/app/chat/chat-session-registry";
import type { ChatSession } from "../../../shared/chat-session";
import type { ReaderPromptAccess, SessionPromptAccess } from "../../../contract";
import { contextSelectionOf, type ContextSelection, type ModelSelection } from "../../../shared/model-selection";
import {
  DEFAULT_PROMPT_ACCESS_DURATION,
  PROMPT_ACCESS_DURATION_LABELS,
  PROMPT_ACCESS_DURATIONS,
  promptAccessUntil,
  type PromptAccessDuration,
} from "../../../shared/prompt-access";
import { InfoPopover, PersonAvatar, type TeamPerson } from "./team-ui";

export type PromptGrantView = SessionPromptAccess["grants"][number];
export type PromptGranteeView = PromptGrantView["grantee"];
export type PromptRequestView = SessionPromptAccess["requests"][number];
/** Whom the owner gives prompt access to: a team by its slug, or a member by their account. */
export type PromptGranteeChoice = { team: string } | { userId: string };

export const sessionPromptAccessQueryKey = (sessionId: string) => ["getSessionPromptAccess", sessionId] as const;

/** The owner's chat's prompt access: its grants and requests, and whom it can be given to. The change feed's `shares`
 * family refreshes it; a grant whose time is up only leaves it with the next read, so while one has an end it is read
 * every minute too. */
export function useSessionPromptAccess(sessionId: string | null, enabled = true) {
  return api.getSessionPromptAccess.useQuery({
    queryKey: [...sessionPromptAccessQueryKey(sessionId ?? "")],
    queryData: { params: { sessionId: sessionId ?? "" } },
    enabled: enabled && !!sessionId,
    retry: false,
    refetchInterval: (current) => (current.state.data?.status === 200 && current.state.data.payload.grants.some((grant) => grant.expiresAt) ? 60_000 : false),
  });
}

export const readerPromptAccessQueryKey = (team: string, sessionId: string) => ["getTeamSessionPromptAccess", team, sessionId] as const;

/** A reader's prompt access to a teammate's chat they read through `team`: their grant, else their request, and who may
 * prompt it. The change feed's `teamSessions` family refreshes it when their own grants or requests change; read every
 * 15 seconds while their grant has an end, else every 30 (who else may prompt it isn't in their feed). */
export function useReaderPromptAccess(team: string, sessionId: string, enabled = true) {
  return api.getTeamSessionPromptAccess.useQuery({
    queryKey: [...readerPromptAccessQueryKey(team, sessionId)],
    queryData: { params: { team, sessionId } },
    enabled,
    retry: false,
    refetchInterval: (current) => (current.state.data?.status === 200 && current.state.data.payload.grant?.expiresAt ? 15_000 : 30_000),
  });
}

/** Everything that shows prompt access, after it changed here. */
export async function refreshPromptAccess() {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ["getSessionPromptAccess"] }),
    queryClient.invalidateQueries({ queryKey: ["getTeamSessionPromptAccess"] }),
  ]);
}

function listOf(items: string[]): string {
  return items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

/** Who may prompt, in words: "Priya Shah", "Everyone in Acme". */
export function promptGranteeName(grantee: PromptGranteeView | ReaderPromptAccess["prompters"][number]): string {
  return grantee.kind === "team" ? `Everyone in ${grantee.team.name}` : grantee.person.name;
}

/** The chat's prompt access as its header's Shared chip says it: who may prompt it until when, and who asks to. */
export function promptAccessSummary(access: SessionPromptAccess | null | undefined): string | null {
  if (!access) return null;
  const active = access.grants.filter((grant) => grant.active);
  const parts = [
    active.length ? `${listOf(active.map((grant) => `${promptGranteeName(grant.grantee)} (${promptAccessUntil(grant.expiresAt)})`))} can prompt it as you` : null,
    access.requests.length ? `${listOf(access.requests.map((request) => request.requester.name))} ask${access.requests.length === 1 ? "s" : ""} for prompt access` : null,
  ].filter((part): part is string => !!part);
  return parts.length ? parts.join(". ") : null;
}

const granteeKey = (choice: PromptGranteeChoice) => ("team" in choice ? `team:${choice.team}` : `member:${choice.userId}`);
const granteeChoice = (key: string): PromptGranteeChoice | null =>
  key.startsWith("team:") ? { team: key.slice("team:".length) } : key.startsWith("member:") ? { userId: key.slice("member:".length) } : null;
const grantKey = (grantee: PromptGranteeView) => (grantee.kind === "team" ? `team:${grantee.team.slug}` : `member:${grantee.person.id}`);

/** The model and worker the chat runs on now, which a new grant starts from: its head's model, and its worker. */
function chatDefaults(sessionId: string): { selection: ContextSelection | null; workerLabel: string | null } {
  const live = connectedChatSessionClient(sessionId)?.getState();
  const cached = (queryClient.getQueryData(chatSessionQueryKey(sessionId)) as { status?: number; payload?: ChatSession } | undefined)?.payload;
  const state = live ?? cached;
  if (!state) return { selection: null, workerLabel: null };
  const head = state.conversation.head;
  const window = (state.conversation as { window?: { headContext?: unknown } }).window;
  const context = (head ? state.conversation.responses?.[head]?.context : undefined) ?? window?.headContext;
  const selection = context ? contextSelectionOf(context) : null;
  return { selection: selection?.connection ? selection : null, workerLabel: state.workerLabel ?? null };
}

/** A grant's model as the owner's providers name it. */
function GrantModel({ providers, selection }: { providers: ModelProviders | null; selection: ModelSelection }) {
  const chip = recordedModelChip(providers, selection);
  if (!chip) return null;
  return (
    <span className="flex min-w-0 text-muted-foreground" title={chip.title}>
      <ModelChipLabel maker={chip.maker} name={chip.name} efforts={chip.efforts} effort={chip.effort} speed={chip.speed} />
    </span>
  );
}

function GranteeMark({ grantee }: { grantee: PromptGranteeView }) {
  return grantee.kind === "team" ? <Users aria-hidden className="size-4 shrink-0 text-muted-foreground" /> : <PersonAvatar person={grantee.person} />;
}

/**
 * The Share dialog's Prompt access: who may prompt the chat, until when and on what,
 * with Change and Revoke; the readers' requests, with Choose and Decline; and the form that gives it. Only for a team
 * that reads the chat, one of its members, or a member the chat is shared with: a chat shared with nobody offers none.
 * The form starts from the chat's own model and worker and one day.
 */
export function PromptAccessSection({
  sessionId,
  projectId,
  branchName,
  open,
  initialGrantee,
  focus = false,
}: {
  sessionId: string;
  projectId: string | null;
  branchName: string | null;
  open: boolean;
  /** A requester (or a team) the form starts with: the chat's request banner's Review. */
  initialGrantee?: PromptGranteeChoice | null;
  /** Scroll the section into view when the dialog opens. */
  focus?: boolean;
}) {
  const sectionRef = useRef<HTMLElement>(null);
  const query = useSessionPromptAccess(sessionId, open);
  const access = query.data?.status === 200 ? query.data.payload : null;
  const providersQuery = api.getModelProviders.useQuery({
    queryKey: [...modelProvidersQueryKey(projectId, branchName)],
    queryData: { query: { projectId: projectId ?? undefined, branchName: branchName ?? undefined } },
    enabled: open,
  });
  const offered = providersQuery.data?.status === 200 ? providersQuery.data.payload : null;
  const workersQuery = api.getUserWorkers.useQuery({ queryKey: ["getUserWorkers"], queryData: {}, enabled: open, refetchInterval: open ? 5_000 : false });
  const workers = workersQuery.data?.status === 200 ? promptWorkers(workersQuery.data.payload, workersQuery) : [];
  const [grantee, setGrantee] = useState("");
  const [wanted, setWanted] = useState<ContextSelection | null>(null);
  const providers = useMemo(() => offered && withNamedAgents(withoutDaybreak(offered), null, [wanted]), [offered, wanted]);
  const [workerLabel, setWorkerLabel] = useState<string | null>(null);
  const [duration, setDuration] = useState<PromptAccessDuration>(DEFAULT_PROMPT_ACCESS_DURATION);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const initialKey = initialGrantee ? granteeKey(initialGrantee) : "";
  // Each time the dialog opens, the form starts from the chat's model and worker, one day, and the grantee asked for.
  useEffect(() => {
    if (!open) return;
    const defaults = chatDefaults(sessionId);
    setWanted(defaults.selection);
    setWorkerLabel(defaults.workerLabel);
    setDuration(DEFAULT_PROMPT_ACCESS_DURATION);
    setGrantee(initialKey);
    setError(null);
  }, [open, sessionId, initialKey]);
  useEffect(() => {
    if (open && focus) requestAnimationFrame(() => sectionRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  }, [open, focus]);
  // Whom it can be given to: each team that reads the chat (`everyone`), then its members, or the members of a team the
  // chat is shared with there (each once, under their first team).
  const options = useMemo(() => {
    const seen = new Set<string>();
    return (access?.teams ?? [])
      .map((team) => ({
        team,
        members: team.members.filter((member) => {
          if (seen.has(member.id)) return false;
          seen.add(member.id);
          return true;
        }),
      }))
      .filter(({ team, members }) => team.everyone || members.length > 0);
  }, [access?.teams]);
  const firstOption = options[0] ? (options[0].team.everyone ? `team:${options[0].team.slug}` : `member:${options[0].members[0]!.id}`) : "";
  const shownGrantee = grantee || firstOption;
  const selection = providers ? resolveModelSelection(providers, wanted ?? providers.initial ?? {}) : null;
  const shownWorker = workerLabel ?? workers.find((worker) => worker.live)?.label ?? workers[0]?.label ?? null;
  const existing = access?.grants.find((grant) => grantKey(grant.grantee) === shownGrantee) ?? null;

  const refresh = async () => {
    await Promise.all([refreshPromptAccess(), queryClient.invalidateQueries({ queryKey: ["listShares"] })]);
  };
  const give = async () => {
    const choice = granteeChoice(shownGrantee);
    if (!choice || !selection || !shownWorker || busy) return;
    setBusy("grant");
    setError(null);
    try {
      await client.grantSessionPromptAccess({ params: { sessionId }, body: { grantee: choice, selection, workerLabel: shownWorker, duration } });
      await refresh();
    } catch (cause) {
      setError(apiErrorMessage(cause, "Prompt access couldn't be given."));
    } finally {
      setBusy(null);
    }
  };
  const revoke = async (grant: PromptGrantView) => {
    setBusy(grant.id);
    setError(null);
    try {
      await client.revokeSessionPromptAccess({ params: { sessionId, grantId: grant.id } });
      await refresh();
    } catch (cause) {
      setError(apiErrorMessage(cause, "Prompt access couldn't be revoked."));
    } finally {
      setBusy(null);
    }
  };
  const decline = async (request: PromptRequestView) => {
    setBusy(request.id);
    setError(null);
    try {
      await client.declineSessionPromptRequest({ params: { sessionId, requestId: request.id } });
      await refresh();
    } catch (cause) {
      setError(apiErrorMessage(cause, "The request couldn't be declined."));
    } finally {
      setBusy(null);
    }
  };
  /** Change: the form takes the grant's grantee, model and worker; giving it again replaces them. */
  const change = (grant: PromptGrantView) => {
    setGrantee(grantKey(grant.grantee));
    setWanted(grant.selection);
    setWorkerLabel(grant.workerLabel);
  };

  return (
    <section ref={sectionRef} aria-label="Prompt access" className="space-y-2 border-t pt-4">
      <div className="flex items-center gap-1.5">
        <h3 className="flex items-center gap-2 text-sm font-medium"><MessageSquarePlus className="h-4 w-4" />Prompt access</h3>
        {/* What it allows, behind an info button: the paragraph crowded the dialog. */}
        <InfoPopover label="What prompt access allows">
          Let a teammate who reads this chat prompt it: send messages and files, edit messages and go back to earlier ones, change its drafts and its
          queue, stop its agent, answer its questions, give it the environment values it asks for and pin messages. They prompt as you: the agent works with your account, secrets, worker and model provider, and runs on your plan. It knows who wrote each message, and so does
          everyone who reads the chat. Their files go into this chat's files, on the worker it runs on.
        </InfoPopover>
      </div>
      {query.isLoading ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading…</p>
      ) : !access ? (
        <p role="alert" className="text-sm text-destructive">{apiErrorMessage(query.error, "The chat's prompt access couldn't be read.")}</p>
      ) : (
        <>
          {access.requests.length ? (
            <ul aria-label="Requests for prompt access" className="divide-y rounded-md border border-sky-500/30 bg-sky-50/60 dark:bg-sky-950/40">
              {access.requests.map((request) => (
                <li key={request.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2 text-sm">
                  <PersonAvatar person={request.requester} />
                  <span className="min-w-0 flex-1">
                    <span className="font-medium">{request.requester.name}</span>
                    <span className="text-muted-foreground"> asks to prompt this chat · {request.team.name}</span>
                    {request.note ? <span className="block text-xs text-muted-foreground [overflow-wrap:anywhere]">“{request.note}”</span> : null}
                  </span>
                  <Button type="button" variant="outline" size="sm" disabled={busy !== null} onClick={() => setGrantee(`member:${request.requester.id}`)}>
                    Choose
                  </Button>
                  <Button type="button" variant="ghost" size="sm" disabled={busy !== null} onClick={() => void decline(request)} aria-label={`Decline ${request.requester.name}'s request`}>
                    {busy === request.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4" />}
                    <span className="max-sm:hidden">Decline</span>
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
          {access.grants.length ? (
            <ul aria-label="Who can prompt this chat" className="divide-y rounded-md border">
              {access.grants.map((grant) => (
                <li key={grant.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2 text-sm">
                  <GranteeMark grantee={grant.grantee} />
                  <span className="min-w-0 flex-1">
                    <span className="font-medium">{promptGranteeName(grant.grantee)}</span>
                    <span className="text-muted-foreground"> · {promptAccessUntil(grant.expiresAt)}</span>
                    <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
                      <GrantModel providers={providers} selection={grant.selection} />
                      <span>on {grant.workerLabel}</span>
                    </span>
                    {grant.active ? null : (
                      <span className="block text-xs text-amber-700 dark:text-amber-400">
                        {grant.grantee.kind === "team" ? `This chat isn't shared with ${grant.grantee.team.name} now` : `${grant.grantee.person.name} doesn't read this chat now`}: no prompts until it is shared again.
                      </span>
                    )}
                  </span>
                  <Button type="button" variant="ghost" size="sm" disabled={busy !== null} onClick={() => change(grant)} aria-label={`Change ${promptGranteeName(grant.grantee)}'s prompt access`}>
                    <Pencil className="h-4 w-4" />
                    <span className="max-sm:hidden">Change</span>
                  </Button>
                  <Button type="button" variant="ghost" size="sm" disabled={busy !== null} onClick={() => void revoke(grant)} aria-label={`Revoke ${promptGranteeName(grant.grantee)}'s prompt access`}>
                    {busy === grant.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4" />}
                    <span className="max-sm:hidden">Revoke</span>
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
          {!options.length ? (
            <p className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">
              Share this chat first: prompt access is for a team that reads it, or one member who does.
            </p>
          ) : (
            <form
              className="grid gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                void give();
              }}
            >
              {/* Who and how long share a row where the dialog is wide enough (a desktop's). */}
              <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,13rem)]">
                <label className="grid gap-1.5 text-xs font-medium">
                  Who can prompt
                  <select value={shownGrantee} onChange={(event) => setGrantee(event.target.value)} className="h-9 min-w-0 rounded-md border bg-background px-2 text-sm">
                    {options.map(({ team, members }) => (
                      <optgroup key={team.slug} label={team.name}>
                        {team.everyone ? <option value={`team:${team.slug}`}>Everyone in {team.name}</option> : null}
                        {members.map((member: TeamPerson) => (
                          <option key={member.id} value={`member:${member.id}`}>
                            {member.name}{member.handle ? ` (@${member.handle})` : ""}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1.5 text-xs font-medium">
                  For
                  <select value={duration} onChange={(event) => setDuration(event.target.value as PromptAccessDuration)} className="h-9 min-w-0 rounded-md border bg-background px-2 text-sm">
                    {PROMPT_ACCESS_DURATIONS.map((option) => (
                      <option key={option} value={option}>{PROMPT_ACCESS_DURATION_LABELS[option]}</option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="grid gap-1.5">
                <span className="text-xs font-medium">Their messages run on</span>
                <div className="flex min-w-0 flex-wrap items-center gap-1 rounded-md border px-1.5 py-1">
                  {selection && providers ? (
                    <ModelSelector
                      providers={providers}
                      selection={selection}
                      onSelect={setWanted}
                      side="bottom"
                      label="Model for prompt access"
                      popoverLabel="Model and effort their messages run on"
                      footerNote="applies to their messages"
                    />
                  ) : (
                    <span className="px-1.5 text-xs text-muted-foreground">{providersQuery.isLoading ? "Loading models…" : "No model is available here: add one in Settings → Models."}</span>
                  )}
                  <WorkerSelector
                    workers={workers}
                    selectedLabel={shownWorker}
                    disabled={false}
                    loading={workersQuery.isPending}
                    onSelect={setWorkerLabel}
                    side="bottom"
                    useLabel="Use for prompt access"
                    className="min-w-0 max-w-full"
                  />
                </div>
              </div>
              {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
              <div className="flex justify-end">
                <Button type="submit" variant="outline" disabled={!selection || !shownWorker || !shownGrantee || busy !== null}>
                  {busy === "grant" ? <Loader2 className="h-4 w-4 animate-spin" /> : <MessageSquarePlus className="h-4 w-4" />}
                  {existing ? "Update prompt access" : "Give prompt access"}
                </Button>
              </div>
            </form>
          )}
          {!options.length && error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
        </>
      )}
    </section>
  );
}

/** A teammate's prompt access as its own line says it: "until 18:00" or "until Alex revokes it". */
export function readerPromptUntil(grant: NonNullable<ReaderPromptAccess["grant"]>, ownerName: string): string {
  return promptAccessUntil(grant.expiresAt, ownerName);
}
