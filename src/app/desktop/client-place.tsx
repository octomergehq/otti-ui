/**
 * Where this computer's worker, remote and coding agents run, in an app for Windows on a computer with WSL: in Windows
 * itself, or in one of the person's Linux distributions. What starts them for the first time shows the choice, and
 * Settings → This computer changes it later, while they are stopped.
 */
import { useEffect, useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { wslName } from "@/app/settings/machines/client-info";
import { desktop, desktopErrorText, type LocalClientKind, type LocalClientStatus } from "./bridge";
import { applyStatus, clientBusy, clientRuns, refreshClients } from "./clients";
import { useDesktopCapability, useLocalClient } from "./state";

/** What people call a place: Windows, or a distribution. */
export const placeName = (wsl: string | null): string => (wsl === null ? "Windows" : wslName(wsl));

/** A select's value is a word: one that no distribution has. */
const WINDOWS = "windows itself";

/** The choice for `kinds`, whose place `status` tells; null where there is none. */
export function ClientPlaceSelect({ kinds, status, disabled = false, small = false, label, className }: { kinds: LocalClientKind[]; status: LocalClientStatus | null; disabled?: boolean; small?: boolean; label: string; className?: string }) {
  const [choosing, setChoosing] = useState(false);
  const place = status?.place;
  if (!place) return null;
  const choose = async (wsl: string | null) => {
    if (!desktop) return;
    setChoosing(true);
    try {
      for (const changed of await desktop.chooseClientPlace(kinds, wsl)) applyStatus(changed);
    } catch (error) {
      toast.error("Couldn't change where it runs", desktopErrorText(error));
    } finally {
      setChoosing(false);
    }
  };
  // One that was removed since is named until the person chooses another.
  const names = [null, ...new Set([...place.choices, ...(place.wsl === null ? [] : [place.wsl])])];
  return (
    <Select value={place.wsl ?? WINDOWS} disabled={disabled || choosing} onValueChange={(value) => void choose(value === WINDOWS ? null : value)}>
      <SelectTrigger size="sm" aria-label={label} className={cn("text-foreground", small && "h-7 px-2 py-1 text-xs", className)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent position="popper" align="start">
        {names.map((wsl) => (
          <SelectItem key={wsl ?? WINDOWS} value={wsl ?? WINDOWS} className={cn(small && "text-xs")}>
            {placeName(wsl)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const idle = (status: LocalClientStatus | null): boolean => !clientBusy(status) && !clientRuns(status);

/** The command for a terminal of a distribution as PowerShell takes it. It runs in the person's own shell as in a terminal
 * there, which knows their whole PATH: what is in quotes, `$SHELL` too, is for that Linux. */
export const commandInWsl = (wsl: string, command: string): string => `wsl -d ${wsl} -- exec '$SHELL' -ilc '${command.replaceAll("'", "''")}'`;

/** Whether the worker was never started here, and could run in WSL. */
export const placeToChoose = (worker: LocalClientStatus | null): boolean => !!worker?.place && idle(worker) && (worker.folder ? !worker.folder.used : worker.version === null);

/** The choice beside what starts the worker for the first time. The coding agents go along with it until they have a place
 * of their own: they were started here too, or run. */
export function FirstPlaceSelect({ small = false, className }: { small?: boolean; className?: string }) {
  const worker = useLocalClient("worker"), connect = useLocalClient("connect");
  const possible = useDesktopCapability("wsl");
  // Whoever installs a Linux meanwhile comes back to this window.
  useEffect(() => {
    if (!possible) return;
    window.addEventListener("focus", refreshClients);
    return () => window.removeEventListener("focus", refreshClients);
  }, [possible]);
  if (!placeToChoose(worker)) return null;
  const together = !!connect?.place && idle(connect) && connect.version === null;
  return <ClientPlaceSelect kinds={together ? ["worker", "connect"] : ["worker"]} status={worker} small={small} label="Where your agents work" className={className} />;
}
