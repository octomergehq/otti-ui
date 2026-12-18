/**
 * The account's workers as the Worker step shows them: the list
 * of them with their state, and what the product found on the worker a round
 * of the step connects: its system, shell and version, and the tools agents'
 * commands find there as the worker
 * reports them (git, Node.js, Bun and whether Docker works, as Settings →
 * Workers lists them), with what Docker's state means for agents.
 */
import { useId } from "react";
import { Cpu, Package, Terminal, Wrench } from "lucide-react";
import { StatusBadge } from "@/app/settings/settings-ui";
import { formatHostInfo, hostInfoString, shortVersion, workerCommandNames, WorkerToolsList } from "@/app/settings/machines/client-info";
import { workerStatus } from "@/app/settings/machines/worker-parts";
import { PRODUCT_NAME } from "@/app/product-name";
import { observedLiveness, type ResourceLiveness } from "../../../../../shared/external-freshness";
import type { AccountWorker } from "../../onboarding-state";
import { FoundList, StatusDot, SubHeading, type DotTone } from "../../onboarding-ui";

export function livenessDot(liveness: ResourceLiveness): DotTone {
  return liveness === "connected" ? "ok" : liveness === "stale" ? "warn" : "muted";
}

/** What the product found on a connected worker: its host, shell, version and tools. */
export function workerFound(worker: AccountWorker, now: number) {
  const shell = worker.identity?.shell?.path;
  const version = worker.identity?.packageVersion ?? worker.runningWorkerVersion;
  return [
    { icon: Cpu, term: "System", value: formatHostInfo(worker.hostInfo) },
    ...(shell ? [{ icon: Terminal, term: "Shell", value: <code className="font-mono">{shell}</code> }] : []),
    ...(version ? [{ icon: Package, term: "Version", value: `${workerCommandNames(worker).worker} ${shortVersion(version)}` }] : []),
    { icon: Wrench, term: "Tools", value: <WorkerToolsList tools={worker.identity?.tools} now={now} platform={hostInfoString(worker.hostInfo, "platform")} /> },
  ];
}

/** What Docker's state on a connected worker means for its agents, and how to change it; null while its tools are unknown. */
export function dockerMeaning(worker: AccountWorker): string | null {
  const docker = worker.identity?.tools?.docker;
  if (!docker) return null;
  if (docker.state === "usable") return "Agents on this worker can build and run containers.";
  if (docker.state === "unusable") {
    const fix = docker.reason === "permission" ? "add the worker's user to the docker group" : docker.reason === "not_running" ? "start Docker" : "check Docker on that machine";
    return `Agents on this worker can't use Docker yet: ${fix}, then restart the worker, which checks again when it starts.`;
  }
  const mac = hostInfoString(worker.hostInfo, "platform") === "darwin";
  return `Agents on this worker can't build or run containers. To let them, install ${mac ? "Docker Desktop or OrbStack" : "Docker"}, then restart the worker.`;
}

/** The account's workers and their state, above the steps. */
export function WorkersList({ workers, now }: { workers: AccountWorker[]; now: number }) {
  const id = useId();
  if (!workers.length) return null;
  return (
    <section aria-labelledby={`${id}-workers`} className="min-w-0 space-y-2">
      <SubHeading id={`${id}-workers`}>Your workers</SubHeading>
      <ul aria-labelledby={`${id}-workers`} className="min-w-0 divide-y overflow-hidden rounded-lg border bg-card">
        {workers.map((worker) => {
          const liveness = observedLiveness(worker, now);
          const status = workerStatus(worker, liveness);
          return (
            <li key={worker.id} className="flex min-w-0 items-center gap-3 px-3 py-2.5">
              <StatusDot tone={livenessDot(liveness)} />
              <span className="min-w-0 flex-1">
                <span className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-medium">
                  <span className="min-w-0 truncate font-mono">{worker.label}</span>
                  <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
                </span>
                <span className="block truncate text-xs text-muted-foreground">{[worker.description, formatHostInfo(worker.hostInfo)].filter(Boolean).join(" · ")}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** What the product found on the worker the step just connected, in the card that says it connected (AddWorker.tsx). */
export function WorkerFound({ worker, now }: { worker: AccountWorker; now: number }) {
  const docker = dockerMeaning(worker);
  return (
    <div className="min-w-0 space-y-2 text-xs leading-normal text-muted-foreground">
      <p>What {PRODUCT_NAME} found:</p>
      <FoundList items={workerFound(worker, now)} />
      {docker ? <p>{docker}</p> : null}
    </div>
  );
}
