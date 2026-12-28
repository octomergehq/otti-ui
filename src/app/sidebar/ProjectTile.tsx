/**
 * A project's icon as the app draws it (project-icons.ts): letters in white on its colour, or an emoji, on the colour its
 * owner chose for it or on none.
 */
import { CircleDashed } from "lucide-react";
import { cn } from "@/lib/utils";
import { isEmoji } from "../../../shared/project-icon";
import { ICON_COLOR_LOOKS, type Icon } from "./project-icons";
import { ROW_ICON } from "./row-parts";

/** 16 px beside a project's name, 14 px in the list, as wide as its other icons look, 40 px where it is chosen. An emoji is
 * drawn a fifth wider than its font size: alone it is as wide as a tile, on a colour it leaves a margin. */
const SIZES = {
  14: { box: "size-3.5 rounded-[4px]", letters: "text-[7px]", emoji: "text-[8.5px]", alone: "text-[11.5px]" },
  16: { box: "size-4 rounded-[4px]", letters: "text-[8px]", emoji: "text-[10px]", alone: "text-[13.5px]" },
  40: { box: "size-10 rounded-[10px]", letters: "text-[17px]", emoji: "text-[24px]", alone: "text-[33px]" },
} as const;

export function ProjectTile({ icon, size = 16 }: { icon: Icon; size?: keyof typeof SIZES }) {
  const { box, letters, emoji, alone } = SIZES[size];
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex shrink-0 items-center justify-center leading-none",
        box,
        !icon.color ? alone : cn("overflow-clip", isEmoji(icon.text) ? emoji : cn("font-bold tracking-[-0.02em] text-white", letters)),
      )}
      style={icon.color ? { backgroundColor: ICON_COLOR_LOOKS[icon.color].hex } : undefined}
    >
      {icon.text}
    </span>
  );
}

/** The chats without a project. */
export function NoProjectTile() {
  return <CircleDashed className={cn(ROW_ICON, "shrink-0 text-muted-foreground")} aria-hidden="true" />;
}
