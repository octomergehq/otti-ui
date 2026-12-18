import { useEffect, useId, useRef, useState } from "react";
import { Globe, Loader2 } from "lucide-react";
import { api } from "@/api/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { useWorkspaceRemediation } from "@/app/workspace-remediation";
import { isValidProjectSlug, suggestProjectSlugFromPath } from "@/app/project-creation-workflow";
import { repositoryViewQueryKey } from "@/app/components/SshRemoteSetup";
import { continuing } from "@/app/components/ssh-remote-helpers";
import { useImportProgressText } from "@/app/components/use-import-progress";
import { HttpsRemoteFields, HttpsRemoteSetup, useHttpsRemoteDraft } from "@/app/components/HttpsRemoteSetup";
import { STEP_BUTTON } from "@/app/onboarding/onboarding-ui";
import { useAddRemoteProject } from "../add-remote-project";
import type { ReadySourceProps } from "../registry";
import { PRODUCT_NAME } from "@/app/product-name";

/**
 * The `https` provider's source in the setup checklist's Ready step: an HTTPS remote on any git host as the task's
 * project, added here as the new-project page adds one (checked and imported in the request when its credentials
 * read the repository, an attempt whose answer was lost going on with the project it made), then set up until r5d
 * can read and import it, with Retry import when the import fails or stops. Once its remote is connected, it is one
 * of the account's projects (`onReady`).
 */
export function HttpsReadySource({ takenSlugs, projectId, busy, onCreated, onReady }: ReadySourceProps) {
  const fieldId = useId();
  const draft = useHttpsRemoteDraft();
  const { canonicalMutationsDisabled, disabledReason } = useWorkspaceRemediation();
  const [slugInput, setSlugInput] = useState<{ remote: string; value: string } | null>(null);
  const adding = useAddRemoteProject((project) => onCreated(project.id));
  const remote = draft.remote && !draft.problem ? draft.remote : null;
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
  // While the request checks access and imports, where its import is.
  const importStep = useImportProgressText({ slug: held?.slug, remoteUrl: held?.url, enabled: adding.busy && Boolean(held) });
  const readyRef = useRef(false);
  useEffect(() => {
    if (!projectId || !active || readyRef.current) return;
    readyRef.current = true;
    onReady(projectId);
  }, [active, onReady, projectId]);

  const add = () => {
    if (!draft.ready || problem || adding.busy || busy || canonicalMutationsDisabled) return;
    void adding.add(slug, draft.input());
  };

  if (projectId)
    return (
      <div className="min-w-0 space-y-3">
        <p className="text-sm text-muted-foreground">
          {active ? "Its remote is connected: the task starts on its default branch." : `Connect its remote: once ${PRODUCT_NAME} can read the repository, it imports it and the task can start.`}
        </p>
        <div className="min-w-0 rounded-lg border bg-background p-3 sm:p-4">
          <HttpsRemoteSetup projectId={projectId} />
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
      <HttpsRemoteFields draft={draft} idPrefix={`${fieldId}-https`} disabled={adding.busy || busy} />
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
      <Button
        type="submit"
        variant="outline"
        className={STEP_BUTTON}
        disabled={!draft.ready || !!problem || adding.busy || busy || canonicalMutationsDisabled}
        title={canonicalMutationsDisabled ? disabledReason : undefined}
      >
        {adding.busy ? <Loader2 aria-hidden className="animate-spin" /> : <Globe aria-hidden />}
        {adding.busy ? "Adding the project and reading the repository…" : "Add the project"}
      </Button>
      {adding.busy && importStep ? (
        <p role="status" className="text-xs text-muted-foreground">
          Importing repository: {continuing(importStep)}
        </p>
      ) : null}
    </form>
  );
}
