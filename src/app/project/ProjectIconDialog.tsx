/**
 * Change icon… of a project: its color, and letters or an emoji, each automatic until chosen. An emoji has no color behind
 * it until one is chosen, so there the first choice reads None. The icon shows as it would look while it is chosen; Save
 * icon keeps it for every device of the owner's. Only they see it.
 */
import { useId, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { api, queryClient } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { ICON_COLOR_LOOKS, automaticIconText, projectIcons, type IconProject } from "@/app/sidebar/project-icons";
import { ProjectTile } from "@/app/sidebar/ProjectTile";
import { ICON_COLORS, ICON_TEXT_MAX_LENGTH, iconText, isEmoji, type IconColor } from "../../../shared/project-icon";

/** A start, for a keyboard without emoji: the field takes any. */
const EMOJI: ReadonlyArray<readonly [emoji: string, name: string]> = [
  ["🚀", "Rocket"], ["🌐", "Globe"], ["📱", "Phone"], ["💻", "Laptop"], ["🤖", "Robot"], ["🧠", "Brain"], ["⚙️", "Gear"], ["🛠️", "Tools"],
  ["🧪", "Test tube"], ["📦", "Package"], ["🗄️", "File cabinet"], ["🔒", "Lock"], ["🔑", "Key"], ["📈", "Chart"], ["💳", "Card"], ["🛒", "Cart"],
  ["💬", "Speech bubble"], ["📧", "Email"], ["📅", "Calendar"], ["📝", "Note"], ["📚", "Books"], ["🎨", "Palette"], ["🎬", "Film"], ["🎵", "Music"],
  ["🎮", "Game"], ["🎯", "Target"], ["🏃", "Runner"], ["🏠", "House"], ["🌱", "Seedling"], ["🐙", "Octopus"], ["⭐", "Star"], ["❤️", "Heart"],
];

const CHOICE = "cursor-pointer outline-none transition-shadow has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-background";
const CHOSEN = "ring-2 ring-foreground ring-offset-2 ring-offset-background";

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
        {project ? <IconForm key={project.id} project={project} projects={projects} label={label} onClose={onClose} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function IconForm({ project, projects, label, onClose }: { project: IconProject; projects: readonly IconProject[]; label: string; onClose: () => void }) {
  const ids = { colors: useId(), text: useId(), error: useId() };
  const [color, setColor] = useState<IconColor | null>(() => ICON_COLORS.find((known) => known === project.icon?.color) ?? null);
  const [text, setText] = useState(project.icon?.text ?? "");
  const update = api.updateProject.useMutation();
  const [error, setError] = useState<string | null>(null);
  const chosenText = iconText(text);
  const wrong = !!text.trim() && chosenText === null;
  const icon = { ...(color ? { color } : {}), ...(chosenText ? { text: chosenText } : {}) };
  const shown = projectIcons(projects.map((other) => (other.id === project.id ? { ...other, icon } : other))).get(project.id)!;

  const save = async () => {
    if (wrong || update.isPending) return;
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
    <form
      className="flex min-w-0 flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <div className="flex min-w-0 items-center gap-3">
        <ProjectTile icon={shown} size={40} />
        <span className="min-w-0 truncate text-sm font-medium">{label}</span>
      </div>
      <div className="flex flex-col gap-2">
        <span id={ids.colors} className="text-sm font-medium">
          Color
        </span>
        <div role="radiogroup" aria-labelledby={ids.colors} className="flex flex-col items-start gap-2.5">
          <label className={cn(CHOICE, "flex h-7 items-center rounded-md border border-border px-2.5 text-xs max-md:h-10 max-md:px-3.5 max-md:text-sm", color === null && CHOSEN)}>
            <input type="radio" name={ids.colors} checked={color === null} onChange={() => setColor(null)} className="sr-only" />
            {chosenText && isEmoji(chosenText) ? "None" : "Automatic"}
          </label>
          <div className="grid grid-cols-[repeat(10,1.625rem)] gap-2 max-md:grid-cols-[repeat(5,2.5rem)] max-md:gap-3">
            {ICON_COLORS.map((option) => (
              <label key={option} title={ICON_COLOR_LOOKS[option].label} className={cn(CHOICE, "relative aspect-square rounded-md", color === option && CHOSEN)} style={{ backgroundColor: ICON_COLOR_LOOKS[option].hex }}>
                <input type="radio" name={ids.colors} aria-label={ICON_COLOR_LOOKS[option].label} checked={color === option} onChange={() => setColor(option)} className="sr-only" />
              </label>
            ))}
          </div>
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <label htmlFor={ids.text} className="text-sm font-medium">
          Letters or emoji
        </label>
        <Input
          id={ids.text}
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={automaticIconText(project)}
          maxLength={ICON_TEXT_MAX_LENGTH}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-invalid={wrong || undefined}
          aria-describedby={wrong ? ids.error : undefined}
          className="w-28"
        />
        {wrong ? (
          <p id={ids.error} role="alert" className="text-xs text-destructive">
            Use one or two letters, or one emoji.
          </p>
        ) : null}
        <div role="group" aria-label="Emoji" className="grid grid-cols-8 gap-1">
          {EMOJI.map(([emoji, name]) => (
            <button
              key={emoji}
              type="button"
              aria-label={name}
              aria-pressed={text === emoji}
              title={name}
              onClick={() => setText(text === emoji ? "" : emoji)}
              className={cn(
                "flex aspect-square cursor-pointer items-center justify-center rounded-md text-lg leading-none transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                text === emoji && "bg-muted ring-1 ring-foreground/40",
              )}
            >
              {emoji}
            </button>
          ))}
        </div>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={wrong || update.isPending}>
          {update.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
          Save icon
        </Button>
      </DialogFooter>
    </form>
  );
}
