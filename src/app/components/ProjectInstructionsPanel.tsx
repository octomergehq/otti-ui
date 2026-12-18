/**
 * A project's Settings → Instructions: its private AGENTS.md, which
 * every conversation in the project receives, on every branch, beside the
 * account's and the repository's AGENTS.md. It lives in the account workspace
 * outside every checkout, keyed by the project's ID
 * (`$OTTI_ROOT/project-instructions/<project ID>/AGENTS.md`), so it is never
 * committed and a rename leaves it in place; deleting the project deletes it.
 * The card is the account AGENTS.md's (AgentsFileCard): the same editor,
 * conflict checks and Delete.
 */
import { AgentsFileCard } from "@/app/settings/agents-file-card";
import { MoreDetails } from "@/app/settings/settings-ui";
import { projectInstructionsDirectory } from "../../../shared/project-instructions";

export function ProjectInstructionsPanel({ project }: { project: { id: string; slug: string } }) {
  return (
    <div className="space-y-3">
      <AgentsFileCard
        scope={{ type: "project-private", projectId: project.id }}
        root={projectInstructionsDirectory(project.id)}
        texts={{
          name: "Private AGENTS.md",
          missing: `No private AGENTS.md yet. Create one for what the agents of ${project.slug} need but its repository must not hold, such as where its private deployment material lives.`,
          deleteTitle: `Delete the private AGENTS.md of ${project.slug}?`,
          receivers: "This project's agents",
          deleted: "This project's agents receive no private instructions from their next model request.",
        }}
      />
      <MoreDetails summary="What private means">
        <p>
          Private from the repository, not secret: the file is in your account&apos;s workspace, outside every checkout, so it is never committed or pushed. It
          reaches every conversation in this project, on every branch, as part of the system prompt, and teammates who read a conversation you share with them
          see that prompt. Keep secrets in environment variables and refer to them by name.
        </p>
        <p>Your other projects don&apos;t receive it, and neither does a teammate&apos;s own project of the same repository.</p>
      </MoreDetails>
      <MoreDetails summary="When agents see changes">
        <p>
          Edits apply to the next model request of every conversation in this project, including the next step of a running agent. A request already in flight
          keeps its instructions; the session&apos;s system prompt shows what an agent received. Agents change this file only when you ask them to.
        </p>
        <p>Renaming the project keeps the file; deleting the project deletes it.</p>
      </MoreDetails>
    </div>
  );
}
