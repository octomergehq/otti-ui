/**
 * Settings → Instructions: the account AGENTS.md, as an AgentsFileCard
 * (its first lines, a full-screen editor, Delete after a confirmation),
 * and the way to the skills. A project's private AGENTS.md is in that
 * project's Settings → Instructions.
 */
import { Link } from "@richie-router/react";
import { BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { AgentsFileCard } from "../agents-file-card";
import { MoreDetails, SettingsPage, SettingsSection, TOUCH_BUTTON } from "../settings-ui";

const SCOPE = { type: "account" } as const;

export function InstructionsPage() {
  return (
    <SettingsPage
      title="Instructions"
      description="Preferences and working instructions for all your agents, including the agents they start. Use credential names here, never values."
      docs={{ page: "platform/agent-instructions-and-skills" }}
    >
      <SettingsSection title="Account AGENTS.md" description="Project instructions add context; the request in a chat takes precedence when they conflict.">
        <AgentsFileCard
          scope={SCOPE}
          root=""
          texts={{
            name: "Account AGENTS.md",
            missing: "No account AGENTS.md yet. Create one to give every agent the same preferences.",
            deleteTitle: "Delete your account AGENTS.md?",
            receivers: "Agents",
            deleted: "Agents receive no account instructions from their next model request.",
          }}
        />
        <MoreDetails summary="When agents see changes">
          <p>
            Edits apply to the next model request, including the next step of a running agent. A request already in flight keeps its instructions; the session's
            system prompt shows what an agent received.
          </p>
          <p>Each project can also have a private AGENTS.md, for what its agents need but its repository must not hold: find it in the project's Settings → Instructions.</p>
        </MoreDetails>
      </SettingsSection>
      <SettingsSection
        title="Skills"
        description="Reusable procedures agents discover when a task calls for them."
        docs={{ page: "platform/agent-instructions-and-skills", anchor: "create-a-skill" }}
      >
        <Button asChild variant="outline" className={TOUCH_BUTTON}>
          <Link to={APP_ROUTE_PATHS.skills}>
            <BookOpen className="size-4" />
            Open Skills
          </Link>
        </Button>
      </SettingsSection>
    </SettingsPage>
  );
}
