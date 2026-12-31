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
 * - `quickTree`: the same tree for a text that has one in a moment, such as a
 *   to-do's words on one line (src/components/ui/inline-markdown.tsx).
 */
import { Lexer, type Token } from "marked";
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

/** The characters that open or close a link, an image, emphasis, code or a tag. */
const MARKS = /[![\]()*_~`<]/g;
/** A whole link or image with plain words, as pages from the web are full of: the parser settles it where it stands. */
const LINK = /(?<!\\)!?\[(?:\\.|[^[\]\\*_~`<])*\]\((?:\\.|[^()\s\\<])*(?:\s+"(?:\\.|[^"\\])*")?\)/g;
const count = (text: string, pattern: RegExp) => text.match(pattern)?.length ?? 0;
/** As many marks as one paragraph may hold. Busy ones hold some dozens. */
const MAX_MARKS = 500;
/** 10 quotes and lists nested in one line. Dashes or asterisks alone are a divider. */
const NESTED = /^(?:[ \t]*(?:>|(?:[*+-]|\d{1,9}[.)])[ \t])){10}.*[^\s*-]/m;
/** A word of 2,000 characters that an email address may begin with. */
const LONG_WORD = /(?<![-.+\w])[-.+\w]{2000}/;
/** Tags that hold nothing, or that end with the next of their kind. */
const FLAT_TAGS = new Set("area base br col embed hr img input link meta source track wbr p li dt dd option thead tbody tr td th".split(" "));
const MAX_OPEN_TAGS = 100;

/** What one paragraph, list item or table cell costs, in marks squared: every mark is held against the others, and an
 * email address is looked for behind every dot and dash of a word, up to its end. */
function inlineCost(text: string): number {
  let words = 0;
  for (const [word] of text.matchAll(/[-.+\w]{500,}/g)) words += word.length * count(word, /[-.+_]/g);
  return count(text.replace(LINK, ""), MARKS) ** 2 + words / 600;
}

/** How many tags are open at once in the blocks of HTML. */
function openTags(tokens: readonly Token[], open = { now: 0, most: 0 }): number {
  for (const token of tokens) {
    if (token.type === "html")
      for (const [, end, name] of token.raw.matchAll(/<(\/?)([a-z][a-z\d-]*)/gi)) {
        if (!FLAT_TAGS.has(name!.toLowerCase())) open.now += end ? -1 : 1;
        open.most = Math.max(open.most, open.now);
      }
    else openTags(token.type === "list" ? token.items : ("tokens" in token && token.tokens) || [], open);
  }
  return open.most;
}

/**
 * Whether a text can be formatted in a moment. The parser's time grows with the square of some texts, and the page
 * stands still meanwhile, for minutes at worst. Whoever formats or reads one that can't be shows it as it was typed.
 * Long texts can, up to 100,000 characters and 2,000 lines, as long as no paragraph is all marks.
 */
export function formatsInAMoment(markdown: string): boolean {
  if (markdown.length > 100_000 || markdown.split("\n", 2_001).length > 2_000 || NESTED.test(markdown)) return false;
  // Most texts: too few marks to take long, however they stand.
  if (count(markdown, MARKS) <= MAX_MARKS && !LONG_WORD.test(markdown)) return true;
  try {
    // Blocks alone, without what is in them: the lexer keeps the text of each paragraph, item and cell for later.
    const lexer = new Lexer();
    const blocks = lexer.blockTokens(markdown);
    return openTags(blocks) <= MAX_OPEN_TAGS && lexer.inlineQueue.reduce((cost, { src }) => cost + inlineCost(src), 0) <= MAX_MARKS ** 2;
  } catch {
    return false;
  }
}

export const parseMarkdown = (markdown: string): MarkdownNode => fromMarkdown(markdown, { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] });

/** The syntax tree of a text that has one in a moment; null for any other, which reads as it was typed. */
export function quickTree(markdown: string): MarkdownNode | null {
  if (!formatsInAMoment(markdown)) return null;
  try {
    return parseMarkdown(markdown);
  } catch {
    return null;
  }
}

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
  const tree = quickTree(markdown);
  const text = (tree ? plainText(tree) : markdown).replace(/\s+/g, " ").trim();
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
  const root = quickTree(markdown);
  return (root ? blockLines(root, { breaks, link, definitions: link ? markdownDefinitions(root) : new Map() }) : textLines(markdown)).join("\n");
}
