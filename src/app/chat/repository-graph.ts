/**
 * The Git page's merge graph: where each commit of a history sits and
 * which lines run through its row, drawn like the landing page's
 * `git log --graph` panel (src/landing/landing.html, `.glog`).
 *
 * Commits come newest first in topological order (`git log --topo-order`):
 * every commit after its children. Each lane waits for one commit, the next
 * one drawn in it. A commit takes the leftmost lane waiting for it; the other
 * lanes waiting for it (branches that started there) curve into it from
 * above. Its first parent continues its lane; each further parent (a merge)
 * curves into the lane already waiting for that parent, or into a new one.
 *
 * - **Lanes stay put.** A lane keeps its column from its first row to its
 *   last; a lane that ends leaves a gap that a later lane reuses, so lines
 *   run straight and only curve where branches start and merge.
 * - **Branches join at their start** while few lanes are open
 *   (`SEPARATE_LANES`), as on the landing page: two branches from the same
 *   commit keep their own lines down to it. Past that, lanes waiting for the
 *   same commit join at once, as in `git log --graph`, so a busy history
 *   stays narrow: the commit's line continues in the leftmost of them, and
 *   the other curves into it. The first commit's own line (the branch, in
 *   lane 0) therefore never moves.
 * - **A bounded window.** Lines to parents beyond the last row run off its
 *   bottom edge.
 */

export type RepositoryGraphCommit = { hash: string; parents: readonly string[] };

/** A line through one row, between lanes. `pass` runs from the top edge to the
 * bottom edge; `in` from the top edge to the commit; `out` from the commit to
 * the bottom edge. */
export type RepositoryGraphLine = { kind: "pass" | "in" | "out"; from: number; to: number; color: number };

export type RepositoryGraphRow = {
  /** The commit's lane. */
  lane: number;
  color: number;
  /** Two or more parents. */
  merge: boolean;
  lines: RepositoryGraphLine[];
};

export type RepositoryGraphLayout = { rows: RepositoryGraphRow[]; lanes: number };

/** Open lanes below which branches from one commit keep their own lines. */
export const SEPARATE_LANES = 4;
/** Colors 1… cycle; 0 is the first commit's own line (the branch itself). */
export const GRAPH_COLORS = 8;

type Lane = { hash: string; color: number } | null;

export function layoutRepositoryGraph(commits: readonly RepositoryGraphCommit[]): RepositoryGraphLayout {
  let lanes: Lane[] = [];
  let nextColor = 1;
  let width = 0;
  const color = () => {
    const value = nextColor;
    nextColor = (nextColor % GRAPH_COLORS) + 1;
    return value;
  };
  const rows = commits.map((commit, index): RepositoryGraphRow => {
    const before = lanes;
    const waiting = before.flatMap((lane, at) => (lane?.hash === commit.hash ? [at] : []));
    // Free at the top of this row: a lane that ends here is not reused in it.
    const freeAbove = (at: number) => at >= before.length || before[at] === null;
    const next: Lane[] = before.slice();
    const free = () => {
      let at = 0;
      while (next[at] || !freeAbove(at)) at++;
      return at;
    };
    const lane = waiting[0] ?? free();
    const own = waiting.length ? before[lane]!.color : index === 0 ? 0 : color();
    const lines: RepositoryGraphLine[] = [];
    for (const at of waiting) {
      lines.push({ kind: "in", from: at, to: lane, color: before[at]!.color });
      next[at] = null;
    }
    before.forEach((entry, at) => {
      if (entry && entry.hash !== commit.hash) lines.push({ kind: "pass", from: at, to: at, color: entry.color });
    });
    commit.parents.forEach((parent, position) => {
      const waitingFor = next.findIndex((entry) => entry?.hash === parent);
      if (position === 0) {
        const open = next.filter(Boolean).length;
        if (waitingFor >= 0 && open >= SEPARATE_LANES) {
          if (waitingFor < lane) {
            // This lane ends: its line curves into the one to its left.
            lines.push({ kind: "out", from: lane, to: waitingFor, color: own });
            return;
          }
          // The lane to the right ends: its line curves into this one below the commit.
          const joining = lines.find((line) => line.kind === "pass" && line.from === waitingFor)!;
          joining.to = lane;
          next[waitingFor] = null;
        }
        next[lane] = { hash: parent, color: own };
        lines.push({ kind: "out", from: lane, to: lane, color: own });
        return;
      }
      if (waitingFor >= 0) {
        // A parent listed twice, or one another lane waits for: one line to it.
        if (!lines.some((line) => line.kind === "out" && line.to === waitingFor))
          lines.push({ kind: "out", from: lane, to: waitingFor, color: next[waitingFor]!.color });
        return;
      }
      const at = free();
      next[at] = { hash: parent, color: color() };
      lines.push({ kind: "out", from: lane, to: at, color: next[at]!.color });
    });
    while (next.length && next[next.length - 1] === null) next.pop();
    lanes = next;
    width = Math.max(width, lane + 1, ...lines.map((line) => Math.max(line.from, line.to) + 1));
    return { lane, color: own, merge: commit.parents.length > 1, lines };
  });
  return { rows, lanes: width };
}
