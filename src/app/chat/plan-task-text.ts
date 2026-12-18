/**
 * A plan task's description as the plan's lists show it on a line or two (plan-tasks.tsx): its inline Markdown
 * (`**bold**`, `*emphasis*`, `~~struck~~`, `` `code` ``, links as their text), cut to what a clamped row can show, and
 * the plain text a one-line summary, a tooltip and the task filter read. A task's whole text, opened, is rendered as
 * Markdown by Streamdown; this covers the many rows that show only their start.
 */

export type InlineNode =
  | { kind: "text"; text: string }
  | { kind: "code"; text: string }
  | { kind: "strong" | "em" | "del"; children: InlineNode[] };

const PUNCTUATION = /[!-/:-@[-`{-~]/;
const SPACE = /\s/;

function pushText(nodes: InlineNode[], text: string) {
  if (!text) return;
  const last = nodes.at(-1);
  if (last?.kind === "text") last.text += text;
  else nodes.push({ kind: "text", text });
}

/** Where a closing `marker` that may end emphasis opened at `from` is, or -1 (CommonMark's flanking rules, simplified). */
function closingMarker(source: string, marker: string, from: number): number {
  let index = from;
  while ((index = source.indexOf(marker, index)) !== -1) {
    const before = source[index - 1] ?? " ";
    const after = source[index + marker.length] ?? " ";
    const rightFlanking = !SPACE.test(before);
    // `_` never closes inside a word; `*` may.
    const wordInside = marker[0] === "_" && /[\p{L}\p{N}]/u.test(after);
    // A longer run of the same character (`***`) is left for the outer marker.
    const longer = after === marker[0] && marker.length === 1;
    if (rightFlanking && !wordInside && !longer && index > from) return index;
    index += marker.length;
  }
  return -1;
}

/** The inline Markdown of one line, as nodes. Unmatched markers stay text. */
export function parseInline(source: string): InlineNode[] {
  const nodes: InlineNode[] = [];
  let text = "";
  let index = 0;
  const flush = () => {
    pushText(nodes, text);
    text = "";
  };
  while (index < source.length) {
    const char = source[index]!;
    const next = source[index + 1] ?? "";
    if (char === "\\" && PUNCTUATION.test(next)) {
      text += next;
      index += 2;
      continue;
    }
    if (char === "`") {
      let run = 1;
      while (source[index + run] === "`") run++;
      const fence = "`".repeat(run);
      let close = source.indexOf(fence, index + run);
      while (close !== -1 && source[close + run] === "`") close = source.indexOf(fence, close + run + 1);
      if (close === -1) {
        text += fence;
        index += run;
        continue;
      }
      let code = source.slice(index + run, close);
      if (code.length > 2 && code.startsWith(" ") && code.endsWith(" ")) code = code.slice(1, -1);
      flush();
      nodes.push({ kind: "code", text: code });
      index = close + run;
      continue;
    }
    if (char === "[") {
      // A link reads as its text: [text](destination).
      const close = source.indexOf("](", index + 1);
      const end = close === -1 ? -1 : source.indexOf(")", close + 2);
      if (close !== -1 && end !== -1 && !source.slice(close + 2, end).includes(" ") && !source.slice(index + 1, close).includes("[")) {
        flush();
        nodes.push(...parseInline(source.slice(index + 1, close)));
        index = end + 1;
        continue;
      }
    }
    if (char === "<") {
      const autolink = /^<((?:https?|mailto):[^\s<>]+)>/i.exec(source.slice(index));
      if (autolink) {
        text += autolink[1];
        index += autolink[0].length;
        continue;
      }
    }
    if ((char === "*" || char === "_") && source.startsWith(char.repeat(3), index) && !SPACE.test(source[index + 3] ?? " ")) {
      // ***both***: strong emphasis around emphasis.
      const close = closingMarker(source, char.repeat(3), index + 3);
      if (close !== -1) {
        flush();
        nodes.push({ kind: "strong", children: [{ kind: "em", children: parseInline(source.slice(index + 3, close)) }] });
        index = close + 3;
        continue;
      }
    }
    if (char === "*" || char === "_" || (char === "~" && next === "~")) {
      const strong = next === char;
      const marker = strong ? char + char : char;
      const after = source[index + marker.length] ?? " ";
      const before = source[index - 1] ?? " ";
      const leftFlanking = !SPACE.test(after);
      const wordBefore = char === "_" && /[\p{L}\p{N}]/u.test(before);
      const close = leftFlanking && !wordBefore ? closingMarker(source, marker, index + marker.length) : -1;
      if (close !== -1) {
        flush();
        const kind = char === "~" ? "del" : strong ? "strong" : "em";
        nodes.push({ kind, children: parseInline(source.slice(index + marker.length, close)) });
        index = close + marker.length;
        continue;
      }
      text += marker;
      index += marker.length;
      continue;
    }
    text += char;
    index++;
  }
  flush();
  return nodes;
}

export function inlinePlainText(nodes: readonly InlineNode[]): string {
  return nodes.map((node) => (node.kind === "text" || node.kind === "code" ? node.text : inlinePlainText(node.children))).join("");
}

/** A task description without its Markdown, for a one-line summary or a tooltip, cut at `max` characters. */
export function planTaskPlainText(description: string, max = Infinity): string {
  const text = inlinePlainText(parseInline(description));
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/** The nodes' characters from `start` on, at most `budget` of them, with an ellipsis where they were cut: before them
 * when they start later, after them when more follow. */
export function sliceInline(nodes: readonly InlineNode[], start: number, budget: number): InlineNode[] {
  let skip = start;
  let left = budget;
  const walk = (list: readonly InlineNode[]): InlineNode[] => {
    const out: InlineNode[] = [];
    for (const node of list) {
      if (left <= 0) break;
      if (node.kind === "text" || node.kind === "code") {
        if (skip >= node.text.length) {
          skip -= node.text.length;
          continue;
        }
        const part = node.text.slice(skip, skip + left);
        skip = 0;
        left -= part.length;
        out.push({ kind: node.kind, text: part });
        continue;
      }
      const children = walk(node.children);
      if (children.length) out.push({ kind: node.kind, children });
    }
    return out;
  };
  const sliced = walk(nodes);
  const cut = inlinePlainText(nodes).length > start + budget;
  return [...(start > 0 ? [{ kind: "text" as const, text: "…" }] : []), ...sliced, ...(cut ? [{ kind: "text" as const, text: "…" }] : [])];
}

/** The words of a task filter, lowercased; empty for a filter of only spaces. */
export function filterWords(query: string): string[] {
  return query.toLowerCase().split(/\s+/).filter(Boolean);
}

/** Whether a task matches every word of a filter, in its ID or its text. */
export function taskMatches(words: readonly string[], id: string, plain: string): boolean {
  if (!words.length) return true;
  const haystack = `${id}\n${plain}`.toLowerCase();
  return words.every((word) => haystack.includes(word));
}

/** Where a clamped row starts its text so that the first match shows: a few words before it, or 0. */
export function snippetStart(plain: string, words: readonly string[], lead = 48, near = 80): number {
  const lower = plain.toLowerCase();
  const first = Math.min(...words.map((word) => lower.indexOf(word)).filter((at) => at >= 0));
  if (!Number.isFinite(first) || first <= near) return 0;
  const from = first - lead;
  const space = plain.indexOf(" ", from);
  return space !== -1 && space < first ? space + 1 : from;
}

/** A regular expression that finds any of the words, case-insensitively; null without words. */
export function highlightPattern(words: readonly string[]): RegExp | null {
  if (!words.length) return null;
  const escaped = [...words].sort((a, b) => b.length - a.length).map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return new RegExp(`(${escaped.join("|")})`, "gi");
}
