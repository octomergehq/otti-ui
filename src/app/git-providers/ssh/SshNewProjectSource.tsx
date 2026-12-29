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
import { repositoryViewQueryKey, SshRemoteFields, SshRemoteSetup, useSshRemoteDraft } from "@/app/components/SshRemoteSetup";
import { importReadyOf, importStateOf } from "@/app/components/ssh-remote-helpers";
import { useAddRemoteProject, type AddedProject } from "../add-remote-project";
import type { SourceProps } from "../registry";
import { PRODUCT_NAME } from "@/app/product-name";

/** A project from an SSH remote on any git host, the `ssh` provider's new-project source. Its setup stays on
 * this page: the key and host key, Check access, then Import repository once the check reads the repository, with
 * Retry import when the import fails or stops. An Add project whose answer was lost goes on with the project it
 * made (`useAddRemoteProject`). */
export function SshNewProjectSource({ takenSlugs, slugProblem, disabled }: SourceProps) {
  const { team } = useAccount();
  const navigate = useNavigate();
  const draft = useSshRemoteDraft();
  const [slugInput, setSlugInput] = useState<{ remote: string; value: string } | null>(null);
  const [created, setCreated] = useState<AddedProject | null>(null);
  const adding = useAddRemoteProject(setCreated);
  const remote = draft.ready ? draft.remote : null;
  const remoteKey = remote ? `${remote.host}:${remote.port}/${remote.path}` : "";
  const suggestedSlug = remote ? suggestProjectSlugFromPath(remote.path, remote.host.split(".")[0] ?? "", takenSlugs) : "";
  // The name of an attempt that runs or whose answer was lost: the project it made may be in the list already, and
  // must neither rename the suggestion nor read as a taken name.
  const held = remote ? adding.held(draft.url) : null;
  const slug = adding.busy && held ? held.slug : slugInput && slugInput.remote === remoteKey ? slugInput.value : (held?.slug ?? suggestedSlug);
  const problem = remote && held?.slug.toLowerCase() !== slug.trim().toLowerCase() ? slugProblem(slug) : null;
  const createdView = api.getProjectRepoConnection.useQuery({
    queryKey: repositoryViewQueryKey(created?.id ?? ""),
    queryData: { params: { projectId: created?.id ?? "" } },
    enabled: Boolean(created),
  });

  const submit = () => {
    if (!remote || adding.busy || disabled || problem) return;
    void adding.add(slug, { type: "ssh", url: draft.url, key: draft.key });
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
              draft.setUrl("");
            }}
          >
            <Plus className="h-4 w-4" />
            Add another project
          </Button>
        </div>
        <div className="rounded-lg border bg-background p-4">
          <SshRemoteSetup projectId={created.id} />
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
      <SshRemoteFields draft={draft} idPrefix="new-project" disabled={adding.busy} />
      {remote ? (
        <div className="grid gap-2">
          <label className="text-xs font-medium text-muted-foreground" htmlFor="ssh-project-slug">
            Project name
          </label>
          <input
            id="ssh-project-slug"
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
        <Button type="submit" disabled={!remote || adding.busy || disabled || Boolean(problem)}>
          {adding.busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}
          Add project
        </Button>
        {remote ? (
          <p className="text-xs text-muted-foreground">
            {draft.key === "account"
              ? "Next: confirm the host key if asked, check access, then import the repository."
              : `Next: ${PRODUCT_NAME} shows the deploy key's public key for you to add to the repository, and the host key to confirm. Then check access, and import the repository once ${PRODUCT_NAME} can read it.`}
          </p>
        ) : null}
      </div>
    </form>
  );
}
