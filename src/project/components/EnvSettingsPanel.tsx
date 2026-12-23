import { useCallback, useEffect, useState } from "react";
import { ChevronDown, KeyRound, Loader2, Plus, Save, Trash2, Variable, X } from "lucide-react";
import { client } from "@/api/client";
import { apiErrorCode, apiErrorMessage } from "@/api/api-error";
import { askForRecentSignIn, isRecentSignInRefusal, useRecentSignInGuard, useResumeAfterRecentSignIn } from "@/app/recent-sign-in";
import { SecretValueField } from "@/app/components/SecretValueField";
import { LifetimeChip, LifetimeField, lifetimeChoiceFields, lifetimeChoiceOf, lifetimeChoiceProblem, lifetimeEnded, NO_LIFETIME, useLifetimeDeadline, type LifetimeChoice } from "@/app/components/EnvLifetime";
import { useBackCloses } from "@/app/navigation/use-app-history";
import { LoadingState } from "@/app/settings/settings-ui";
import { toast } from "@/components/ui/toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { EnvLifetimeState } from "@ricsam/r5d-api/env-lifetime";

/** A variable as the server answers it: its value, secret flag, and lifetime. A secret's saved value is `hidden` (its
 * `value` null) until Show loads it: the page never receives secrets' values in the list, and showing one takes a
 * recent sign-in ("Confirm it's you", src/app/recent-sign-in.tsx). */
export interface EnvVar extends Partial<EnvLifetimeState> {
  description: string;
  secret?: boolean;
  value: string | null;
  hidden?: boolean;
}

export type EnvData = Record<string, EnvVar>;

interface EnvSettingsPanelProps {
  projectId: string;
}

export interface AddVarForm {
  name: string;
  value: string;
  description: string;
  secret: boolean;
  lifetime: LifetimeChoice;
}

export function normalizeEnvVariableName(name: string): string {
  return name
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_]/g, "_");
}

export function validateAddVarForm(
  addVarForm: AddVarForm | null,
  envData: EnvData,
): { normalizedName?: string; value?: string | null; description?: string; error?: string } {
  if (!addVarForm || !addVarForm.name.trim()) {
    return { error: "Variable name is required." };
  }

  const description = addVarForm.description.trim();
  if (!description) {
    return { error: "Description is required so people know what the env is for." };
  }

  const normalizedName = normalizeEnvVariableName(addVarForm.name);
  if (!normalizedName) {
    return { error: "Variable name is invalid." };
  }

  if (envData[normalizedName]) {
    return { error: `Variable "${normalizedName}" already exists` };
  }

  return { normalizedName, value: addVarForm.value || null, description };
}

export function validateEnvDataDescriptions(envData: EnvData): string | null {
  for (const [varName, config] of Object.entries(envData)) {
    if (!config.description.trim()) {
      return `Description is required for ${varName}.`;
    }
  }

  return null;
}

export function EnvSettingsPanel({ projectId }: EnvSettingsPanelProps) {
  const [envData, setEnvData] = useState<EnvData>({});
  // Each variable's lifetime as the page shows it, and the variables whose lifetime changed: only theirs is saved.
  const [lifetimes, setLifetimes] = useState<Record<string, LifetimeChoice>>({});
  const [changedLifetimes, setChangedLifetimes] = useState<Set<string>>(new Set());
  // The variables added, or whose description or value changed: Save all changes sends only these and the changed
  // lifetimes, so a variable the page shows as it was loaded is never written back (one deleted meanwhile, by its
  // lifetime or by someone else, isn't created again).
  const [edited, setEdited] = useState<Set<string>>(new Set());
  const [visibleFields, setVisibleFields] = useState<Record<string, boolean>>({});
  const [expandedVariables, setExpandedVariables] = useState<Record<string, boolean>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [addVarForm, setAddVarForm] = useState<AddVarForm | null>(null);
  const [isAddValueVisible, setIsAddValueVisible] = useState(false);
  const [hasChanges, setHasChanges] = useState(false);
  const [initialNames, setInitialNames] = useState<Set<string>>(new Set());

  const fetchData = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      const res = await client.getEnv({ params: { projectId } });
      setEnvData(res.payload);
      setLifetimes(Object.fromEntries(Object.entries(res.payload).map(([name, env]) => [name, lifetimeChoiceOf(env)])));
      setChangedLifetimes(new Set());
      setEdited(new Set());
      setInitialNames(new Set(Object.keys(res.payload)));
      setHasChanges(false);
    } catch (err) {
      setError(apiErrorMessage(err, "Failed to load environment settings"));
    } finally {
      setIsLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    setAddVarForm(null);
    setExpandedVariables({});
    setVisibleFields({});
    setIsAddValueVisible(false);
    void fetchData();
  }, [fetchData]);

  // A variable whose lifetime ends while the page is open leaves it then, as the server already
  // left it out: unless you changed it here, which saving creates again (its chip says Deleted meanwhile).
  useLifetimeDeadline(
    Object.entries(envData).map(([name, env]) => (edited.has(name) || changedLifetimes.has(name) ? null : env.deleteAfter)),
    () => {
      const ended = Object.entries(envData)
        .filter(([name, env]) => !edited.has(name) && !changedLifetimes.has(name) && lifetimeEnded(env))
        .map(([name]) => name);
      if (!ended.length) return;
      const drop = <T,>(record: Record<string, T>) => Object.fromEntries(Object.entries(record).filter(([name]) => !ended.includes(name)));
      setEnvData((prev) => drop(prev));
      setLifetimes((prev) => drop(prev));
      setExpandedVariables((prev) => drop(prev));
      setVisibleFields((prev) => drop(prev));
      setInitialNames((prev) => new Set([...prev].filter((name) => !ended.includes(name))));
      toast(`${ended.join(", ")} ${ended.length === 1 ? "was" : "were"} deleted`, { description: ended.length === 1 ? "Its lifetime ended." : "Their lifetimes ended." });
    },
  );

  const toggleVisibility = (key: string) => {
    setVisibleFields((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  // Showing a secret's saved value loads it, after "Confirm it's you" when the session's sign-in isn't recent: back
  // here, that variable opens with its value shown (`resume`).
  const guard = useRecentSignInGuard();
  const [revealing, setRevealing] = useState<string | null>(null);
  const reveal = async (varName: string) => {
    const request = { what: "show this secret's value", resume: `project-env:${varName}`, unsaved: hasChanges };
    if (revealing || !guard(request)) return;
    setRevealing(varName);
    try {
      const { payload } = await client.revealProjectEnvValue({ params: { projectId }, body: { name: varName } });
      setEnvData((prev) => {
        const current = prev[varName];
        return current?.hidden ? { ...prev, [varName]: { ...current, value: payload.value, hidden: false } } : prev;
      });
      setVisibleFields((prev) => ({ ...prev, [varName]: true }));
    } catch (cause) {
      if (isRecentSignInRefusal(apiErrorCode(cause))) askForRecentSignIn(request);
      else toast.error(`Could not show ${varName}`, apiErrorMessage(cause, "Try again."));
    } finally {
      setRevealing(null);
    }
  };
  useResumeAfterRecentSignIn(isLoading ? null : "project-env", (varName) => {
    if (!envData[varName]?.hidden) return;
    setExpandedVariables((prev) => ({ ...prev, [varName]: true }));
    void reveal(varName);
  });

  const updateValue = (varName: string, value: string) => {
    setEnvData((prev) => {
      const current = prev[varName];
      // A new value replaces the hidden one: it is the page's own now.
      return current ? { ...prev, [varName]: { ...current, value: value || null, hidden: false } } : prev;
    });
    setEdited((prev) => new Set(prev).add(varName));
    setSuccess(false);
    setError(null);
    setHasChanges(true);
  };

  const updateDescription = (varName: string, description: string) => {
    setEnvData((prev) => {
      const current = prev[varName];
      return current ? { ...prev, [varName]: { ...current, description } } : prev;
    });
    setEdited((prev) => new Set(prev).add(varName));
    setSuccess(false);
    setError(null);
    setHasChanges(true);
  };

  const updateSecret = (varName: string, secret: boolean) => {
    setEnvData((prev) => {
      const current = prev[varName];
      return current ? { ...prev, [varName]: { ...current, secret } } : prev;
    });
    setEdited((prev) => new Set(prev).add(varName));
    setSuccess(false);
    setError(null);
    setHasChanges(true);
  };

  const updateLifetime = (varName: string, lifetime: LifetimeChoice) => {
    setLifetimes((prev) => ({ ...prev, [varName]: lifetime }));
    setChangedLifetimes((prev) => new Set(prev).add(varName));
    setSuccess(false);
    setError(null);
    setHasChanges(true);
  };

  const openAddVariableForm = (secret = true) => {
    setAddVarForm({ name: "", value: "", description: "", secret, lifetime: NO_LIFETIME });
    setIsAddValueVisible(false);
    setError(null);
    setSuccess(false);
  };

  const closeAddVariableForm = () => {
    setAddVarForm(null);
    setIsAddValueVisible(false);
    setError(null);
  };
  // On a phone Back is its Cancel too, and the page stays.
  useBackCloses(addVarForm !== null, closeAddVariableForm);

  const handleAddVariable = () => {
    const validation = validateAddVarForm(addVarForm, envData);
    if (validation.error) {
      setError(validation.error);
      toast.error("Could not add variable", validation.error);
      return;
    }
    const normalizedName = validation.normalizedName;
    const value = validation.value;
    const description = validation.description;
    if (!normalizedName || value === undefined || !description) {
      return;
    }

    setEnvData((prev) => ({
      ...prev,
      [normalizedName]: { description, value, secret: addVarForm!.secret },
    }));
    setLifetimes((prev) => ({ ...prev, [normalizedName]: addVarForm!.lifetime }));
    setChangedLifetimes((prev) => new Set(prev).add(normalizedName));
    setEdited((prev) => new Set(prev).add(normalizedName));
    setExpandedVariables((prev) => ({ ...prev, [normalizedName]: true }));
    setAddVarForm(null);
    setIsAddValueVisible(false);
    setHasChanges(true);
    setSuccess(false);
    setError(null);
  };

  const removeVariable = (varName: string) => {
    setEnvData((prev) => {
      const next = { ...prev };
      delete next[varName];
      return next;
    });
    setExpandedVariables((prev) => {
      const next = { ...prev };
      delete next[varName];
      return next;
    });
    setVisibleFields((prev) => {
      const next = { ...prev };
      delete next[varName];
      return next;
    });
    setError(null);
    setSuccess(false);
    setHasChanges(true);
  };

  const handleSave = async () => {
    const descriptionError = validateEnvDataDescriptions(envData);
    // A changed lifetime that can't be kept: a missing date, or a deletion date that passed.
    const lifetimeError = [...changedLifetimes]
      .filter((name) => name in envData)
      .map((name) => {
        const problem = lifetimeChoiceProblem(lifetimes[name] ?? NO_LIFETIME);
        return problem ? `${name}: ${problem}` : null;
      })
      .find(Boolean);
    if (descriptionError || lifetimeError) {
      const message = (descriptionError ?? lifetimeError)!;
      setError(message);
      toast.error("Check environment variables", message);
      setSuccess(false);
      return;
    }

    setIsSaving(true);
    setError(null);
    setSuccess(false);

    try {
      // The variables added or changed: their description and value, and the lifetime of those whose lifetime
      // changed (the others keep theirs). Untouched variables aren't sent.
      const body = Object.fromEntries(
        Object.entries(envData)
          .filter(([name]) => edited.has(name) || changedLifetimes.has(name))
          .map(([name, env]) => [
            name,
            {
              description: env.description,
              secret: env.secret !== false,
              // A hidden value is the saved one, which the server keeps when the change names no value.
              ...(env.hidden ? {} : { value: env.value }),
              ...(changedLifetimes.has(name) ? lifetimeChoiceFields(lifetimes[name] ?? NO_LIFETIME) : {}),
            },
          ]),
      );
      if (Object.keys(body).length > 0) {
        await client.updateEnv({
          params: { projectId },
          body,
        });
      }
      const removedNames = [...initialNames].filter((name) => !(name in envData));
      if (removedNames.length > 0) {
        await client.deleteEnv({ params: { projectId }, body: { names: removedNames } });
      }

      setSuccess(true);
      toast("Environment variables saved");
      setHasChanges(false);
      await fetchData();
    } catch (err) {
      const message = apiErrorMessage(err, "Failed to save environment settings");
      setError(message);
      toast.error("Could not save environment variables", message);
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) return <LoadingState label="Loading environment variables…" />;

  const variableEntries = Object.entries(envData).sort(([firstName], [secondName]) => firstName.localeCompare(secondName));

  const saveControls = (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-xs text-muted-foreground" role="status">
        {isSaving
          ? "Saving all changes…"
          : hasChanges
            ? "Unsaved changes"
            : success
              ? "All changes saved"
              : "Changes apply to every branch and session."}
      </p>
      <Button type="button" onClick={handleSave} disabled={isSaving || !hasChanges} className="min-h-11">
        {isSaving ? <Loader2 className="animate-spin" /> : <Save />}
        {isSaving ? "Saving…" : "Save all changes"}
      </Button>
    </div>
  );

  return (
    <fieldset aria-label="Environment variables" disabled={isSaving} className="min-w-0 space-y-4">
      {success && !hasChanges ? (
        <p role="status" className="text-sm text-muted-foreground">
          All changes saved
        </p>
      ) : null}

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/20 bg-destructive/10 p-3 text-sm text-destructive [overflow-wrap:anywhere]"
        >
          {error}
        </div>
      )}

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs text-muted-foreground">
              {variableEntries.length} {variableEntries.length === 1 ? "variable" : "variables"} configured
            </p>
          </div>
          {!addVarForm && variableEntries.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" className="min-h-11" onClick={() => openAddVariableForm(false)}>
                <Plus />
                Add variable
              </Button>
              <Button variant="default" size="sm" className="min-h-11" onClick={() => openAddVariableForm(true)}>
                <Plus />
                Add secret
              </Button>
            </div>
          )}
        </div>

        {addVarForm && (
          <form
            className="min-w-0 space-y-4 rounded-lg border bg-muted/20 p-3 sm:p-4"
            onSubmit={(event) => {
              event.preventDefault();
              handleAddVariable();
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") closeAddVariableForm();
            }}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold">{addVarForm.secret ? "Add secret" : "Add variable"}</h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Enter its details and value now, then save all changes when you are done.
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                className="size-11 shrink-0"
                onClick={closeAddVariableForm}
                aria-label="Cancel adding variable"
              >
                <X />
              </Button>
            </div>

            <div className="space-y-2">
              <Label id="new-env-type-label">Type</Label>
              <div role="radiogroup" aria-labelledby="new-env-type-label" className="grid grid-cols-2 gap-2 sm:max-w-sm">
                <Button
                  type="button"
                  role="radio"
                  aria-checked={addVarForm.secret}
                  variant={addVarForm.secret ? "secondary" : "outline"}
                  className="min-h-11 justify-start gap-2"
                  onClick={() => setAddVarForm({ ...addVarForm, secret: true })}
                >
                  <KeyRound aria-hidden className="size-4 shrink-0" />
                  Secret
                </Button>
                <Button
                  type="button"
                  role="radio"
                  aria-checked={!addVarForm.secret}
                  variant={!addVarForm.secret ? "secondary" : "outline"}
                  className="min-h-11 justify-start gap-2"
                  onClick={() => setAddVarForm({ ...addVarForm, secret: false })}
                >
                  <Variable aria-hidden className="size-4 shrink-0" />
                  Variable
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                {addVarForm.secret
                  ? "Hidden in Settings and masked as [redacted] in shell output and search."
                  : "Visible in Settings, otti, and shell output (not masked)."}
              </p>
            </div>

            <div className="grid min-w-0 gap-4 md:grid-cols-2 [&>div]:min-w-0">
              <div className="space-y-2">
                <Label htmlFor="new-env-name">Name</Label>
                <Input
                  id="new-env-name"
                  placeholder="VARIABLE_NAME"
                  value={addVarForm.name}
                  onChange={(event) => setAddVarForm({ ...addVarForm, name: event.target.value })}
                  className="min-h-11 min-w-0 font-mono text-base md:text-sm"
                  autoFocus
                  autoComplete="off"
                  spellCheck={false}
                />
                <p className="text-xs text-muted-foreground">Names are converted to uppercase with underscores.</p>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="new-env-value">Value</Label>
                  <span className="text-xs text-muted-foreground">Optional</span>
                </div>
                {addVarForm.secret ? (
                  <SecretValueField
                    id="new-env-value"
                    value={addVarForm.value}
                    visible={isAddValueVisible}
                    onChange={(value) => setAddVarForm({ ...addVarForm, value })}
                    onToggleVisibility={() => setIsAddValueVisible((visible) => !visible)}
                    placeholder="Enter a secret value"
                  />
                ) : (
                  <Input
                    id="new-env-value"
                    type="text"
                    value={addVarForm.value}
                    onChange={(event) => setAddVarForm({ ...addVarForm, value: event.target.value })}
                    placeholder="Enter a value"
                    autoComplete="off"
                    spellCheck={false}
                    className="min-h-11 min-w-0 font-mono text-base md:text-sm"
                  />
                )}
                <p className="text-xs text-muted-foreground">Leave blank to declare it without a value.</p>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="new-env-description">Description</Label>
              <Textarea
                id="new-env-description"
                placeholder="What is this variable for, and where can someone get its value?"
                value={addVarForm.description}
                onChange={(event) => setAddVarForm({ ...addVarForm, description: event.target.value })}
                className="min-h-16 resize-y text-base md:text-sm"
              />
            </div>

            <LifetimeField value={addVarForm.lifetime} onChange={(lifetime) => setAddVarForm({ ...addVarForm, lifetime })} />

            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" className="min-h-11" onClick={closeAddVariableForm}>
                Cancel
              </Button>
              <Button type="submit" size="sm" className="min-h-11" disabled={!addVarForm.name.trim() || !addVarForm.description.trim()}>
                <Plus />
                {addVarForm.secret ? "Add secret" : "Add variable"}
              </Button>
            </div>
          </form>
        )}

        {variableEntries.length > 0 ? (
          <div className="overflow-hidden rounded-lg border">
            {variableEntries.map(([varName, config]) => {
              const isSecret = config.secret !== false;
              const isVisible = visibleFields[varName] ?? false;
              const isExpanded = expandedVariables[varName] ?? false;
              const lifetime = lifetimes[varName] ?? NO_LIFETIME;
              // The saved lifetime, or the one chosen and not saved yet.
              const chip = changedLifetimes.has(varName) ? lifetimeChoiceFields(lifetime) : config;

              return (
                <Collapsible
                  key={varName}
                  open={isExpanded}
                  onOpenChange={(open) => setExpandedVariables((prev) => ({ ...prev, [varName]: open }))}
                  className="border-b last:border-b-0"
                >
                  <div className="flex items-stretch">
                    <CollapsibleTrigger asChild>
                      <button
                        type="button"
                        className="flex min-h-11 min-w-0 flex-1 items-center gap-2 px-3 py-3 text-left outline-none transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 [&[data-state=open]_.env-chevron]:rotate-180"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              title={varName}
                              className={`min-w-0 font-mono text-sm font-medium ${isExpanded ? "[overflow-wrap:anywhere]" : "truncate"}`}
                            >
                              {varName}
                            </span>
                            <Badge variant="outline">{isSecret ? "Secret" : "Variable"}</Badge>
                            <Badge
                              variant="secondary"
                              className={
                                config.value === null && !config.hidden
                                  ? "bg-amber-500/10 text-amber-700 dark:text-amber-400"
                                  : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                              }
                            >
                              {config.value === null && !config.hidden ? "Unset" : "Set"}
                            </Badge>
                            <LifetimeChip state={chip} />
                          </div>
                          <p className="mt-1 truncate text-xs text-muted-foreground">
                            {!isSecret && config.value ? (
                              <>
                                <span className="mr-2 font-mono text-foreground">{config.value}</span>
                                {config.description}
                              </>
                            ) : (
                              config.description
                            )}
                          </p>
                        </div>
                        <ChevronDown className="env-chevron h-4 w-4 shrink-0 text-muted-foreground transition-transform" />
                      </button>
                    </CollapsibleTrigger>
                    <div className="flex items-center border-l px-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => removeVariable(varName)}
                        className="size-11 text-muted-foreground hover:text-destructive"
                        aria-label={`Remove ${varName}`}
                        title="Remove variable"
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  </div>

                  <CollapsibleContent>
                    <div className="grid min-w-0 gap-4 border-t bg-muted/20 p-3 sm:p-4 md:grid-cols-2 [&>div]:min-w-0">
                      <div className="space-y-2 md:col-span-2">
                        <Label id={`${varName}-type-label`}>Type</Label>
                        <div role="radiogroup" aria-labelledby={`${varName}-type-label`} className="grid grid-cols-2 gap-2 sm:max-w-sm">
                          <Button
                            type="button"
                            role="radio"
                            aria-checked={isSecret}
                            variant={isSecret ? "secondary" : "outline"}
                            className="min-h-11 justify-start gap-2"
                            onClick={() => updateSecret(varName, true)}
                          >
                            <KeyRound aria-hidden className="size-4 shrink-0" />
                            Secret
                          </Button>
                          <Button
                            type="button"
                            role="radio"
                            aria-checked={!isSecret}
                            variant={!isSecret ? "secondary" : "outline"}
                            className="min-h-11 justify-start gap-2"
                            onClick={() => updateSecret(varName, false)}
                          >
                            <Variable aria-hidden className="size-4 shrink-0" />
                            Variable
                          </Button>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {isSecret
                            ? "Hidden in Settings and masked as [redacted] in shell output and search."
                            : "Visible in Settings, otti, and shell output (not masked)."}
                        </p>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor={`${varName}-description`}>Description</Label>
                        <Textarea
                          id={`${varName}-description`}
                          value={config.description}
                          onChange={(event) => updateDescription(varName, event.target.value)}
                          placeholder="What is this variable for, and where can someone get its value?"
                          className="min-h-20 resize-y bg-background text-base md:text-sm"
                        />
                      </div>
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Label htmlFor={`${varName}-value`}>Value</Label>
                          <span className="flex items-center gap-1 text-xs text-muted-foreground">
                            {isSecret ? (
                              <>
                                <KeyRound className="h-3 w-3" /> Masked in shell output
                              </>
                            ) : (
                              <>
                                <Variable className="h-3 w-3" /> Visible in shell output
                              </>
                            )}
                          </span>
                        </div>
                        {/* A secret's field, and one whose saved value is still hidden (a secret made a plain variable). */}
                        {isSecret || config.hidden ? (
                          <SecretValueField
                            id={`${varName}-value`}
                            value={config.value || ""}
                            visible={isVisible && !config.hidden}
                            onChange={(value) => updateValue(varName, value)}
                            onToggleVisibility={() => (config.hidden ? void reveal(varName) : toggleVisibility(varName))}
                            placeholder={
                              revealing === varName
                                ? "Loading the saved value…"
                                : config.hidden
                                  ? "Saved value hidden"
                                  : "Enter a value"
                            }
                            copyable={!config.hidden}
                            disabled={revealing === varName}
                          />
                        ) : (
                          <div className="flex min-w-0 items-center gap-2">
                            <Input
                              id={`${varName}-value`}
                              type="text"
                              value={config.value || ""}
                              onChange={(event) => updateValue(varName, event.target.value)}
                              placeholder="Enter a value"
                              autoComplete="off"
                              spellCheck={false}
                              className="min-h-11 min-w-0 flex-1 bg-background font-mono text-base md:text-sm"
                            />
                            <CopyButton
                              text={config.value || ""}
                              variant="outline"
                              size="sm"
                              className="min-h-11 shrink-0"
                              label="Copy"
                              copiedLabel="Copied"
                              title="Copy value"
                              copiedTitle="Value copied"
                              disabled={!config.value}
                            />
                          </div>
                        )}
                        <p className="text-xs text-muted-foreground">Clear the field to leave this variable unset.</p>
                      </div>
                      <LifetimeField
                        className="md:col-span-2"
                        value={lifetime}
                        onChange={(next) => updateLifetime(varName, next)}
                        deadline={!changedLifetimes.has(varName) && config.ttl ? config.deleteAfter : null}
                      />
                    </div>
                  </CollapsibleContent>
                </Collapsible>
              );
            })}
          </div>
        ) : !addVarForm ? (
          <div className="flex flex-col items-center rounded-lg border border-dashed px-6 py-8 text-center">
            <KeyRound className="mb-3 h-5 w-5 text-muted-foreground" />
            <p className="text-sm font-medium">No environment variables yet</p>
            <p className="mt-1 max-w-sm text-xs text-muted-foreground">
              Add project-wide configuration or secrets for every branch and session.
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <Button variant="outline" size="sm" onClick={() => openAddVariableForm(false)} className="min-h-11">
                <Plus />
                Add variable
              </Button>
              <Button variant="default" size="sm" onClick={() => openAddVariableForm(true)} className="min-h-11">
                <Plus />
                Add secret
              </Button>
            </div>
          </div>
        ) : null}
      </div>
      {hasChanges && <div className="sticky bottom-3 z-10 rounded-lg border bg-background p-3 shadow-md">{saveControls}</div>}
    </fieldset>
  );
}
