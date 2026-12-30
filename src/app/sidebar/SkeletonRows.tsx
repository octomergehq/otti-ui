/**
 * Rows on their way: skeletons in the shape of the rows that will take their places, so what arrives fills
 * them rather than pushing the list down. A project just opened (or its "n more") shows them where its sessions will
 * be, the list and All projects show them while their first answer loads. They pulse in a wave down the rows,
 * and keep still where the user asks for reduced motion; screen readers hear the list's own busy state instead.
 */
import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { Indent, ROW_HEIGHT } from "./row-parts";

/** The names' lengths, as a share of the room a name has, so the bones read as different names. */
const WIDTHS = [62, 46, 74, 54, 38, 68, 50, 58, 42, 70] as const;
/** One bone of a skeleton: the colour of a line of text at rest, a step lighter than the list's hover. */
const BONE = "bg-foreground/[0.07] motion-safe:animate-pulse dark:bg-foreground/[0.1]";
/** Each row pulses a moment after the one above it. */
const wave = (index: number): CSSProperties => ({ animationDelay: `${index * 110}ms` });

export type SkeletonShape = "session" | "project" | "line";

/**
 * `count` skeleton rows at `level` (whole columns of indent): a session's (its icon and its name), a project's in the
 * list (its tile and its name) or a line of All projects (its tile, its name and its age).
 */
export function SkeletonRows({ count, level = 0, shape = "session", offset = 0, className }: { count: number; level?: number; shape?: SkeletonShape; offset?: number; className?: string }) {
  return (
    <div aria-hidden="true" data-skeleton="" className={cn("pointer-events-none select-none", className)}>
      {Array.from({ length: count }, (_, index) => {
        const width = WIDTHS[(index + offset) % WIDTHS.length]!;
        return (
          <div key={index} className={cn("flex min-w-0 items-center", shape === "line" ? "h-8 pl-2.5 touch:h-11 max-md:pl-3" : shape === "project" ? ROW_HEIGHT.project : ROW_HEIGHT.session)}>
            <Indent level={level} />
            <span className={"mr-1.5 flex size-4 shrink-0 items-center justify-center"}>
              <span className={cn(BONE, shape === "session" ? "size-3.5 rounded-full" : shape === "project" ? "size-3.5 rounded-[4px]" : "size-4 rounded-[4px]")} style={wave(index)} />
            </span>
            <span className={cn("flex min-w-0 flex-1 items-center gap-3 pl-0.5", shape === "line" ? "pr-[30px]" : "pr-8")}>
              <span className={cn(BONE, "block h-2 rounded-full", shape === "project" && "h-2.5")} style={{ ...wave(index), width: `${shape === "session" ? width : Math.round(width * 0.7)}%` }} />
              {shape === "line" ? <span className={cn(BONE, "ml-auto block h-1.5 w-6 shrink-0 rounded-full")} style={wave(index)} /> : null}
            </span>
          </div>
        );
      })}
    </div>
  );
}
