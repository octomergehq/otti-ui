/**
 * Use another remote instead: a project's SSH or HTTPS remote
 * that Octomerge hasn't imported (it waits for Import repository, or its import failed), in a project without
 * history, replaced by the repository's remote over the other transport in one step (connectProjectRepository with
 * `replace`): the project never stands without a remote meanwhile, and the old remote's deploy key or token goes with
 * it, as removing it would. Its URL is made of the remote's (`remoteUrlOver`); the other provider's own add form takes
 * the rest (a key, a token). Project settings' Repository and the dialogs that add a repository (a team project's `+`,
 * a launch link's) show it under the remote's setup, which follows the switch.
 */
import { useState } from "react";
import { ArrowLeftRight, X } from "lucide-react";
import { queryClient } from "@/api/client";
import { Button } from "@/components/ui/button";
import { useBackCloses } from "@/app/navigation/use-app-history";
import { useWorkspaceRemediation } from "@/app/workspace-remediation";
import { repositoryViewQueryKey } from "@/app/components/SshRemoteSetup";
import { importStateOf, type ProjectRepositoryView } from "@/app/components/ssh-remote-helpers";
import { remoteLocationOf, remoteUrlOver } from "../../../shared/git-remote-identity";
import { offersProvider, useGitProviders } from "./git-providers";
import { gitProviderPieces } from "./registry";
import { PRODUCT_NAME } from "@/app/product-name";

export function ReplaceRemote({ projectId, view, onReplaced }: { projectId: string; view: ProjectRepositoryView; onReplaced?: (notice?: string) => void }) {
  const providers = useGitProviders();
  const { canonicalMutationsDisabled, disabledReason } = useWorkspaceRemediation();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // What the last switch said, kept here while the remote's setup follows the new remote (a host without a notice
  // line of its own, such as the dialogs, shows it this way).
  const [notice, setNotice] = useState<string | null>(null);
  const connection = view.connection;
  const location = connection ? remoteLocationOf(connection.url) : null;
  const state = importStateOf(view);
  const other = location?.transport === "ssh" ? "https" : location?.transport === "https" ? "ssh" : null;
  const Form = other && offersProvider(providers, other) ? gitProviderPieces(other).AddRemote : undefined;
  const replaceable = !!connection && !!location && !!Form && !view.initialized && (state === "waiting" || state === "failed");
  // On a phone Back is its Cancel too.
  useBackCloses(open && replaceable, () => setOpen(false));
  const noticeLine = notice && !onReplaced ? (
    <p role="status" className="text-xs text-muted-foreground">
      {notice}
    </p>
  ) : null;
  if (!replaceable || !connection || !location || !other || !Form) return noticeLine;

  const host = location.port === (location.transport === "ssh" ? 22 : 443) ? location.host : `${location.host}:${location.port}`;
  const current = location.transport === "ssh" ? "SSH" : "HTTPS";
  const otherName = other === "ssh" ? "SSH" : "HTTPS";
  let initialUrl: string;
  try {
    initialUrl = remoteUrlOver(connection.url, other);
  } catch {
    initialUrl = "";
  }
  // What goes with the remote it replaces, as removing it would delete.
  const goes =
    location.transport === "ssh"
      ? view.ssh?.deployKey
        ? ` ${PRODUCT_NAME} deletes its deploy key: if you added it to the repository, remove it on ${host} too.`
        : ""
      : view.https?.credential?.source === "project"
        ? ` ${PRODUCT_NAME} deletes the access token it keeps for it: revoke it on ${host} if nothing else uses it.`
        : "";

  if (!open)
    return (
      <div className="space-y-1">
        {noticeLine}
        <p className="flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground">
          <span>Can&apos;t reach {host} over {current}?</span>
          <button
            type="button"
            className="inline-flex min-h-11 items-center gap-1 font-medium text-foreground underline-offset-4 hover:underline disabled:opacity-50 md:min-h-0"
            onClick={() => {
              setError(null);
              setOpen(true);
            }}
            disabled={canonicalMutationsDisabled}
            title={disabledReason}
          >
            <ArrowLeftRight aria-hidden className="h-3.5 w-3.5" />
            Use an {otherName} remote instead
          </button>
        </p>
      </div>
    );

  return (
    <section aria-label={`Use an ${otherName} remote instead`} className="space-y-3 rounded-md border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-medium">
          <ArrowLeftRight aria-hidden className="h-4 w-4" />
          Use an {otherName} remote instead
        </p>
        <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
          <X className="h-4 w-4" />
          Cancel
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        It replaces the {current} remote <span className="break-all font-mono">{connection.url}</span> in one step, before anything was imported from it.
        {goes}
      </p>
      <Form
        projectId={projectId}
        initialUrl={initialUrl}
        replace
        disabled={canonicalMutationsDisabled}
        disabledReason={disabledReason}
        onError={setError}
        onConnected={(notice) => {
          setOpen(false);
          setError(null);
          setNotice(notice ?? null);
          onReplaced?.(notice);
          void queryClient.invalidateQueries({ queryKey: repositoryViewQueryKey(projectId) });
          void queryClient.invalidateQueries({ queryKey: ["getProjects"] });
          void queryClient.invalidateQueries({ queryKey: ["getProject"] });
        }}
      />
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </section>
  );
}
