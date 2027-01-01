/**
 * The folder where this computer's worker keeps the projects, with the way to another one, in an app for Windows: its disk
 * may be small, so the pages that start the worker for the first time show it. The person chooses in the app's own dialog,
 * which refuses a folder that can't work; a page never names one.
 */
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { desktop, desktopErrorText, type LocalClientStatus } from "./bridge";
import { applyStatus, clientBusy, clientRuns } from "./clients";

/** Opens the app's dialog for the folder; `choosing` while it is open. */
export function useChooseWorkerFolder() {
  const [choosing, setChoosing] = useState(false);
  const choose = async () => {
    if (!desktop || choosing) return;
    setChoosing(true);
    try {
      applyStatus(await desktop.chooseWorkerFolder());
    } catch (error) {
      toast.error("Couldn't change the folder", desktopErrorText(error));
    } finally {
      setChoosing(false);
    }
  };
  return { choosing, choose };
}

/** The folder that the worker's first start puts the projects in, for the person to change before; null once it started
 * there, and where the app has no such choice: in WSL it is always the same. */
export const folderToChoose = (status: LocalClientStatus | null): string | null =>
  status?.folder && !status.folder.used && !status.place?.wsl && !clientBusy(status) && !clientRuns(status) ? status.folder.path : null;

/** That folder, and Change…, beside what starts the worker; `small`: in a menu or a notice. */
export function WorkerFolderLine({ status, small = false, className }: { status: LocalClientStatus | null; small?: boolean; className?: string }) {
  const { choosing, choose } = useChooseWorkerFolder();
  const folder = folderToChoose(status);
  if (!folder) return null;
  return (
    <span className={cn("flex min-w-0 flex-wrap items-center gap-x-2 text-muted-foreground", small ? "text-[11px] leading-[14px]" : "text-sm", className)}>
      <span className="min-w-0 [overflow-wrap:anywhere]">Your projects go to {folder}</span>
      <Button type="button" variant="link" size="sm" className={cn("h-auto px-0", small && "py-0 text-[11px] leading-[14px]")} disabled={choosing} onClick={() => void choose()}>
        {choosing ? <Loader2 aria-hidden className="animate-spin" /> : null}
        Change…
      </Button>
    </span>
  );
}
