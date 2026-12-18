import { useEffect, useId, useRef, useState } from "react";
import { KeyRound, Loader2 } from "lucide-react";
import { api } from "@/api/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { useWorkspaceRemediation } from "@/app/workspace-remediation";
import { isValidProjectSlug, suggestProjectSlugFromPath } from "@/app/project-creation-workflow";
import { repositoryViewQueryKey, SshRemoteFields, SshRemoteSetup, useSshRemoteDraft } from "@/app/components/SshRemoteSetup";
import { STEP_BUTTON } from "@/app/onboarding/onboarding-ui";
import { useAddRemoteProject } from "../add-remote-project";
import type { ReadySourceProps } from "../registry";
import { PRODUCT_NAME } from "@/app/product-name";

/**
 * The `ssh` provider's source in the setup checklist's Ready step: an SSH remote on any git host as the task's
 * project, added here as the new-project page adds one (an attempt whose answer was lost going on with the project it
 * made), then its remote set up (a deploy key or the account key, and the host key) until a Check access reads the
 * repository and the user imports it (Import repository), with Retry import when the import fails or stops. Once its
 * remote is connected, it is one of the account's projects (`onReady`).
 */
export function SshReadySource({ takenSlugs, projectId, busy, onCreated, onReady }: ReadySourceProps) {
  const fieldId = useId();
  const draft = useSshRemoteDraft();
  const { canonicalMutationsDisabled, disabledReason } = useWorkspaceRemediation();
  const [slugInput, setSlugInput] = useState<{ remote: string; value: string } | null>(null);
  const adding = useAddRemoteProject((project) => onCreated(project.id));
  const remote = draft.ready ? draft.remote : null;
  const remoteKey = remote ? `${remote.host}:${remote.port}/${remote.path}` : "";
  const suggested = remote ? suggestProjectSlugFromPath(remote.path, remote.host.split(".")[0] ?? "", takenSlugs) : "";
  // An attempt that runs, or whose answer was lost, keeps its name, which isn't taken by the project it made.
  const held = remote ? adding.held(draft.url) : null;
  const slug = adding.busy && held ? held.slug : slugInput && slugInput.remote === remoteKey ? slugInput.value : (held?.slug ?? suggested);
  const problem = !remote
    ? null
    : !slug.trim()
      ? "Choose a project name."
      : !isValidProjectSlug(slug.trim())
        ? "Letters, digits, dots, hyphens and underscores only, starting with a letter or digit."
        : held?.slug.toLowerCase() !== slug.trim().toLowerCase() && takenSlugs.some((taken) => taken.toLowerCase() === slug.trim().toLowerCase())
          ? "You already have a project with this name."
          : null;
  const connection = api.getProjectRepoConnection.useQuery({
    queryKey: repositoryViewQueryKey(projectId ?? ""),
    queryData: { params: { projectId: projectId ?? "" } },
    enabled: !!projectId,
    refetchInterval: (query) => (query.state.data?.status === 200 && query.state.data.payload.connection?.status === "active" ? false : 3000),
  });
  const active = connection.data?.status === 200 && connection.data.payload.connection?.status === "active";
  const readyRef = useRef(false);
  useEffect(() => {
    if (!projectId || !active || readyRef.current) return;
    readyRef.current = true;
    onReady(projectId);
  }, [active, onReady, projectId]);

  const add = () => {
    if (!remote || problem || adding.busy || busy || canonicalMutationsDisabled) return;
    void adding.add(slug, { type: "ssh", url: draft.url, key: draft.key });
  };

  if (projectId)
    return (
      <div className="min-w-0 space-y-3">
        <p className="text-sm text-muted-foreground">
          {active
            ? "Its remote is connected: the task starts on its default branch."
            : `Connect its remote: once ${PRODUCT_NAME} can read the repository, import it, and the task can start.`}
        </p>
        <div className="min-w-0 rounded-lg border bg-background p-3 sm:p-4">
          <SshRemoteSetup projectId={projectId} />
        </div>
      </div>
    );
  return (
    <form
      className="min-w-0 space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        add();
      }}
    >
      <SshRemoteFields draft={draft} idPrefix={`${fieldId}-ssh`} disabled={adding.busy || busy} />
      {remote ? (
        <div className="min-w-0 space-y-1.5 sm:max-w-sm">
          <Label htmlFor={`${fieldId}-slug`}>Project name</Label>
          <Input
            id={`${fieldId}-slug`}
            value={slug}
            disabled={adding.busy || busy}
            autoComplete="off"
            spellCheck={false}
            className="font-mono"
            aria-invalid={problem ? true : undefined}
            aria-describedby={`${fieldId}-slug-note`}
            onChange={(event) => setSlugInput({ remote: remoteKey, value: event.target.value })}
          />
          <p id={`${fieldId}-slug-note`} className={cn("text-xs", problem ? "text-destructive" : "text-muted-foreground")}>
            {problem ?? `How you refer to this project in ${PRODUCT_NAME}.`}
          </p>
        </div>
      ) : null}
      {adding.error ? (
        <p role="alert" className="text-sm text-destructive">
          {adding.error}
        </p>
      ) : null}
      <Button type="submit" variant="outline" className={STEP_BUTTON} disabled={!remote || !!problem || adding.busy || busy || canonicalMutationsDisabled} title={canonicalMutationsDisabled ? disabledReason : undefined}>
        {adding.busy ? <Loader2 aria-hidden className="animate-spin" /> : <KeyRound aria-hidden />}
        Add the project
      </Button>
    </form>
  );
}
