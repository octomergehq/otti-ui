/**
 * Markdown on one line, for the words of a question where there is no room for blocks: bold, italics, strikethrough and code
 * show as they read in a chat, a link or an image as its words, and the blocks follow one another, a numbered list with its
 * numbers. A text that can't be formatted in a moment shows as it was typed. Where a text has to be plain, such as a tooltip,
 * `markdownPlainText` reads it.
 */
import { Fragment, useMemo, type ReactNode } from "react";
import { quickTree, type MarkdownNode } from "../../../shared/markdown-text";

/** Blocks whose parts read as separate words. */
const APART = new Set(["root", "blockquote", "list", "listItem", "table", "tableRow"]);
/** What a reader doesn't see in its place. */
const HIDDEN = new Set(["definition", "footnoteDefinition", "footnoteReference", "thematicBreak"]);
const TAGS: Record<string, "strong" | "em" | "del"> = { strong: "strong", emphasis: "em", delete: "del" };

function inline(node: MarkdownNode, key: number): ReactNode {
  const leaf = (shown: ReactNode) => <Fragment key={key}>{shown}</Fragment>;
  if (node.type === "image" || node.type === "imageReference") return leaf(typeof node.alt === "string" ? node.alt : "");
  if (node.type === "break") return leaf(" ");
  // Raw HTML keeps its text, not its tags.
  if (node.type === "html") return leaf(typeof node.value === "string" ? node.value.replace(/<[^>]*>/g, " ") : "");
  if (typeof node.value === "string") return leaf(node.type === "inlineCode" || node.type === "code" ? <code className="rounded-[4px] bg-foreground/[0.07] px-1 font-mono text-[0.9em]">{node.value}</code> : node.value);
  const parts = (node.children ?? []).filter((child) => !HIDDEN.has(child.type)).map((child, at) => inline(child, at));
  const from = node.type === "list" && node.ordered ? Number(node.start ?? 1) : null;
  const Tag = TAGS[node.type] ?? Fragment;
  return <Tag key={key}>{APART.has(node.type) ? parts.flatMap((part, at) => [at ? " " : null, from === null ? null : `${from + at}. `, part]) : parts}</Tag>;
}

export function InlineMarkdown({ text }: { text: string }) {
  const tree = useMemo(() => quickTree(text), [text]);
  return tree ? inline(tree, 0) : text;
}
