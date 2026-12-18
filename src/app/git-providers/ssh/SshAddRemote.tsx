import { useEffect, useState } from "react";
import { KeyRound, Loader2 } from "lucide-react";
import { client } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { TOUCH_BUTTON } from "@/app/settings/settings-ui";
import { SshRemoteFields, useSshRemoteDraft } from "@/app/components/SshRemoteSetup";
import { replacedRemoteNotice } from "../add-remote-project";
import type { AddRemoteProps } from "../registry";

/** The `ssh` provider's way to add a remote to a project without one: its URL and key. Its setup (the key,
 * the host key, Check access, then Import repository) follows in the project's remote panel. With `replace`, the remote replaces the
 * project's remote being set up (ReplaceRemote.tsx). */
export function SshAddRemote({ projectId, onConnected, onError, disabled, disabledReason, initialUrl, replace }: AddRemoteProps) {
  const draft = useSshRemoteDraft();
  const { setUrl } = draft;
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (initialUrl) setUrl(initialUrl);
  }, [initialUrl, setUrl]);

  const connect = async () => {
    if (!draft.ready || busy || disabled) return;
    setBusy(true);
    try {
      const { payload } = await client.connectProjectRepository({
        params: { projectId },
        body: { remote: { type: "ssh", url: draft.url.trim(), key: draft.key }, ...(replace ? { replace: true } : {}) },
      });
      // The remote's setup shows what is left to connect it.
      onConnected(replace ? replacedRemoteNotice(payload.replaced, "Finish connecting the SSH remote in its setup.") : undefined);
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
      <SshRemoteFields draft={draft} idPrefix={replace ? `${projectId}-replace` : "project-settings"} disabled={busy} />
      <Button type="submit" disabled={!draft.ready || busy || disabled} title={disabledReason} className={cn(TOUCH_BUTTON, "w-full")}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
        {replace ? "Use this SSH remote" : "Add remote"}
      </Button>
    </form>
  );
}
