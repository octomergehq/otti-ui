import { useId, useState } from "react";
import { FolderPlus, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PlanLinkText } from "@/app/billing/ComposerStorageNotice";
import { suggestProjectSlugFromPath } from "@/app/project-creation-workflow";
import { SshRemoteFields, useSshRemoteDraft } from "@/app/components/SshRemoteSetup";
import { STEP_BUTTON } from "@/app/onboarding/onboarding-ui";
import { useAddRemoteProject } from "../add-remote-project";
import type { OnboardingSourceProps } from "../registry";

/**
 * The `ssh` provider's source in the setup checklist's Project step: a project from an SSH remote on any git host, added
 * as the new-project page adds one (an attempt whose answer was lost going on with the project it made). The step then
 * shows its remote's setup.
 */
export function SshOnboardingSource({ takenSlugs, slugProblem, busy, onCreated }: OnboardingSourceProps) {
  const fieldId = useId();
  const draft = useSshRemoteDraft();
  const [slugInput, setSlugInput] = useState<{ remote: string; value: string } | null>(null);
  const adding = useAddRemoteProject(onCreated);
  const remote = draft.ready ? draft.remote : null;
  const remoteKey = remote ? `${remote.host}:${remote.port}/${remote.path}` : "";
  const suggested = remote ? suggestProjectSlugFromPath(remote.path, remote.host.split(".")[0] ?? "", takenSlugs) : "";
  // An attempt that runs, or whose answer was lost, keeps its name, which isn't taken by the project it made.
  const held = remote ? adding.held(draft.url) : null;
  const slug = adding.busy && held ? held.slug : slugInput && slugInput.remote === remoteKey ? slugInput.value : (held?.slug ?? suggested);
  const problem = remote && held?.slug.toLowerCase() !== slug.trim().toLowerCase() ? slugProblem(slug) : null;

  const ready = !!remote && !problem && !adding.busy && !busy;
  const add = () => {
    if (ready) void adding.add(slug, { type: "ssh", url: draft.url, key: draft.key });
  };

  return (
    <form
      className="min-w-0 space-y-4"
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
            aria-describedby={problem ? `${fieldId}-slug-problem` : undefined}
            onChange={(event) => setSlugInput({ remote: remoteKey, value: event.target.value })}
          />
          {problem ? (
            <p id={`${fieldId}-slug-problem`} className="text-xs text-destructive">
              {problem}
            </p>
          ) : null}
        </div>
      ) : null}
      {adding.error ? (
        <p role="alert" className="text-sm text-destructive">
          <PlanLinkText text={adding.error} />
        </p>
      ) : null}
      <Button type="submit" className={STEP_BUTTON} disabled={!ready}>
        {adding.busy ? <Loader2 aria-hidden className="animate-spin" /> : <FolderPlus aria-hidden />}
        Create project
      </Button>
    </form>
  );
}
