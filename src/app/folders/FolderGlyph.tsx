/** A folder's picture: a folder, open while the folder is, in its color, or its emoji. */
import { Folder, FolderOpen } from "lucide-react";
import { cn } from "@/lib/utils";
import { ProjectTile } from "@/app/sidebar/ProjectTile";
import { ROW_ICON } from "@/app/sidebar/row-parts";
import { ICON_COLORS, type IconColor } from "../../../shared/project-icon";
import type { FolderIcon } from "../../../shared/sidebar-folders";

/** A project's tile is white on its color; a folder is a line in it, which takes a lighter shade on the dark theme. Each
 * reaches 3:1 on the list's background. */
const LINES: Record<IconColor, string> = {
  teal: "text-teal-600 dark:text-teal-400",
  violet: "text-violet-600 dark:text-violet-400",
  orange: "text-orange-600 dark:text-orange-400",
  blue: "text-blue-600 dark:text-blue-400",
  pink: "text-pink-600 dark:text-pink-400",
  slate: "text-slate-500 dark:text-slate-400",
  green: "text-lime-700 dark:text-lime-400",
  purple: "text-fuchsia-600 dark:text-fuchsia-400",
  sky: "text-sky-600 dark:text-sky-400",
  red: "text-red-600 dark:text-red-400",
};

/** 16 px in a menu, 40 px where it is chosen, and as wide as a project's 14 px tile in the list. */
export function FolderGlyph({ icon, color, open = false, size = 16, className }: { icon?: FolderIcon | null; color: IconColor | null; open?: boolean; size?: 14 | 16 | 40; className?: string }) {
  // An emoji stands alone, or on the color chosen for it, as a project's does.
  if (icon?.emoji) return <ProjectTile icon={{ text: icon.emoji, color: ICON_COLORS.find((known) => known === icon.color) ?? null }} size={size} />;
  const Glyph = open ? FolderOpen : Folder;
  return <Glyph aria-hidden="true" strokeWidth={size === 40 ? 1.75 : undefined} className={cn("shrink-0", size === 40 ? "size-10 p-0.5" : size === 14 ? ROW_ICON : "size-4", LINES[color ?? "slate"], className)} />;
}
