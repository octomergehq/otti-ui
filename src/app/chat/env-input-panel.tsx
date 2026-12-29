import { ArrowRight, Check, Eye, EyeOff, KeyRound, Variable } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { CSSProperties } from "react";
import { useQuery } from "@tanstack/react-query";
import { environmentValueProblem } from "@ricsam/r5d-api/environment-limits";
import { excessMessageLength, messageTooLong } from "@ricsam/r5d-api/message-length";
import type { PendingEnvResponse } from "../../../shared/agent-tool-results";
import { parseRequestedEnvVariables } from "../../../shared/env-requests";
import { useChatAccess } from "./chat-access";
import { ChatBlockedContext, useBlockedFailureEnds } from "./chat-blocked";
import { sendFailure, type SendFailure } from "./use-artifact-upload";
import { loadEnvDraft, saveEnvDraft, type PendingEnvSubmission } from "./interactive-draft-storage";
import { PromptTargetSelectors, usePromptTargetChoice, type PromptTarget } from "./prompt-target";
import { keepFocusClear } from "./page-covers";
import { RequestMarkdown } from "./request-markdown";
import { DismissRequestButton, type DismissMode } from "./dismiss-request-button";
import { useAccount } from "@/app/account-scope";
import type { EnvironmentEntry } from "@/app/settings/environment-entries";
import { formatRelativeTime } from "@/app/settings/settings-ui";
import { projectEnvironmentQuery } from "@/project/components/EnvSettingsPanel";
import {
  choiceOfKind,
  durationText,
  LifetimeChipButton,
  LifetimeField,
  lifetimeChoiceFields,
  lifetimeChoiceLabel,
  lifetimeChoiceOf,
  lifetimeChoiceProblem,
  NO_LIFETIME,
  sameLifetimeChoice,
  type LifetimeChoice,
} from "@/app/components/EnvLifetime";

export interface EnvVar {
  name: string;
  description: string;
  /** Whether the agent suggests storing this as a secret (masked) or plain environment variable. Defaults to true. */
  secret?: boolean;
  /** The lifetime the agent suggests: at most one of the three. */
  expiresAt?: string;
  deleteAfter?: string;
  ttl?: string;
}

/**
 * Where the reply saves its values (`storeProductEnvironmentResponse`): a
 * project chat's in its project's environment variables, a workspace chat's
 * in the account's entries, which Settings → Secrets lists, and a chat of a
 * team's own in the team's, which its Workers page lists, but for one that the
 * chat's project (`projectId`) has an entry of its own for. A teammate with
 * prompt access, who reads the chat `through` a team, saves in the owner's
 * (`owner`: their name), who can read them.
 */
export type EnvDestination = "project" | "account" | { team: string; projectId?: string } | { owner: string; through: string; project: boolean };

export interface EnvInputPanelProps {
  envVars: EnvVar[];
  destination: EnvDestination;
  /** The draft's scope (`sessionTargetScopeKey`): the project, or the account's workspace. */
  draftScope: string;
  sessionId: string;
  toolCallId: string;
  /** `target`: the model and worker the reply runs on; null without a chat composer to start from. */
  onResolve: (response: PendingEnvResponse, optimisticResponseId: string, target: PromptTarget | null) => Promise<void>;
  /** Close the request without providing values: quietly, without
   * telling the agent (the note is discarded), or telling the agent, with the
   * note, on the panel's model and worker. */
  onDismiss?: (options: { mode: DismissMode; note: string; optimisticResponseId: string; target: PromptTarget | null }) => Promise<void>;
  /** A reply is already queued for the agent: values or a dismissal that tells it (`reply`), or a quiet dismissal (`quiet`). */
  replied?: false | "reply" | "quiet";
  disabled?: boolean;
  /** The model and worker the reply runs on, chosen for whoever gives it, in the place of the panel's own menus. */
  replyChips?: ReactNode;
}

const SENSITIVE_PATTERNS = /SECRET|KEY|TOKEN|PASSWORD|CREDENTIAL|API_KEY/i;

/** The lifetime the agent suggests for a variable, or undefined without one. */
function suggestedLifetime(env: EnvVar): LifetimeChoice | undefined {
  const choice = lifetimeChoiceOf({ ttl: env.ttl ?? null, deleteAfter: env.deleteAfter ?? null, expiresAt: env.expiresAt ?? null });
  return choice.kind === "none" ? undefined : choice;
}

/**
 * The reply: each value given, with the lifetime chosen for it when there is one to name: one
 * the agent suggested or the user picked. A value naming none gets the request's suggestion, which is none.
 */
export function buildEnvResponse(
  envVars: EnvVar[],
  values: Record<string, string>,
  additionalContext: string,
  lifetimes: Record<string, LifetimeChoice> = {},
  secrets: Record<string, boolean> = {},
): PendingEnvResponse {
  const providedValues = envVars.flatMap((env) => {
    const value = values[env.name] ?? "";
    const lifetime = lifetimes[env.name];
    const secret = secrets[env.name] ?? env.secret ?? true;
    return value.trim().length > 0 ? [{ name: env.name, value, secret, ...(lifetime ? lifetimeChoiceFields(lifetime) : {}) }] : [];
  });
  const context = additionalContext.trim();
  return {
    values: providedValues,
    ...(context ? { additionalContext: context } : {}),
  };
}

export function canSubmitEnvResponse(response: PendingEnvResponse): boolean {
  return response.values.length > 0 || Boolean(response.additionalContext?.trim());
}

export function isEnvValueMasked(maskOverride: boolean | undefined, isSensitive: boolean): boolean {
  return maskOverride ?? isSensitive;
}

const destinationWords = (destination: EnvDestination): { title: string; saved: string } =>
  destination === "project"
    ? { title: "Project environment variables", saved: "Saved to this project's environment variables. Commands its agents start afterwards receive them." }
    : destination === "account"
      ? { title: "Account environment variables", saved: "Saved to Settings → Secrets. Commands your agents start afterwards receive them, in every project and chat." }
      : !("owner" in destination)
        ? { title: `${destination.team}'s secrets and variables`, saved: `Saved for ${destination.team}. Everyone in ${destination.team} can have an agent print them.` }
        : destination.project
          ? { title: "Project environment variables", saved: `Saved to ${destination.owner}'s project. ${destination.owner} can read them, and commands its agents start afterwards receive them.` }
          : {
              title: `${destination.owner}'s environment variables`,
              saved: `Saved for ${destination.owner}, who can read them. Commands their agents start afterwards receive them, in every project and chat.`,
            };

/** What a value given for `name` takes the place of, where it isn't one's own: for everyone in a team's chat, or for the
 * owner of a chat that a teammate with prompt access fills it in. Null where there is none yet. */
function useReplaced(destination: EnvDestination, sessionId: string, names: readonly string[]): (name: string) => string | null {
  const of = typeof destination === "object" && !("owner" in destination) ? destination : null;
  const owner = typeof destination === "object" && "owner" in destination ? destination : null;
  const { viewerId } = useChatAccess();
  const { api, key } = useAccount();
  const account = api.getAccountWorkspaceSettings.useQuery({ queryKey: key(["getAccountWorkspaceSettings"]), queryData: {}, enabled: !!of });
  const project = useQuery({ ...projectEnvironmentQuery(of?.projectId ?? ""), enabled: !!of?.projectId });
  const asked = names.join(",");
  const owners = api.getTeamSessionEnvironment.useQuery({
    queryKey: ["getTeamSessionEnvironment", owner?.through ?? "", sessionId, asked],
    queryData: { params: { team: owner?.through ?? "", sessionId }, query: { names: asked } },
    enabled: !!owner,
    staleTime: 0,
  });
  const enteredBy = (entry: Pick<EnvironmentEntry, "enteredBy" | "enteredAt">) =>
    entry.enteredBy ? `, entered by ${entry.enteredBy.id === viewerId ? "you" : entry.enteredBy.name}${entry.enteredAt ? ` ${formatRelativeTime(entry.enteredAt)}` : ""}` : "";
  return (name) => {
    if (owner) {
      const entry = owners.data?.status === 200 ? owners.data.payload.saved.find((candidate) => candidate.name === name) : undefined;
      return entry ? `Replaces ${owner.project ? "the project's" : `${owner.owner}'s`} value${enteredBy(entry)}.` : null;
    }
    const saved = (entry: Pick<EnvironmentEntry, "name" | "configured">) => entry.name === name && entry.configured;
    const ofProject = project.data?.find((entry) => entry.name === name);
    const entry = ofProject ? (ofProject.configured ? ofProject : undefined) : account.data?.status === 200 ? account.data.payload.entries.find(saved) : undefined;
    if (!of || !entry) return null;
    return `Replaces ${ofProject ? "the project's" : `${of.team}'s`} value${enteredBy(entry)}.`;
  };
}

/** The durations the chip's menu offers, counted from when the value is saved. */
const MENU_TTLS = [600, 3_600, 86_400];

/**
 * A variable's lifetime in the chat form: a chip by the eye toggle (a faint
 * timer without one) and its menu: no limit, a few durations after the value
 * is saved, the agent's suggestion, or a date, which opens the Lifetime field
 * under the variable.
 */
function LifetimeMenu({ name, choice, suggestion, disabled, onChange }: { name: string; choice: LifetimeChoice; suggestion?: LifetimeChoice; disabled: boolean; onChange: (choice: LifetimeChoice) => void }) {
  const options: Array<{ choice: LifetimeChoice; label: string }> = [
    { choice: NO_LIFETIME, label: "No limit" },
    ...MENU_TTLS.map((seconds) => ({ choice: { kind: "ttl", seconds } as LifetimeChoice, label: `${durationText(seconds)} after you save it` })),
  ];
  if (suggestion && !options.some((option) => sameLifetimeChoice(option.choice, suggestion)))
    options.splice(1, 0, { choice: suggestion, label: suggestion.kind === "ttl" ? `${durationText(suggestion.seconds)} after you save it` : lifetimeChoiceLabel(suggestion)! });
  const dated = choice.kind === "expires" || choice.kind === "delete";
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild disabled={disabled}>
        <LifetimeChipButton choice={choice} suggested={!!suggestion && sameLifetimeChoice(choice, suggestion)} disabled={disabled} aria-label={`Lifetime of ${name}`} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 max-w-[calc(100vw-2rem)]">
        <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">Lifetime of {name}</DropdownMenuLabel>
        {options.map((option) => (
          <DropdownMenuItem key={option.label} className="min-h-11 md:min-h-8" onSelect={() => onChange(option.choice)}>
            <Check aria-hidden className={sameLifetimeChoice(option.choice, choice) ? "size-4 opacity-100" : "size-4 opacity-0"} />
            <span className="flex-1">{option.label}</span>
            {suggestion && sameLifetimeChoice(option.choice, suggestion) ? <span className="text-[11px] text-muted-foreground">suggested</span> : null}
          </DropdownMenuItem>
        ))}
        <DropdownMenuItem className="min-h-11 md:min-h-8" onSelect={() => onChange(dated ? choice : choiceOfKind("delete", choice))}>
          <Check aria-hidden className={dated && !(suggestion && sameLifetimeChoice(choice, suggestion)) ? "size-4 opacity-100" : "size-4 opacity-0"} />
          <span className="flex-1">Expires or delete on a date…</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function EnvInputPanel({ envVars, destination, draftScope, sessionId, toolCallId, onResolve, onDismiss, replied = false, disabled = false, replyChips }: EnvInputPanelProps) {
  const storedDraft = useMemo(() => loadEnvDraft(draftScope, sessionId, toolCallId), [draftScope, sessionId, toolCallId]);
  // The agent's suggestions: a variable with one starts with it, and the reply names its choice.
  const suggestions = useMemo(() => Object.fromEntries(envVars.flatMap((env) => (suggestedLifetime(env) ? [[env.name, suggestedLifetime(env)!]] : []))), [envVars]);
  const [values, setValues] = useState<Record<string, string>>(storedDraft?.values ?? {});
  const [secrets, setSecrets] = useState<Record<string, boolean>>(() => ({
    ...Object.fromEntries(envVars.map((env) => [env.name, env.secret ?? true])),
    ...(storedDraft?.secrets ?? {}),
  }));
  const [lifetimes, setLifetimes] = useState<Record<string, LifetimeChoice>>(() => ({
    ...suggestions,
    ...Object.fromEntries(Object.entries(storedDraft?.lifetimes ?? {}).map(([name, fields]) => [name, lifetimeChoiceOf(fields)])),
  }));
  const [additionalContext, setAdditionalContext] = useState(storedDraft?.additionalContext ?? "");
  const [pendingSubmission, setPendingSubmission] = useState<PendingEnvSubmission | undefined>(storedDraft?.pendingSubmission);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [accepted, setAccepted] = useState<false | "reply" | "quiet">(false);
  const [failure, setFailure] = useState<SendFailure | null>(null);
  useBlockedFailureEnds(useContext(ChatBlockedContext), setFailure);
  const [masked, setMasked] = useState<Record<string, boolean>>({});
  const response = buildEnvResponse(envVars, values, additionalContext, lifetimes, secrets);
  // A value that is too large, or given with a lifetime that can't be kept (a missing date, a deletion date that
  // passed), waits for a change.
  const valueProblem = response.values
    .map((value) => {
      const lifetimeProblem = lifetimes[value.name] ? lifetimeChoiceProblem(lifetimes[value.name]!) : null;
      return environmentValueProblem(value.value, value.name) ?? (lifetimeProblem ? `${value.name}: ${lifetimeProblem}` : null);
    })
    .find(Boolean);
  // The context is a message like any other, as long as one may be.
  const contextLength = excessMessageLength(response.additionalContext ?? "");
  const problem = valueProblem ?? (contextLength === null ? undefined : messageTooLong(contextLength, "The additional context"));
  const canSubmit = canSubmitEnvResponse(response) && !problem;
  const panelDisabled = disabled || isSubmitting || !!accepted || !!replied;
  // How the reply stands. One that didn't go isn't "ready": the failure alone says so.
  const standing =
    replied === "quiet" || accepted === "quiet"
      ? "Dismissed without telling the agent."
      : replied || accepted
        ? "Your reply is on its way to the agent."
        : problem
          ? problem
          : !canSubmit
            ? "Provide at least one value or additional context"
            : failure
              ? null
              : "Ready to continue";
  // The model and worker of this reply: the composer's until chosen here.
  const targetChoice = usePromptTargetChoice();
  const words = destinationWords(destination);
  const replaced = useReplaced(destination, sessionId, useMemo(() => envVars.map((env) => env.name), [envVars]));

  useEffect(() => {
    if (accepted) {
      saveEnvDraft(draftScope, sessionId, toolCallId, null);
      return;
    }
    saveEnvDraft(draftScope, sessionId, toolCallId, {
      values,
      additionalContext,
      secrets,
      lifetimes: Object.fromEntries(Object.entries(lifetimes).map(([name, choice]) => [name, lifetimeChoiceFields(choice)])),
      ...(pendingSubmission ? { pendingSubmission } : {}),
    });
  }, [accepted, additionalContext, lifetimes, pendingSubmission, draftScope, secrets, sessionId, toolCallId, values]);

  const submit = async () => {
    if (panelDisabled || !canSubmit) return;
    const optimisticResponseId = pendingSubmission?.optimisticResponseId ?? crypto.randomUUID();
    const submission: PendingEnvSubmission = { optimisticResponseId, values, additionalContext, response };
    setPendingSubmission(submission);
    saveEnvDraft(draftScope, sessionId, toolCallId, { values, additionalContext, pendingSubmission: submission });
    setIsSubmitting(true);
    setFailure(null);
    try {
      await onResolve(response, optimisticResponseId, targetChoice.target);
      setAccepted("reply");
      saveEnvDraft(draftScope, sessionId, toolCallId, null);
    } catch (submitError) {
      setFailure(sendFailure(submitError, "sent", "Failed to submit environment values"));
    } finally {
      setIsSubmitting(false);
    }
  };

  // A quiet dismissal tells the agent nothing, so the additional context
  // stays here; the one that tells the agent sends it as the note.
  const dismiss = async (mode: DismissMode) => {
    if (panelDisabled || !onDismiss) return;
    const optimisticResponseId = pendingSubmission?.optimisticResponseId ?? crypto.randomUUID();
    setIsSubmitting(true);
    setFailure(null);
    try {
      await onDismiss({ mode, note: mode === "quiet" ? "" : additionalContext, optimisticResponseId, target: targetChoice.target });
      setAccepted(mode === "quiet" ? "quiet" : "reply");
      saveEnvDraft(draftScope, sessionId, toolCallId, null);
    } catch (dismissError) {
      setFailure(sendFailure(dismissError, "sent", "Failed to dismiss the request"));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div ref={keepFocusClear} className="rounded-xl border border-border bg-muted/30 p-4 space-y-4">
      <div className="space-y-1">
        <p className="text-sm font-medium text-foreground">{words.title}</p>
        <p className="text-xs text-muted-foreground">{words.saved}</p>
        <p className="text-xs text-muted-foreground">
          Provide the values you have. Leave others blank and use additional context to explain what is missing or ask the agent to generate
          suitable values.
        </p>
      </div>

      <div className="space-y-3">
        {envVars.map((env) => {
          const isSecret = secrets[env.name] ?? env.secret ?? true;
          const isSensitive = isSecret && (env.secret === true || SENSITIVE_PATTERNS.test(env.name));
          const currentlyMasked = isSecret ? isEnvValueMasked(masked[env.name], isSensitive) : false;
          const value = values[env.name] ?? "";
          const lifetime = lifetimes[env.name] ?? NO_LIFETIME;
          return (
            <div key={env.name} className="space-y-1">
              <div className="flex items-start justify-between gap-2">
                {/* The description is the agent's Markdown, rendered as its messages are, links included.
                    min-w-0 keeps a code block or a long link inside the row, beside the mask toggle. */}
                <div className="min-w-0">
                  <label htmlFor={`env-${toolCallId}-${env.name}`} className="font-mono text-sm font-medium">
                    {env.name}
                  </label>
                  <RequestMarkdown text={env.description} compact className="max-w-prose text-muted-foreground" />
                  {replaced(env.name) && !replied && !accepted ? <p className="text-xs text-amber-700 dark:text-amber-400">{replaced(env.name)}</p> : null}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setSecrets((current) => ({ ...current, [env.name]: !isSecret }));
                      // Called a secret by the person who enters it, it hides, as one that the agent called so does.
                      if (!isSecret) setMasked((current) => ({ ...current, [env.name]: true }));
                    }}
                    disabled={panelDisabled}
                    className="inline-flex items-center gap-1 rounded border border-border px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground hover:text-foreground"
                    title={isSecret ? "Stored as a secret (masked in shell output). Click to store as a plain variable." : "Stored as a plain variable (visible in shell output). Click to store as a secret."}
                  >
                    {isSecret ? <KeyRound className="h-3 w-3" /> : <Variable className="h-3 w-3" />}
                    {isSecret ? "Secret" : "Variable"}
                  </button>
                  <LifetimeMenu
                    name={env.name}
                    choice={lifetime}
                    suggestion={suggestions[env.name]}
                    disabled={panelDisabled}
                    onChange={(choice) => setLifetimes((current) => ({ ...current, [env.name]: choice }))}
                  />
                  {isSecret ? (
                    <button
                      type="button"
                      onClick={() => setMasked((current) => ({ ...current, [env.name]: !currentlyMasked }))}
                      disabled={panelDisabled}
                      className="rounded p-1 text-muted-foreground hover:text-foreground"
                      title={currentlyMasked ? "Show value" : "Hide value"}
                    >
                      {currentlyMasked ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  ) : null}
                </div>
              </div>
              <Textarea
                id={`env-${toolCallId}-${env.name}`}
                value={value}
                onChange={(event) => setValues((current) => ({ ...current, [env.name]: event.target.value }))}
                placeholder={isSensitive ? "••••••••" : `Enter ${env.name}`}
                disabled={panelDisabled}
                className="max-h-80 min-h-9 resize-y font-mono text-sm"
                style={currentlyMasked ? ({ WebkitTextSecurity: "disc" } as CSSProperties) : undefined}
                rows={value.includes("\n") ? undefined : 1}
              />
              {/* A date needs the Lifetime field of Settings, under the variable. */}
              {lifetime.kind === "expires" || lifetime.kind === "delete" ? (
                <LifetimeField
                  className="pt-1"
                  value={lifetime}
                  disabled={panelDisabled}
                  onChange={(choice) => setLifetimes((current) => ({ ...current, [env.name]: choice }))}
                />
              ) : null}
            </div>
          );
        })}
      </div>

      <div className="space-y-1">
        <label htmlFor={`env-context-${toolCallId}`} className="text-sm font-medium">
          Additional context
        </label>
        <Textarea
          id={`env-context-${toolCallId}`}
          value={additionalContext}
          onChange={(event) => setAdditionalContext(event.target.value)}
          placeholder="Explain missing values, ask the agent to generate the rest, or add setup instructions."
          disabled={panelDisabled}
          className="max-h-80 min-h-20 resize-y"
        />
      </div>

      {/* Why the reply didn't go, until it went by itself or is sent again. */}
      {failure && !replied && <p className="text-xs text-destructive">{failure.text}</p>}

      <div className="space-y-1.5 pt-1">
        {standing && <p className="text-xs text-muted-foreground">{standing}</p>}
        {/* The chips take the row's width on a phone, and the buttons wrap under them. */}
        <div className="flex flex-wrap items-center gap-2">
          {replyChips ? (
            <span className="@container/composer flex min-w-0 grow basis-64 flex-wrap items-center gap-1">{replyChips}</span>
          ) : (
            <PromptTargetSelectors choice={targetChoice} subject="Your reply" what="this reply" disabled={panelDisabled} className="grow basis-64" />
          )}
          <div className="ml-auto flex items-center gap-2">
            {onDismiss ? (
              <DismissRequestButton
                disabled={panelDisabled}
                onDismiss={(mode) => void dismiss(mode)}
                quietDescription="The request closes without telling the agent: nothing wakes or starts it, and your additional context isn't sent."
                tellDescription="The agent is told that you dismissed it, with your additional context: a waiting agent wakes, one that ended its turn starts again."
              />
            ) : null}
            <Button type="button" onClick={() => void submit()} disabled={panelDisabled || !canSubmit} className="gap-2">
              {isSubmitting ? "Saving..." : "Continue"}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function extractEnvVarsFromToolCall(input: { envs?: unknown }): EnvVar[] {
  return parseRequestedEnvVariables(input);
}
