import { Loader2 } from "lucide-react";
import { api, queryClient } from "@/api/client";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { ErrorState, LoadingState, SettingsSection, TOUCH_BUTTON } from "@/app/settings/settings-ui";

type Worker = { label: string; live: boolean; description?: string | null };

/** A worker's description, shortened for a select option. */
const optionDescription = (description: string | null | undefined) =>
  !description ? "" : ` — ${description.length > 60 ? `${description.slice(0, 59)}…` : description}`;

/** An account preference only: it never moves existing conversations. The
 * select marks the default, so the section does not repeat it. */
export function DefaultWorkerSetting({ workers, workersLoading, workersError }: {
  workers: Worker[];
  workersLoading: boolean;
  workersError: boolean;
}) {
  const settings = api.getSettings.useQuery({ queryKey: ["getSettings"], queryData: {} });
  const update = api.updateSettings.useMutation();
  const current = settings.data?.payload.defaultWorkerLabel ?? null;
  const currentWorker = current === null ? undefined : workers.find(worker => worker.label === current);
  const unavailable = current !== null && !currentWorker;
  const settingsUnavailable = settings.isError || !settings.data;
  const save = (defaultWorkerLabel: string | null) => {
    update.mutate({ body: { defaultWorkerLabel } }, {
      onSuccess: (response) => {
        queryClient.setQueryData(["getSettings"], response);
        void queryClient.invalidateQueries({ queryKey: ["getSettings"] });
        toast(defaultWorkerLabel ? `Default worker set to ${defaultWorkerLabel}` : "Default worker cleared");
      },
      onError: () => toast.error("Could not save the default worker", "Please try again."),
    });
  };

  return (
    <SettingsSection
      id="default-worker"
      title="Default worker"
      description="New conversations, including issue implementations, start on this worker unless you choose another; existing ones keep theirs."
      docs={{ page: "get-started/add-worker", anchor: "choose-a-default-worker" }}
    >
      {settings.isError ? (
        <ErrorState message="Could not load the default worker." onRetry={() => void settings.refetch()} />
      ) : settings.isLoading ? (
        <LoadingState label="Loading default worker…" />
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <select
              id="default-worker-select"
              aria-label="Default worker"
              className="h-11 min-w-0 max-w-full flex-1 rounded-md border bg-background px-3 text-sm sm:flex-none md:h-9"
              value={current ?? ""}
              disabled={settingsUnavailable || workersLoading || workersError || update.isPending}
              onChange={event => save(event.target.value || null)}
            >
              <option value="">No default worker</option>
              {unavailable && <option value={current!} disabled>{current} — unavailable (default)</option>}
              {workers.map(worker => <option key={worker.label} value={worker.label}>
                {worker.label}{worker.live ? "" : " — offline"}{current === worker.label ? " (default)" : ""}{optionDescription(worker.description)}
              </option>)}
            </select>
            {update.isPending ? <Loader2 role="status" aria-label="Saving default worker" className="size-4 animate-spin text-muted-foreground" /> : null}
            {current && (
              <Button type="button" variant="outline" size="sm" className={TOUCH_BUTTON} disabled={settingsUnavailable || update.isPending} onClick={() => save(null)}>
                Clear default
              </Button>
            )}
          </div>
          {current && (unavailable || (currentWorker && !currentWorker.live)) && !workersLoading && !workersError ? (
            <p className="text-xs text-amber-700 dark:text-amber-300">
              {current} is {unavailable ? "unavailable" : "offline"}: choose a connected worker to continue.
            </p>
          ) : null}
        </div>
      )}
    </SettingsSection>
  );
}
