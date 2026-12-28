/**
 * Markdown as plain text: what it reads as once rendered, without its syntax,
 * for places that don't render it. It parses as the chat's renderer does
 * (micromark with GFM), so the text matches what the chat shows.
 *
 * - `markdownPlainText`: one line, such as the one-line summary of the agent's
 *   questions and a question email's subject.
 * - `markdownPlainLines`: one line per block, such as the chat rail's preview
 *   of a message, where paragraphs and list items stay apart, and the
 *   text part of a question email.
 * - `parseMarkdown`: the syntax tree, for a renderer of its own (the question
 *   email's HTML part).
 */
import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { gfm } from "micromark-extension-gfm";

/** A node of the syntax tree (mdast), with the fields its readers use. */
export type MarkdownNode = {
  type: string;
  value?: unknown;
  alt?: unknown;
  url?: unknown;
  identifier?: unknown;
  ordered?: unknown;
  start?: unknown;
  spread?: unknown;
  checked?: unknown;
  children?: readonly MarkdownNode[];
};

export const parseMarkdown = (markdown: string): MarkdownNode => fromMarkdown(markdown, { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] });

/** The addresses of a document's link definitions (`[label]: https://…`), which its reference links (`[text][label]`) use. */
export function markdownDefinitions(root: MarkdownNode): Map<string, string> {
  const definitions = new Map<string, string>();
  const visit = (node: MarkdownNode) => {
    if (node.type === "definition" && typeof node.identifier === "string" && typeof node.url === "string" && !definitions.has(node.identifier))
      definitions.set(node.identifier, node.url);
    node.children?.forEach(visit);
  };
  visit(root);
  return definitions;
}

// Containers of blocks: their children read as separate words.
const BLOCK_CONTAINERS = new Set(["root", "blockquote", "list", "listItem", "table", "tableRow"]);
// Nodes the rendered text does not show in place.
const HIDDEN = new Set(["definition", "footnoteDefinition", "footnoteReference"]);

function plainText(node: MarkdownNode): string {
  if (HIDDEN.has(node.type)) return "";
  if (node.type === "image" || node.type === "imageReference") return typeof node.alt === "string" ? node.alt : "";
  if (node.type === "break") return " ";
  // Raw HTML keeps its text, not its tags.
  if (node.type === "html") return typeof node.value === "string" ? node.value.replace(/<[^>]*>/g, " ") : "";
  if (typeof node.value === "string") return node.value;
  return (node.children ?? []).map(plainText).join(BLOCK_CONTAINERS.has(node.type) ? " " : "");
}

/** Texts read before, by their Markdown: what lists an agent's questions reads the same few on every render, and parsing
 * one takes about a millisecond. */
const plainTexts = new Map<string, string>();
const PLAIN_TEXTS_KEPT = 200;
const PLAIN_TEXT_KEPT_LENGTH = 4_000;

export function markdownPlainText(markdown: string): string {
  const known = plainTexts.get(markdown);
  if (known !== undefined) return known;
  const text = plainText(parseMarkdown(markdown)).replace(/\s+/g, " ").trim();
  if (markdown.length <= PLAIN_TEXT_KEPT_LENGTH) {
    if (plainTexts.size >= PLAIN_TEXTS_KEPT) plainTexts.clear();
    plainTexts.set(markdown, text);
  }
  return text;
}

type LineContext = {
  breaks: boolean;
  /** A link as its reader shows it, from its text and address: by default its text. */
  link?: (text: string, url: string) => string;
  definitions: Map<string, string>;
};

/**
 * A block's inline content: a line break the chat shows (a hard break, an
 * HTML `<br>`, and with `breaks` every line break, as remark-breaks renders
 * them) starts a new line; any other line ending reads as a space.
 */
function inlineText(node: MarkdownNode, context: LineContext): string {
  if (HIDDEN.has(node.type)) return "";
  if (node.type === "image" || node.type === "imageReference") return typeof node.alt === "string" ? node.alt : "";
  if (node.type === "break") return "\n";
  // An inline tag shows nothing of its own.
  if (node.type === "html") return typeof node.value === "string" ? node.value.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]*>/g, "") : "";
  if (node.type === "text" && typeof node.value === "string") return context.breaks ? node.value : node.value.replace(/\r?\n|\r/g, " ");
  // Inline code shows its line endings as spaces.
  if (typeof node.value === "string") return node.value.replace(/\r?\n|\r/g, " ");
  const text = (node.children ?? []).map((child) => inlineText(child, context)).join("");
  if (context.link && (node.type === "link" || node.type === "linkReference")) {
    const url = node.type === "link" ? node.url : context.definitions.get(String(node.identifier));
    if (typeof url === "string") return context.link(text, url);
  }
  return text;
}

/** Text as its lines, each with its white space collapsed; empty lines go. */
const textLines = (text: string) => text.split("\n").flatMap((line) => line.replace(/\s+/g, " ").trim() || []);

function blockLines(node: MarkdownNode, context: LineContext): string[] {
  if (HIDDEN.has(node.type) || node.type === "thematicBreak") return [];
  if (node.type === "code") return typeof node.value === "string" ? node.value.split(/\r?\n|\r/).flatMap((line) => line.trimEnd() || []) : [];
  if (node.type === "html") return typeof node.value === "string" ? textLines(node.value.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]*>/g, " ")) : [];
  if (node.type === "list") {
    const start = typeof node.start === "number" ? node.start : 1;
    // Each item with its marker as the chat shows it (a bullet, its number, a task's box); its further lines
    // line up under its text.
    return (node.children ?? []).flatMap((item, index) => {
      const box = item.checked === true ? "☑" : item.checked === false ? "☐" : null;
      const marker = node.ordered ? `${start + index}.${box ? ` ${box}` : ""}` : (box ?? "•");
      const [first, ...rest] = (item.children ?? []).flatMap((child) => blockLines(child, context));
      const indent = " ".repeat(Array.from(marker).length + 1);
      return [first ? `${marker} ${first}` : marker, ...rest.map((line) => `${indent}${line}`)];
    });
  }
  if (node.type === "table")
    return (node.children ?? []).flatMap((row) => (row.children ?? []).map((cell) => textLines(inlineText(cell, context)).join(" ")).filter(Boolean).join(" · ") || []);
  if (node.type === "paragraph" || node.type === "heading") return textLines(inlineText(node, context));
  if (typeof node.value === "string") return textLines(node.value);
  return (node.children ?? []).flatMap((child) => blockLines(child, context));
}

/**
 * Markdown as plain text with one line per block: a paragraph, a heading, a
 * list item (after its bullet or number), a table row (its cells apart) and
 * each line of a code block. Line breaks within a block follow `inlineText`:
 * pass `breaks` for the person's messages, which the chat renders with
 * remark-breaks. A nested block's lines keep their indentation. A link reads
 * as its text, or as `link` makes it of its text and address.
 */
export function markdownPlainLines(markdown: string, { breaks = false, link }: { breaks?: boolean; link?: (text: string, url: string) => string } = {}): string {
  const root = parseMarkdown(markdown);
  return blockLines(root, { breaks, link, definitions: link ? markdownDefinitions(root) : new Map() }).join("\n");
}
