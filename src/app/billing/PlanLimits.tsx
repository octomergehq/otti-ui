/**
 * A plan's limits as its card lists them, every one of them: Free's, an individual plan's, or what each member gets on
 * the Team plan, with what a team shares. They come from the billing view, the installation's defaults resolved. How many
 * agents run at once is no plan's limit: the picker says it once, for every plan.
 */
import { Archive, Bot, FolderGit2, FolderTree, GitBranch, HardDrive, Share2, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { PlanLimitsView } from "../../../shared/billing";
import { formatWorkspaceBytes, formatWorkspaceFiles, FREE_TEAM_SHARED_SESSIONS } from "../../../shared/billing-plans";

function Limit({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <li className="flex min-w-0 items-start gap-2.5">
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <span>{children}</span>
    </li>
  );
}

export function PlanLimits({ limits, member = false, className }: { limits: PlanLimitsView; member?: boolean; className?: string }) {
  return (
    <ul className={cn("space-y-2 text-sm", className)}>
      {/* What a team shares is the team's, whatever plan its members have of their own. */}
      {member ? <Limit icon={Share2}>Any number of shared chats, and whole branches and projects</Limit> : null}
      <Limit icon={HardDrive}>
        {member ? "Each member's storage" : "Storage"}: {formatWorkspaceBytes(limits.workspaceBytes)} for {member ? "their" : "your"} workspace and chats
      </Limit>
      <Limit icon={FolderTree}>
        {member ? "Each member's workspace" : "Workspace"}: {formatWorkspaceFiles(limits.workspaceFiles)}
      </Limit>
      <Limit icon={FolderGit2}>Projects: {limits.projects === null ? "no limit" : limits.projects.toLocaleString("en-US")}</Limit>
      <Limit icon={GitBranch}>Project history: {formatWorkspaceBytes(limits.projectHistoryBytes)} per project</Limit>
      <Limit icon={Archive}>Archived branches: {formatWorkspaceBytes(limits.archiveBytes)}</Limit>
      {limits.maxWaitingRuns === null ? null : <Limit icon={Bot}>Agents waiting to start: {limits.maxWaitingRuns.toLocaleString("en-US")}</Limit>}
      {member ? null : <Limit icon={Share2}>A team shares up to {FREE_TEAM_SHARED_SESSIONS} chats at a time</Limit>}
    </ul>
  );
}
