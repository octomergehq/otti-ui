/**
 * Change icon… of a project: its color, and letters or an emoji, each automatic until chosen. An emoji has no color behind
 * it until one is chosen, so there the first choice reads None. The icon shows as it would look while it is chosen; Save
 * icon keeps it for every device of the owner's. Only they see it.
 */
import { useMemo, useState } from "react";
import { api, queryClient } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { IconForm } from "@/app/components/IconForm";
import { automaticIconText, projectIcons, type IconProject } from "@/app/sidebar/project-icons";
import { ProjectTile } from "@/app/sidebar/ProjectTile";
import { ICON_COLORS, iconText, type IconColor } from "../../../shared/project-icon";

export function ProjectIconDialog({ projectId, label, onClose }: { projectId: string; label: string; onClose: () => void }) {
  const projectsQuery = api.getProjects.useQuery({ queryKey: ["getProjects"], queryData: {} });
  const projects = useMemo(() => (projectsQuery.data?.status === 200 ? (projectsQuery.data.payload as IconProject[]) : []), [projectsQuery.data]);
  const project = projects.find((candidate) => candidate.id === projectId);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Change icon</DialogTitle>
          <DialogDescription className="sr-only">The color, and the letters or the emoji, that stand for {label}</DialogDescription>
        </DialogHeader>
        {project ? <ProjectIconForm key={project.id} project={project} projects={projects} label={label} onClose={onClose} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function ProjectIconForm({ project, projects, label, onClose }: { project: IconProject; projects: readonly IconProject[]; label: string; onClose: () => void }) {
  const [color, setColor] = useState<IconColor | null>(() => ICON_COLORS.find((known) => known === project.icon?.color) ?? null);
  const [text, setText] = useState(project.icon?.text ?? "");
  const update = api.updateProject.useMutation();
  const [error, setError] = useState<string | null>(null);
  const chosenText = iconText(text);
  const icon = { ...(color ? { color } : {}), ...(chosenText ? { text: chosenText } : {}) };
  const shown = projectIcons(projects.map((other) => (other.id === project.id ? { ...other, icon } : other))).get(project.id)!;

  const save = async () => {
    setError(null);
    try {
      await update.mutateAsync({ params: { id: project.id }, body: { icon: color || chosenText ? icon : null } });
      await queryClient.invalidateQueries({ queryKey: ["getProjects"] });
      onClose();
    } catch (cause) {
      setError(apiErrorMessage(cause, "Could not save the icon. Try again."));
    }
  };

  return (
    <IconForm
      name={label}
      preview={<ProjectTile icon={shown} size={40} />}
      color={color}
      onColor={setColor}
      field="Letters or emoji"
      text={text}
      onText={setText}
      placeholder={automaticIconText(project)}
      wrong={text.trim() && chosenText === null ? "Use one or two letters, or one emoji." : null}
      error={error}
      saving={update.isPending}
      onSave={() => void save()}
      onCancel={onClose}
    />
  );
}
