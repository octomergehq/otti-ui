/** A project's Settings → Git identity: the author and committer of the project's commits, its own or the account's
 * (Settings → Git), and whether they credit the installation's Git co-author, its own choice or the account's, as
 * the server resolves them. The identity saves with Save; the co-author choice as it is made. */
import { useEffect, useId, useState, type FormEvent, type KeyboardEvent } from "react";
import { Link } from "@richie-router/react";
import { Loader2 } from "lucide-react";
import { api, queryClient } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { SettingsCard, TOUCH_BUTTON } from "@/app/settings/settings-ui";
import { useWorkspaceRemediation } from "@/app/workspace-remediation";
import { checkGitIdentity, formatGitIdentity, GitIdentityFields, type GitIdentityView } from "./GitIdentitySettings";
import type { GitIdentityInput } from "../../../shared/git-attribution";

type ProjectGit = { id: string; gitIdentity?: GitIdentityView | null; gitCoAuthorEnabled?: boolean | null };

const IDENTITY_APPLIES = "This project's new commands and commits use it.";

/** A row of choices, one of them chosen, as the launch defaults' model choice is drawn: arrow keys move the choice. */
function Choices<T extends string>({
  labelledBy,
  value,
  options,
  onChoose,
  disabled,
  title,
}: {
  labelledBy: string;
  value: T;
  options: { value: T; label: string }[];
  onChoose: (value: T) => void;
  disabled?: boolean;
  title?: string;
}) {
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = options.findIndex((option) => option.value === value);
    const next =
      event.key === "ArrowLeft" || event.key === "ArrowUp" ? options[Math.max(0, index - 1)]
        : event.key === "ArrowRight" || event.key === "ArrowDown" ? options[Math.min(options.length - 1, index + 1)]
          : event.key === "Home" ? options[0]
            : event.key === "End" ? options.at(-1)
              : undefined;
    if (!next) return;
    event.preventDefault();
    if (next.value !== value) onChoose(next.value);
    event.currentTarget.querySelector<HTMLElement>(`[data-choice="${next.value}"]`)?.focus();
  };
  return (
    <div role="radiogroup" aria-labelledby={labelledBy} onKeyDown={onKeyDown} title={title} className="inline-flex max-w-full shrink-0 flex-wrap rounded-md border bg-background p-0.5">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          data-choice={option.value}
          aria-checked={value === option.value}
          tabIndex={value === option.value ? 0 : -1}
          disabled={disabled}
          onClick={() => option.value !== value && onChoose(option.value)}
          className={cn(
            "min-h-10 rounded px-3 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50 md:min-h-8 md:px-2.5 md:text-xs",
            value === option.value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function ProjectGitSettings({ project }: { project: ProjectGit }) {
  const id = useId();
  const { canonicalMutationsDisabled, disabledReason } = useWorkspaceRemediation();
  const settings = api.getSettings.useQuery({ queryKey: ["getSettings"], queryData: {} });
  const payload = settings.data?.status === 200 ? settings.data.payload : null;
  const accountIdentity = payload?.gitIdentity ? (payload.gitIdentity.custom ?? payload.gitIdentity.signIn) : null;
  const coAuthor = payload?.installation.gitCoAuthor ?? null;
  const accountCoAuthor = payload?.r5dCoAuthorEnabled ?? false;
  const update = api.updateProject.useMutation();
  const saved = project.gitIdentity ?? null;
  const savedName = saved?.name, savedEmail = saved?.email;

  // "This project's own" shows the form; it is saved with Save. "Your account's" saves at once.
  const [mode, setMode] = useState<"account" | "project">(saved ? "project" : "account");
  const [name, setName] = useState(saved?.name ?? "");
  const [email, setEmail] = useState(saved?.email ?? "");
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setMode(savedName !== undefined ? "project" : "account");
    setName(savedName ?? "");
    setEmail(savedEmail ?? "");
    setError(null);
  }, [project.id, savedName, savedEmail]);

  const disabled = update.isPending || canonicalMutationsDisabled;
  /** Saves a change; false when it failed, which the panel then says. */
  const save = async (body: { gitIdentity?: GitIdentityInput | null; gitCoAuthorEnabled?: boolean | null }, message: string, description: string) => {
    setError(null);
    try {
      await update.mutateAsync({ params: { id: project.id }, body });
      await queryClient.invalidateQueries({ queryKey: ["getProjects"] });
      await queryClient.invalidateQueries({ queryKey: ["getProject", project.id] });
      toast(message, { description });
      return true;
    } catch (cause) {
      setError(apiErrorMessage(cause, "Could not save this project's Git settings"));
      return false;
    }
  };
  const chooseMode = (next: "account" | "project") => {
    setMode(next);
    setError(null);
    if (next === "account") {
      // The project keeps its own identity when that fails, and the choice shows it.
      if (saved) void save({ gitIdentity: null }, "This project uses your account's identity", IDENTITY_APPLIES).then((done) => done || setMode("project"));
    } else if (!saved) {
      // Start from what its commits use now.
      setName(accountIdentity?.name ?? "");
      setEmail(accountIdentity?.email ?? "");
    }
  };
  const changed = !saved || name.trim() !== saved.name || email.trim() !== saved.email;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!changed || disabled) return;
    const checked = checkGitIdentity(name, email);
    if ("problem" in checked) setError(checked.problem);
    else void save({ gitIdentity: checked.identity }, "Project Git identity saved", IDENTITY_APPLIES);
  };

  const coAuthorChoice: "account" | "on" | "off" = project.gitCoAuthorEnabled === true ? "on" : project.gitCoAuthorEnabled === false ? "off" : "account";
  const coAuthorOn = project.gitCoAuthorEnabled ?? accountCoAuthor;

  return (
    <div className="min-w-0 space-y-4">
      <SettingsCard className="space-y-4">
        <div className="grid min-w-0 gap-1.5">
          <span id={`${id}-identity`} className="text-sm font-medium">
            Author and committer
          </span>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Choices
              labelledBy={`${id}-identity`}
              value={mode}
              options={[
                { value: "account", label: "Your account's" },
                { value: "project", label: "This project's own" },
              ]}
              onChoose={chooseMode}
              disabled={disabled}
              title={disabledReason}
            />
            {update.isPending ? <Loader2 role="img" aria-label="Saving" className="size-4 animate-spin text-muted-foreground" /> : null}
          </div>
        </div>
        {mode === "account" ? (
          <p className="text-sm text-muted-foreground">
            {accountIdentity ? (
              <>
                Commits use <span className="break-all font-mono text-foreground">{formatGitIdentity(accountIdentity)}</span>, your identity in{" "}
              </>
            ) : (
              "Commits use your identity in "
            )}
            <Link to={APP_ROUTE_PATHS.settingsGit} hash="identity" className="font-medium text-primary underline-offset-4 hover:underline">
              Settings → Git
            </Link>
            .
          </p>
        ) : (
          <form onSubmit={submit} className="min-w-0 space-y-4" noValidate>
            <GitIdentityFields
              name={name}
              email={email}
              onName={(value) => {
                setName(value);
                setError(null);
              }}
              onEmail={(value) => {
                setEmail(value);
                setError(null);
              }}
              disabled={disabled}
            />
            <p className="text-xs text-muted-foreground">
              {saved
                ? "Only this project's commits use it: in agents' and your shells, and the Commit button on its Git page."
                : "Save to use it for this project's commits instead of your account's identity."}
            </p>
            <Button type="submit" className={TOUCH_BUTTON} disabled={!changed || disabled} title={disabledReason}>
              Save
            </Button>
          </form>
        )}
        {error ? (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        ) : null}
      </SettingsCard>
      {coAuthor ? (
        <SettingsCard className="space-y-3">
          <div className="grid min-w-0 gap-1.5">
            <span id={`${id}-co-author`} className="text-sm font-medium">
              Co-author credit
            </span>
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <Choices
                labelledBy={`${id}-co-author`}
                value={coAuthorChoice}
                options={[
                  { value: "account", label: `As your account (${accountCoAuthor ? "on" : "off"})` },
                  { value: "on", label: "On" },
                  { value: "off", label: "Off" },
                ]}
                onChoose={(next) =>
                  void save(
                    { gitCoAuthorEnabled: next === "account" ? null : next === "on" },
                    next === "account" ? "This project follows your account's co-author credit" : `Co-author credit ${next} for this project`,
                    "Applies to the next agent request, and to the Commit button once the worker's settings refresh.",
                  )
                }
                disabled={disabled}
                title={disabledReason}
              />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            {coAuthorOn ? (
              <>
                Agents add <code className="break-all">Co-authored-by: {formatGitIdentity(coAuthor)}</code> to this project's new commits, and so does the
                Commit button.
              </>
            ) : (
              `This project's commits don't credit ${coAuthor.name}.`
            )}{" "}
            Your account's setting is in{" "}
            <Link to={APP_ROUTE_PATHS.settingsGit} className="font-medium text-primary underline-offset-4 hover:underline">
              Settings → Git
            </Link>
            .
          </p>
        </SettingsCard>
      ) : null}
    </div>
  );
}
