/**
 * Rename a connection without its full form. Unlike the Bedrock form's Save,
 * which always checks the connection, a rename sends no model request.
 */
import { useId, useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { api } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { clearDialogErrors, toast } from "@/components/ui/toast";
import { CONNECTION_NAME_MAX_LENGTH } from "../../../../shared/model-catalog";
import { ResponsiveSheet, TOUCH_BUTTON } from "../settings-ui";
import { connectionKindLabel, type EditableEntry, type SavedConnection } from "./connections";

export function RenameConnectionSheet({ entry, onClose, onSaved }: { entry: EditableEntry; onClose: () => void; onSaved: (saved: SavedConnection) => void }) {
  const formId = useId();
  const [name, setName] = useState(entry.connection.name);
  const rename = api.renameAiProviderConnection.useMutation();
  const trimmed = name.trim();
  const canSave = !!trimmed && trimmed !== entry.connection.name && !rename.isPending;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canSave) return;
    clearDialogErrors();
    try {
      await rename.mutateAsync({ params: { provider: entry.type, connectionId: entry.connection.id }, body: { name: trimmed } });
      onSaved({ provider: entry.type, connectionId: entry.connection.id, name: trimmed, created: false });
    } catch (error) {
      toast.error(`Could not rename ${entry.connection.name}`, apiErrorMessage(error, "Failed to rename connection"));
    }
  };

  return (
    <ResponsiveSheet
      open
      onOpenChange={(open) => !open && onClose()}
      dismissible={!rename.isPending}
      title={`Rename ${entry.connection.name}`}
      description={connectionKindLabel(entry)}
      footer={
        <>
          <Button type="button" variant="outline" className={TOUCH_BUTTON} disabled={rename.isPending} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} className={TOUCH_BUTTON} disabled={!canSave}>
            {rename.isPending ? <Loader2 className="animate-spin" /> : null}
            Save
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="space-y-1.5">
        <Label htmlFor={`${formId}-name`}>Name</Label>
        <Input
          id={`${formId}-name`}
          autoComplete="off"
          maxLength={CONNECTION_NAME_MAX_LENGTH}
          value={name}
          aria-invalid={!trimmed || undefined}
          aria-describedby={!trimmed ? `${formId}-error` : undefined}
          onChange={(event) => setName(event.target.value)}
        />
        {!trimmed ? (
          <p id={`${formId}-error`} className="text-xs text-destructive">
            Enter a name.
          </p>
        ) : null}
      </form>
    </ResponsiveSheet>
  );
}
