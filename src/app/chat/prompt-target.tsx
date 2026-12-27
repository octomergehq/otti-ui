/**
 * The model and the worker of every prompt.
 *
 * Whatever sends a prompt to the agent lets the user choose both: the
 * composer, an earlier or queued message's editor, the answer to the agent's
 * questions, environment values, a dismissal of either request, an MCP App's
 * message and Resume. Each prompt outside the composer starts from what the
 * composer shows and follows it until the user picks another model or worker
 * there; that choice belongs to the prompt and never changes the composer.
 * The answer to the agent's questions has them in its box, which is the
 * chat's composer with every chip (questions-panel.tsx).
 *
 * A prompt that names another worker moves the chat: first when the
 * chat isn't running (idle or stopped), when the agent reads it while it
 * runs. A chat that waits for its disconnected worker moves only once it has
 * stopped. `workerMoveNote` says which, next to the selectors. While its
 * worker is being repaired the chat can't move at all (`chatMoveLock`): it
 * waits there, and every worker chip says so.
 *
 * The models are the composer's: only those the chat's conversation may run
 * on (cli-availability.ts), with the note that says why others aren't there.
 */
import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { api } from "@/api/client";
import { cn } from "@/lib/utils";
import type { AgentStatus } from "../../../shared/chat-session";
import type { ModelSelection } from "../../../shared/model-selection";
import { isAgentStartupStatus } from "./agent-start-status";
import { ModelSelector } from "./model-selector";
import { messageModelFields, resolveModelSelection, type ModelProviders } from "./model-selection";
import { NoModelSelector } from "./no-model-selector";
import type { ShellBranch } from "./worker-row";
import { WorkerSelector } from "./worker-selector";
import { promptWorkers, type PromptWorker } from "./worker-selection";

/** What a prompt runs on. A null selection is the scope's default model; a null worker, the chat's. */
export type PromptTarget = { selection: ModelSelection | null; workerLabel: string | null };

/**
 * The composer's providers and current choice, as it reports them to the chat. The providers are those the chat's
 * conversation may run on (`scopeProvidersToBinding`), and `note` says why models the account has aren't among them
 * (`cliModelNote`), or is null. `moveLock`: why the chat can't move to another worker now (`chatMoveLock`), or null.
 */
export type ComposerChoice = { providers: ModelProviders; selection: ModelSelection | null; workerLabel: string | null; note: string | null; moveLock: string | null };

/** What prompts outside the composer start from, and what the chat is doing. */
export type PromptTargetDefaults = {
  /** The composer's: the models the chat's conversation may run on. */
  providers: ModelProviders;
  /** Why models the account has aren't among them (`cliModelNote`): their menus say it too. Null when none is left out. */
  modelNote: string | null;
  /** The composer's model and worker: each prompt's choice until the user picks another. */
  composer: PromptTarget;
  /** The worker the chat is on. */
  chatWorkerLabel: string | null;
  /** Nothing runs in the chat (idle or stopped): a prompt naming another worker moves it first. */
  chatSettled: boolean;
  /** A workspace remediation chat's prompts can't choose a worker. */
  workerFixed: boolean;
  /** Why the chat can't move to another worker now (`chatMoveLock`): its prompts stay on its own. Null while it can. */
  moveLock: string | null;
  /** The chat's branch, whose Shell page the worker menus open; null in a workspace chat. */
  shellBranch: ShellBranch | null;
};

/** Provided by the chat for its transcript (the request panels, MCP App views); null where nothing is answered. */
export const PromptTargetContext = createContext<PromptTargetDefaults | null>(null);

/**
 * Whether nothing runs in the chat: what the server checks before a
 * prompt naming another worker moves the chat first (runtime state idle or
 * passive, no active run). Not while it runs, starts or is queued to start,
 * waits (its agent's own wait, or parked for its offline worker), is paused
 * for recovery or is stopping; `agentRunning` is the session's own flag.
 */
export function chatIsSettled(chat: { agentRunning: boolean; status: AgentStatus }): boolean {
  const status = chat.status.status;
  return !chat.agentRunning && !isAgentStartupStatus(chat.status) && status !== "waiting" && status !== "paused" && status !== "stopping";
}

/** The fields a prompt's payload carries for its target: the model as context fields, the worker when it names one. */
export function promptTargetFields(target: PromptTarget | null | undefined) {
  return {
    context: { mode: "agent" as const, ...messageModelFields(target?.selection) },
    ...(target?.workerLabel ? { workerLabel: target.workerLabel } : {}),
  };
}

/** A prompt's own choice: the composer's model and worker until the user picks another here. `explicit` replaces the chat's context. */
export function usePromptTargetChoice(explicit?: PromptTargetDefaults | null) {
  const provided = useContext(PromptTargetContext);
  const defaults = explicit === undefined ? provided : explicit;
  const [chosen, setChosen] = useState<{ selection?: ModelSelection; workerLabel?: string }>({});
  const chosenSelection = chosen.selection;
  const chosenWorker = chosen.workerLabel;
  const target = useMemo<PromptTarget | null>(() => {
    if (!defaults) return null;
    return {
      // A model chosen here, as these providers offer it now.
      selection: chosenSelection ? resolveModelSelection(defaults.providers, chosenSelection) : defaults.composer.selection,
      // A worker chosen here waits while the chat can't move: the composer's is the chat's own then.
      workerLabel: defaults.workerFixed ? null : ((defaults.moveLock ? null : chosenWorker) ?? defaults.composer.workerLabel),
    };
  }, [defaults, chosenSelection, chosenWorker]);
  const chooseModel = useCallback((selection: ModelSelection) => setChosen((current) => ({ ...current, selection })), []);
  const chooseWorker = useCallback((workerLabel: string) => setChosen((current) => ({ ...current, workerLabel })), []);
  /** Follow the composer again, for example once the prompt was sent. */
  const reset = useCallback(() => setChosen({}), []);
  return { defaults, target, chooseModel, chooseWorker, reset };
}

export type PromptTargetChoice = ReturnType<typeof usePromptTargetChoice>;

/**
 * What sending a prompt to `target` does to the chat's worker, or null
 * when the chat stays where it is. `subject` names the prompt as the sentence
 * starts (\"Your reply\", \"Resume\").
 */
export function workerMoveNote(input: {
  subject: string;
  target: string | null;
  chatWorker: string | null;
  chatSettled: boolean;
  /** Why the chat's worker can't take its work now (`chatWorkerAway`); null while it can, or is not known yet. */
  chatWorkerAway: ChatWorkerAway | null;
}): string | null {
  const { subject, target, chatWorker } = input;
  if (!target || !chatWorker || target === chatWorker) return null;
  if (input.chatSettled)
    return `${subject} moves this chat to ${target} first: the workspace syncs there before the agent continues${input.chatWorkerAway ? `, from what ${chatWorker} last published` : ""}.`;
  if (!input.chatWorkerAway) return `${subject} moves this chat to ${target} when the agent reads it; until then it works on ${chatWorker}.`;
  return `This chat waits for ${chatWorker}, which ${input.chatWorkerAway === "not_taking_work" ? "is connected but takes no work" : "is disconnected"}, and moves to another worker only once it has stopped: stop it, then ${subject.charAt(0).toLowerCase()}${subject.slice(1)} moves it to ${target} first.`;
}

/** Why a chat's worker can't take its work now: disconnected, or connected but taking no work (its keeper doesn't
 * answer). A move then starts from what it last published. */
export type ChatWorkerAway = "disconnected" | "not_taking_work";

/** Why the chat's worker can't take its work now; null while it is connected and takes work, and while the list is not
 * known yet. */
export function chatWorkerAway(workers: readonly PromptWorker[], loaded: boolean, chatWorker: string | null): ChatWorkerAway | null {
  if (!chatWorker || !loaded) return null;
  const worker = workers.find((candidate) => candidate.label === chatWorker);
  if (worker?.live !== true) return "disconnected";
  return worker.notTakingWork ? "not_taking_work" : null;
}

/**
 * Why the chat can't move to another worker now, as its worker chips say it:
 * its worker is being repaired and publishes nothing until that is done, so
 * the server refuses the move. What the chat is sent meanwhile waits there.
 * Null while it can move, also from a worker that is away: the move then
 * starts from what that worker last published.
 */
export function chatMoveLock(workers: readonly PromptWorker[], loaded: boolean, chatWorker: string | null): string | null {
  if (!chatWorker || !loaded || chatWorkerAway(workers, loaded, chatWorker)) return null;
  const remediation = workers.find((candidate) => candidate.label === chatWorker)?.remediation;
  if (!remediation) return null;
  return `${remediation.needsUser ? `The repair of worker '${chatWorker}' needs you` : `Worker '${chatWorker}' is being repaired`}: this chat waits for it, and can move to another worker once that is done`;
}

/**
 * The compact model and worker chips a prompt outside the composer is sent
 * with, the same chips as the composer's, and the note saying whether sending
 * moves the chat. Nothing renders without defaults (a team member's read-only
 * view, a preview).
 */
export function PromptTargetSelectors({
  choice,
  subject,
  what,
  disabled = false,
  side = "top",
  className,
}: {
  choice: PromptTargetChoice;
  /** The prompt as a sentence starts: "Your reply", "This message", "Resume". */
  subject: string;
  /** What the choice applies to, for the pickers' labels: "this reply", "this message". */
  what: string;
  disabled?: boolean;
  side?: "top" | "bottom";
  className?: string;
}) {
  const { defaults, target } = choice;
  const workersQuery = api.getUserWorkers.useQuery({ queryKey: ["getUserWorkers"], queryData: {}, refetchInterval: 3000 });
  const workers = workersQuery.data?.status === 200 ? promptWorkers(workersQuery.data.payload, workersQuery.dataUpdatedAt) : [];
  if (!defaults || !target) return null;
  const note = defaults.workerFixed ? null : workerMoveNote({
    subject,
    target: target.workerLabel,
    chatWorker: defaults.chatWorkerLabel,
    chatSettled: defaults.chatSettled,
    chatWorkerAway: chatWorkerAway(workers, workersQuery.data?.status === 200, defaults.chatWorkerLabel),
  });
  return (
    <span className={cn("flex min-w-0 flex-col gap-0.5", className)}>
      <span className="flex min-w-0 flex-wrap items-center gap-1">
        {target.selection ? (
          <ModelSelector
            providers={defaults.providers}
            selection={target.selection}
            onSelect={choice.chooseModel}
            disabled={disabled}
            side={side}
            label={`Model for ${what}`}
            popoverLabel={`Model and effort for ${what}`}
            footerNote={`applies to ${what}`}
            note={defaults.modelNote}
          />
        ) : !defaults.providers.providers.length && defaults.modelNote ? (
          // The conversation can't run on any model the account has: why, and what adds one.
          <NoModelSelector side={side} reason={defaults.modelNote} />
        ) : null}
        {defaults.workerFixed ? null : (
          <WorkerSelector
            workers={workers}
            selectedLabel={target.workerLabel}
            disabled={disabled || !!defaults.moveLock}
            lockedReason={defaults.moveLock}
            movesFrom={defaults.chatWorkerLabel}
            loading={workersQuery.isPending}
            onSelect={choice.chooseWorker}
            side={side}
            useLabel={`Use for ${what}`}
            shellBranch={defaults.shellBranch}
            className="min-w-0 max-w-full"
          />
        )}
      </span>
      {note ? (
        <span role="status" className="px-1 text-[11px] text-muted-foreground [overflow-wrap:anywhere]">
          {note}
        </span>
      ) : null}
    </span>
  );
}
