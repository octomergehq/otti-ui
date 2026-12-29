import { useState } from "react";
import { useNavigate } from "@richie-router/react";
import { ArrowRight, Loader2, Plus } from "lucide-react";
import { api } from "@/api/client";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useAccount } from "@/app/account-scope";
import { PlanLinkText } from "@/app/billing/ComposerStorageNotice";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { suggestProjectSlugFromPath } from "@/app/project-creation-workflow";
import { repositoryViewQueryKey } from "@/app/components/SshRemoteSetup";
import { continuing, importReadyOf, importStateOf } from "@/app/components/ssh-remote-helpers";
import { useImportProgressText } from "@/app/components/use-import-progress";
import { HttpsRemoteFields, HttpsRemoteSetup, useHttpsRemoteDraft } from "@/app/components/HttpsRemoteSetup";
import { useAddRemoteProject, type AddedProject } from "../add-remote-project";
import type { SourceProps } from "../registry";
import { PRODUCT_NAME } from "@/app/product-name";

/** A project from an HTTPS remote on any git host, the `https` provider's
 * new-project source. r5d checks access with the credentials in the request and imports the repository at once when it
 * can read it; otherwise its setup stays on this page, where Import repository follows a Check access that reads it,
 * with Retry import when the import fails or stops. An Add project whose answer was lost goes on with the
 * project it made (`useAddRemoteProject`). */
export function HttpsNewProjectSource({ takenSlugs, slugProblem, disabled }: SourceProps) {
  const { team } = useAccount();
  const navigate = useNavigate();
  const draft = useHttpsRemoteDraft();
  const [slugInput, setSlugInput] = useState<{ remote: string; value: string } | null>(null);
  const [created, setCreated] = useState<AddedProject | null>(null);
  const adding = useAddRemoteProject(setCreated);
  const remote = draft.remote && !draft.problem ? draft.remote : null;
  const remoteKey = remote ? `${remote.host}:${remote.port}/${remote.path}` : "";
  const suggestedSlug = remote ? suggestProjectSlugFromPath(remote.path, remote.host.split(".")[0] ?? "", takenSlugs) : "";
  // The name being created, or whose answer was lost: the request checks access and imports before it answers, and
  // meanwhile the project list already holds the new project, which must neither rename the suggestion nor read as a
  // taken name.
  const held = remote ? adding.held(draft.url) : null;
  const slug = adding.busy && held ? held.slug : slugInput && slugInput.remote === remoteKey ? slugInput.value : (held?.slug ?? suggestedSlug);
  const problem = remote && held?.slug.toLowerCase() !== slug.trim().toLowerCase() ? slugProblem(slug) : null;
  const createdView = api.getProjectRepoConnection.useQuery({
    queryKey: repositoryViewQueryKey(created?.id ?? ""),
    queryData: { params: { projectId: created?.id ?? "" } },
    enabled: Boolean(created),
  });
  // While the request checks access and imports, where its import is.
  const importStep = useImportProgressText({ slug: held?.slug, remoteUrl: held?.url, enabled: adding.busy && Boolean(held) });

  const submit = () => {
    if (!draft.ready || adding.busy || disabled || problem) return;
    void adding.add(slug, draft.input());
  };

  if (created) {
    const view = createdView.data?.payload ?? null;
    const state = importStateOf(view);
    const branchName = view?.connection?.defaultBranch ?? "main";
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm">
            <span className="font-medium">
              Project <span className="font-mono">{created.slug}</span> added.
            </span>{" "}
            <span className="text-muted-foreground">
              {state === "connected"
                ? "Its remote is connected."
                : state === "running"
                  ? "Its repository is being imported."
                  : state === "failed"
                    ? "Its repository's import failed: retry it below."
                    : state === "interrupted"
                      ? "Its repository's import stopped before it finished: retry it below."
                      : importReadyOf(view)
                        ? `${PRODUCT_NAME} can read its repository: import it below.`
                        : "Set up its remote below: once Check access can read the repository, import it."}
            </span>
          </p>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setCreated(null);
              setSlugInput(null);
              adding.reset();
              draft.reset();
            }}
          >
            <Plus className="h-4 w-4" />
            Add another project
          </Button>
        </div>
        <div className="rounded-lg border bg-background p-4">
          <HttpsRemoteSetup projectId={created.id} />
        </div>
        {state === "connected" ? (
          <Button type="button" onClick={() => void navigate({ to: APP_ROUTE_PATHS.branchCode, params: { projectId: created.id, branchName } })}>
            <ArrowRight className="h-4 w-4" />
            Open project
          </Button>
        ) : (
          <p className="text-xs text-muted-foreground">
            You can leave this page: the project waits in the sidebar, and its settings show this setup until its remote is connected.
          </p>
        )}
      </div>
    );
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <HttpsRemoteFields draft={draft} idPrefix="new-project" disabled={adding.busy} />
      {remote ? (
        <div className="grid gap-2">
          <label className="text-xs font-medium text-muted-foreground" htmlFor="https-project-slug">
            Project name
          </label>
          <input
            id="https-project-slug"
            type="text"
            value={slug}
            onChange={(event) => setSlugInput({ remote: remoteKey, value: event.target.value })}
            placeholder={suggestedSlug}
            disabled={adding.busy}
            className="w-full rounded-md border bg-background px-3 py-2 text-sm font-mono"
          />
          <p className={cn("text-xs", problem ? "text-destructive" : "text-muted-foreground")}>
            {problem ?? `How you refer to this project in ${PRODUCT_NAME}: @${slug.trim()}/<branch>. It must be unique among ${team ? `${team.name}'s` : "your"} projects.`}
          </p>
        </div>
      ) : null}
      {adding.error ? (
        <p role="alert" className="text-sm text-destructive">
          <PlanLinkText text={adding.error} />
        </p>
      ) : null}
      <div className="space-y-2">
        <Button type="submit" disabled={!draft.ready || adding.busy || disabled || Boolean(problem)}>
          {adding.busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}
          {adding.busy ? "Adding the project and reading the repository…" : "Add project"}
        </Button>
        {adding.busy && importStep ? (
          <p role="status" className="text-xs text-muted-foreground">
            Importing repository: {continuing(importStep)}
          </p>
        ) : null}
        {remote ? (
          <p className="text-xs text-muted-foreground">
            {PRODUCT_NAME} checks access with these credentials right away and imports the repository if it can read it. If it can't, it says why
            here and in the project's settings, where you can replace the credentials, check access again and import the repository.
          </p>
        ) : null}
      </div>
    </form>
  );
}
