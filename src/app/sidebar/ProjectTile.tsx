/**
 * A project's tile: two letters on a colour of its own, which name the project where its name has no room (a pinned
 * chat, a list without project rows) and set it apart from the next one where it has. Both come from what the project
 * is, so they are the same on every device and nothing stores them.
 */
import { CircleDashed } from "lucide-react";
import { cn } from "@/lib/utils";

/** White text reaches 4.5:1 on each, in both themes, and no two are close. No red: it reads as a failure. */
const COLORS = ["#0f766e", "#6d28d9", "#b45309", "#1d4ed8", "#be185d", "#475569", "#4d7c0f", "#a21caf", "#0369a1"] as const;

/** What a tile is drawn from. `name` is the repository's: a project is often called after its owner and its repository
 * (`acme-api` for `acme/api`), and then the repository's letters tell it apart from the owner's other projects. */
export type TileProject = { id: string; slug: string; name?: string | null };

function colorOf(id: string): string {
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) hash = (hash * 31 + id.charCodeAt(index)) >>> 0;
  return COLORS[hash % COLORS.length]!;
}

/** The first letters of a name's first two words, or the first two letters of its only one. */
export function tileLetters(project: Pick<TileProject, "slug" | "name">): string {
  const repository = project.name?.trim();
  const name = repository && project.slug !== repository && project.slug.endsWith(`-${repository}`) ? repository : project.slug;
  const words = name.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const letters = words.length > 1 ? words.slice(0, 2).map((word) => [...word][0]!) : [...(words[0] ?? "?")].slice(0, 2);
  return letters.join("").toUpperCase();
}

/** 16 px beside a project's name, 14 px on a chat's row, whose card names the project. */
export function ProjectTile({ project, size = 16 }: { project: TileProject; size?: 14 | 16 }) {
  return (
    <span
      aria-hidden="true"
      className={cn("flex shrink-0 items-center justify-center rounded-[4px] font-bold leading-none tracking-[-0.02em] text-white", size === 16 ? "size-4 text-[8px]" : "size-3.5 text-[7px]")}
      style={{ backgroundColor: colorOf(project.id) }}
    >
      {tileLetters(project)}
    </span>
  );
}

/** The chats without a project. */
export function NoProjectTile() {
  return <CircleDashed className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />;
}
