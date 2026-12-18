/** Settings → Git → Identity: the name and email the account's commits are authored and committed with, in every
 * project whose settings choose none and in account chats. Without one chosen here, the server uses the sign-in's
 * name and verified email. Also the form a project's settings reuse. */
import { useEffect, useId, useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { api, queryClient } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/toast";
import { ErrorState, LoadingState, SettingsCard, SettingsSection, TOUCH_BUTTON } from "@/app/settings/settings-ui";
import { gitIdentityInputSchema, type GitIdentityInput } from "../../../shared/git-attribution";

export type GitIdentityView = { name: string; email: string };

/** "Name <email>", as Git writes an author. */
export const formatGitIdentity = (identity: GitIdentityView) => `${identity.name} <${identity.email}>`;

/** The identity to save, or what the server would refuse in a name and email, said for people. */
export function checkGitIdentity(name: string, email: string): { identity: GitIdentityInput } | { problem: string } {
  const parsed = gitIdentityInputSchema.safeParse({ name, email });
  return parsed.success ? { identity: parsed.data } : { problem: parsed.error.issues[0]?.message ?? "Check the name and email" };
}

/** The name and email fields of an identity form. */
export function GitIdentityFields({
  name,
  email,
  onName,
  onEmail,
  disabled,
}: {
  name: string;
  email: string;
  onName: (value: string) => void;
  onEmail: (value: string) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="grid min-w-0 gap-4 sm:grid-cols-2">
      <div className="min-w-0 space-y-2">
        <Label htmlFor={`${id}-name`}>Name</Label>
        <Input id={`${id}-name`} value={name} onChange={(event) => onName(event.target.value)} autoComplete="name" maxLength={200} disabled={disabled} />
      </div>
      <div className="min-w-0 space-y-2">
        <Label htmlFor={`${id}-email`}>Email</Label>
        <Input
          id={`${id}-email`}
          type="email"
          value={email}
          onChange={(event) => onEmail(event.target.value)}
          autoComplete="email"
          spellCheck={false}
          maxLength={254}
          disabled={disabled}
        />
      </div>
    </div>
  );
}

export function GitIdentitySettings() {
  const settings = api.getSettings.useQuery({ queryKey: ["getSettings"], queryData: {} });
  const update = api.updateSettings.useMutation();
  const view = settings.data?.status === 200 ? settings.data.payload.gitIdentity : undefined;
  const custom = view?.custom ?? null;
  const signIn = view?.signIn ?? null;
  const current = custom ?? signIn;
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  // The form shows the identity in use, once loaded and again whenever it changes (saved here or elsewhere).
  useEffect(() => {
    setName(current?.name ?? "");
    setEmail(current?.email ?? "");
    setError(null);
  }, [current?.name, current?.email]);
  // A server from before identities has none to offer.
  if (settings.data?.status === 200 && !view) return null;

  const changed = name.trim() !== (current?.name ?? "") || email.trim() !== (current?.email ?? "");
  const save = async (body: { gitIdentity: GitIdentityInput | null }, message: string) => {
    setError(null);
    try {
      await update.mutateAsync({ body });
      await queryClient.invalidateQueries({ queryKey: ["getSettings"] });
      toast(message, { description: "New commands and commits use it, in every project that doesn't choose its own." });
    } catch (cause) {
      setError(apiErrorMessage(cause, "Could not save your Git identity"));
    }
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!changed || update.isPending) return;
    const checked = checkGitIdentity(name, email);
    if ("problem" in checked) setError(checked.problem);
    else void save({ gitIdentity: checked.identity }, "Git identity saved");
  };

  return (
    <SettingsSection
      id="identity"
      title="Identity"
      description="The name and email your commits are authored and committed with, in every project that doesn't choose its own."
      docs={{ page: "platform/shell-environment", anchor: "git-identity-and-attribution" }}
    >
      <SettingsCard>
        {!settings.data ? (
          settings.isError ? null : <LoadingState label="Loading your Git identity…" />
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
              disabled={update.isPending}
            />
            <p className="text-xs text-muted-foreground">
              {custom ? (
                signIn ? (
                  <>
                    Chosen here. Without it, commits use your sign-in name and verified email,{" "}
                    <span className="break-all font-mono">{formatGitIdentity(signIn)}</span>.
                  </>
                ) : (
                  "Chosen here."
                )
              ) : signIn ? (
                "Your sign-in name and verified email. Change them to commit with another name or address, such as a work address or a GitHub noreply address."
              ) : (
                "Your account has no verified email: choose the name and email of your commits."
              )}
            </p>
            {error ? (
              <p role="alert" className="text-xs text-destructive">
                {error}
              </p>
            ) : null}
            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" className={TOUCH_BUTTON} disabled={!changed || update.isPending}>
                {update.isPending ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
                Save
              </Button>
              {custom && signIn ? (
                <Button
                  type="button"
                  variant="outline"
                  className={TOUCH_BUTTON}
                  disabled={update.isPending}
                  onClick={() => void save({ gitIdentity: null }, "Using your sign-in name and email")}
                >
                  Use sign-in name and email
                </Button>
              ) : null}
            </div>
          </form>
        )}
      </SettingsCard>
      {settings.isError ? <ErrorState message="Could not load your Git identity." onRetry={() => void settings.refetch()} /> : null}
    </SettingsSection>
  );
}
