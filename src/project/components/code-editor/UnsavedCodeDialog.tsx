import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { codeFileName, displayCodePath } from "./code-file";

/**
 * Closing the Code panel while files have unsaved edits: save them, discard
 * them, or keep editing. Agents see an edit only once it is saved.
 */
export function UnsavedCodeDialog({ paths, open, onKeepEditing, onDiscard, onSave }: { paths: readonly string[]; open: boolean; onKeepEditing: () => void; onDiscard: () => void; onSave: () => Promise<void> }) {
  const [saving, setSaving] = useState(false);
  const single = paths.length === 1 ? codeFileName(paths[0]!) : null;
  return (
    <AlertDialog open={open} onOpenChange={(next) => !next && !saving && onKeepEditing()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{single ? `Save your changes to ${single}?` : `Save your changes to ${paths.length} files?`}</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-2 text-sm text-muted-foreground">
              <p>Agents and the branch's workers only see your edits once they are saved.</p>
              {!single && (
                <ul className="max-h-32 list-disc space-y-0.5 overflow-auto pl-5 font-mono text-xs">
                  {paths.map((path) => (
                    <li key={path}>{displayCodePath(path)}</li>
                  ))}
                </ul>
              )}
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={saving}>Keep editing</AlertDialogCancel>
          <Button type="button" variant="outline" disabled={saving} onClick={onDiscard}>
            Discard
          </Button>
          <Button
            type="button"
            disabled={saving}
            onClick={async () => {
              setSaving(true);
              try {
                await onSave();
              } finally {
                setSaving(false);
              }
            }}
          >
            {saving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
            {saving ? "Saving…" : single ? "Save" : "Save all"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
