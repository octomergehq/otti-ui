/**
 * Rename an agent host: the label chats and this page show for the computer,
 * a worker label's characters (letters, digits, dots, hyphens, underscores).
 */
import { useId, useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { WORKER_LABEL_PATTERN } from "@ricsam/r5d-api/credential-scopes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { clearDialogErrors, toast } from "@/components/ui/toast";
import type { AgentHostView } from "../../../../shared/agent-hosts";
import { ResponsiveSheet, TOUCH_BUTTON } from "../settings-ui";
import { agentHostsErrorMessage, patchAgentHost, storeAgentHost } from "./agent-hosts-api";
import { platformText } from "./agent-names";

function labelProblem(label: string, others: readonly AgentHostView[]): string | null {
  if (!label) return "Enter a label, such as my-laptop.";
  if (!WORKER_LABEL_PATTERN.test(label)) return "Use letters, digits, dots, underscores and hyphens, starting with a letter or digit, at most 63 characters.";
  if (others.some((host) => host.label.toLowerCase() === label.toLowerCase())) return `Another computer is called ${label}.`;
  return null;
}

export function RenameHostSheet({ host, hosts, onClose }: { host: AgentHostView; hosts: readonly AgentHostView[]; onClose: () => void }) {
  const formId = useId();
  const [label, setLabel] = useState(host.label);
  const [saving, setSaving] = useState(false);
  const trimmed = label.trim();
  const problem = labelProblem(
    trimmed,
    hosts.filter((other) => other.id !== host.id),
  );
  const canSave = !problem && trimmed !== host.label && !saving;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canSave) return;
    clearDialogErrors();
    setSaving(true);
    try {
      const saved = await patchAgentHost(host.id, { label: trimmed });
      onClose();
      toast(`Renamed ${host.label} to ${saved.label}`);
      await storeAgentHost(saved);
    } catch (error) {
      toast.error(`Could not rename ${host.label}`, agentHostsErrorMessage(error, "The label wasn't saved."));
      setSaving(false);
    }
  };

  return (
    <ResponsiveSheet
      open
      onOpenChange={(open) => !open && onClose()}
      dismissible={!saving}
      title={`Rename ${host.label}`}
      description={host.platform ? `An agent host, ${platformText(host.platform)}.` : "An agent host."}
      footer={
        <>
          <Button type="button" variant="outline" className={TOUCH_BUTTON} disabled={saving} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} className={TOUCH_BUTTON} disabled={!canSave}>
            {saving ? <Loader2 className="animate-spin" /> : null}
            Save
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="space-y-1.5">
        <Label htmlFor={`${formId}-label`}>Label</Label>
        <Input
          id={`${formId}-label`}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          className="font-mono"
          value={label}
          aria-invalid={(problem !== null && trimmed !== host.label) || undefined}
          aria-describedby={`${formId}-hint`}
          onChange={(event) => setLabel(event.target.value)}
        />
        <p id={`${formId}-hint`} className={problem && trimmed !== host.label ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
          {problem && trimmed !== host.label ? problem : "How chats and this page name the computer."}
        </p>
      </form>
    </ResponsiveSheet>
  );
}
