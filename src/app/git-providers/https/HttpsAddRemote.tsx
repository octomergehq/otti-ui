import { useEffect, useState } from "react";
import { Globe, Loader2 } from "lucide-react";
import { client } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { TOUCH_BUTTON } from "@/app/settings/settings-ui";
import { HttpsRemoteFields, useHttpsRemoteDraft } from "@/app/components/HttpsRemoteSetup";
import { continuing } from "@/app/components/ssh-remote-helpers";
import { useImportProgressText } from "@/app/components/use-import-progress";
import { replacedRemoteNotice } from "../add-remote-project";
import type { AddRemoteProps } from "../registry";

/** The `https` provider's way to add a remote to a project without one: its URL
 * and credentials. r5d checks access in the request and imports the repository at once when it can read it; the rest
 * of its setup (Check access, then Import repository) follows in the project's remote panel.
 * With `replace`, the remote replaces the project's remote being set up (ReplaceRemote.tsx). */
export function HttpsAddRemote({ projectId, onConnected, onError, disabled, disabledReason, initialUrl, replace }: AddRemoteProps) {
  const draft = useHttpsRemoteDraft();
  const { setUrl } = draft;
  const [busy, setBusy] = useState(false);
  // While the request checks access and imports, where its import is.
  const importStep = useImportProgressText({ projectId, enabled: busy });
  useEffect(() => {
    if (initialUrl) setUrl(initialUrl);
  }, [initialUrl, setUrl]);

  const connect = async () => {
    if (!draft.ready || busy || disabled) return;
    setBusy(true);
    try {
      const { payload } = await client.connectProjectRepository({ params: { projectId }, body: { remote: draft.input(), ...(replace ? { replace: true } : {}) } });
      onConnected(
        replace
          ? replacedRemoteNotice(payload.replaced, "The HTTPS remote's setup shows its access check and whether it is connected.")
          : "The remote was added. Its access check and connection state are below.",
      );
    } catch (cause) {
      onError(apiErrorMessage(cause, "Could not add the remote."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        void connect();
      }}
    >
      <HttpsRemoteFields draft={draft} idPrefix={replace ? `${projectId}-replace` : "project-settings"} disabled={busy} />
      <Button type="submit" disabled={!draft.ready || busy || disabled} title={disabledReason} className={cn(TOUCH_BUTTON, "w-full")}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Globe className="h-4 w-4" />}
        {busy ? "Adding the remote and reading the repository…" : replace ? "Use this HTTPS remote" : "Add remote"}
      </Button>
      {busy && importStep ? (
        <p role="status" className="text-xs text-muted-foreground">
          Importing repository: {continuing(importStep)}
        </p>
      ) : null}
    </form>
  );
}
