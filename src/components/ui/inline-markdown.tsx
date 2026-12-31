/**
 * Markdown on one line, for the words of a to-do or a question where there is no room for blocks: bold, italics,
 * strikethrough and code show as they read in a chat, a link or an image as its words, and the blocks follow one another,
 * a numbered list with its numbers. A text that can't be formatted in a moment shows as it was typed. Where a text has to
 * be plain, such as a tooltip, `markdownPlainText` reads it.
 */
import { Fragment, useMemo, type ReactNode } from "react";
import { quickTree, type MarkdownNode } from "../../../shared/markdown-text";

/** Blocks whose parts read as separate words. */
const APART = new Set(["root", "blockquote", "list", "listItem", "table", "tableRow"]);
/** What a reader doesn't see in its place. */
const HIDDEN = new Set(["definition", "footnoteDefinition", "footnoteReference", "thematicBreak"]);
const TAGS: Record<string, "strong" | "em" | "del"> = { strong: "strong", emphasis: "em", delete: "del" };
/** The longest last word that stays with a mark after it: a longer one may break itself. */
const TIED_MAX = 18;

/** A mark after the words `end`, on their line: alone on the next it would say nothing. */
const tie = (end: ReactNode, mark: ReactNode) => (
  <span className="whitespace-nowrap">
    {end}
    {"\u00a0"}
    {mark}
  </span>
);

/** Words, with the mark that follows them if they are the last. */
function words(value: string, mark: ReactNode): ReactNode {
  if (!mark) return value;
  const last = value.lastIndexOf(" ") + 1, tied = value.length - last <= TIED_MAX;
  return (
    <>
      {tied ? value.slice(0, last) : value}
      {tie(tied ? value.slice(last) : null, mark)}
    </>
  );
}

function code(value: string, mark: ReactNode): ReactNode {
  const shown = <code className="rounded-[4px] bg-foreground/[0.07] px-1 font-mono text-[0.9em]">{value}</code>;
  if (!mark) return shown;
  if (value.length <= TIED_MAX) return tie(shown, mark);
  return (
    <>
      {shown}
      {tie(null, mark)}
    </>
  );
}

function inline(node: MarkdownNode, key: number, mark?: ReactNode): ReactNode {
  const leaf = (shown: ReactNode) => <Fragment key={key}>{shown}</Fragment>;
  if (node.type === "image" || node.type === "imageReference") return leaf(words(typeof node.alt === "string" ? node.alt : "", mark));
  if (node.type === "break") return leaf(words(" ", mark));
  // Raw HTML keeps its text, not its tags.
  if (node.type === "html") return leaf(words(typeof node.value === "string" ? node.value.replace(/<[^>]*>/g, " ") : "", mark));
  if (typeof node.value === "string") return leaf(node.type === "inlineCode" || node.type === "code" ? code(node.value, mark) : words(node.value, mark));
  const children = (node.children ?? []).filter((child) => !HIDDEN.has(child.type));
  const parts = children.map((child, at) => inline(child, at, at === children.length - 1 ? mark : undefined));
  const from = node.type === "list" && node.ordered ? Number(node.start ?? 1) : null;
  const Tag = TAGS[node.type] ?? Fragment;
  return <Tag key={key}>{APART.has(node.type) ? parts.flatMap((part, at) => [at ? " " : null, from === null ? null : `${from + at}. `, part]) : parts}</Tag>;
}

/** `mark`: what stands after the words, such as the sign that there is more to read. */
export function InlineMarkdown({ text, mark }: { text: string; mark?: ReactNode }) {
  const tree = useMemo(() => quickTree(text), [text]);
  return tree ? inline(tree, 0, mark) : words(text, mark);
}
