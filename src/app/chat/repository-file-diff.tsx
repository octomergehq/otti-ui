/**
 * A changed file's diff on the Git page (Changes, a commit, Compare) and in the Code panel's compare: Pierre's diff
 * (src/app/pierre/code-diff.tsx) filling its box, split or unified as chosen in any diff header
 * (repository-diff-mode.tsx), unified while the diff is narrower than `SPLIT_MIN_WIDTH`.
 */
import { ScrollingCodeDiff } from "@/app/pierre/code-diff";
import { cn } from "@/lib/utils";
import { useElementWidth } from "@/platform-hooks/use-element-width";
import { SPLIT_MIN_WIDTH, useRepositoryDiffMode } from "./repository-diff-mode";

/** A side of a file's diff as the server sends it: its text, or none where the file is absent on that side. */
export type RepositoryDiffSide = { kind: string; content?: string | null };

/** A side's text for the diff: null where the file is missing (added or deleted). */
export function repositoryDiffText(side: RepositoryDiffSide): string | null {
  return side.kind === "missing" ? null : (side.content ?? "");
}

export function RepositoryFileDiff({
  path,
  original,
  modified,
  snapshotKey,
  className,
}: {
  path: string;
  /** The file's text before and after; null on the side where it is absent. */
  original: string | null;
  modified: string | null;
  /** The snapshot the texts come from: another snapshot (or file) opens the diff anew, at its top. */
  snapshotKey: string;
  className?: string;
}) {
  // Split or unified, as chosen in any diff header.
  const mode = useRepositoryDiffMode();
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const split = mode === "split" && (width === 0 || width >= SPLIT_MIN_WIDTH);
  return (
    <div ref={ref} className={cn("flex min-h-0 min-w-0 flex-col", className)} role="region" aria-label={`Diff for ${path}`}>
      <ScrollingCodeDiff
        key={`${snapshotKey}:${path}`}
        path={path}
        original={original}
        modified={modified}
        diffStyle={split ? "split" : "unified"}
        className="min-h-0 flex-1"
      />
    </div>
  );
}
