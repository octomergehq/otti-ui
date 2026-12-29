/**
 * The prompt editor's content as plain text. The editor holds one
 * paragraph of text, tab and line-break nodes, a chip for each artifact
 * reference, one for each session link and, where its message can name
 * skills, one for each skill's reference; as text, a chip is its
 * reference or link and a line break is "\n". Offsets here count characters
 * of that text, so a chip counts as the length of its reference.
 */
import {
  $createLineBreakNode,
  $createParagraphNode,
  $createRangeSelection,
  $createTabNode,
  $createTextNode,
  $getNodeByKey,
  $getRoot,
  $getSelection,
  $isElementNode,
  $isRangeSelection,
  $isTextNode,
  $setSelection,
  getTextDirection,
  type LexicalNode,
  type PointType,
  type RangeSelection,
  type RootNode,
  type TextNode,
} from "lexical";
import { sessionMentionLinks, splitSessionMentions } from "../../../shared/session-mentions";
import { splitSkillReferences } from "../../../shared/skill-references";
import { ARTIFACTS_REF, artifactReferencePattern, splitArtifactReferences } from "./artifact-reference";
import { $createArtifactReferenceNode, $isArtifactReferenceNode } from "./artifact-reference-node";
import { $createSessionMentionNode } from "./session-mention-node";
import { $createSkillReferenceNode } from "./skill-reference-node";

/** The r5d this page is on: session links to it are chips. */
const pageOrigin = () => (typeof window === "undefined" ? null : window.location.origin);

/** The prompt as text. Blocks (normally one paragraph) are lines. */
export function $promptText(): string {
  return $getRoot()
    .getChildren()
    .map((block) => block.getTextContent())
    .join("\n");
}

/** Text, tabs and line breaks as nodes, the way a plain-text paste inserts them. */
function textNodes(text: string): LexicalNode[] {
  const nodes: LexicalNode[] = [];
  for (const part of text.split(/(\r?\n|\t)/)) {
    if (part === "\n" || part === "\r\n") nodes.push($createLineBreakNode());
    else if (part === "\t") nodes.push($createTabNode());
    else if (part) nodes.push($createTextNode(part));
  }
  return nodes;
}

/** Text and its session links as nodes. */
function textAndMentionNodes(text: string): LexicalNode[] {
  return splitSessionMentions(text, pageOrigin()).flatMap((segment) =>
    segment.kind === "session" ? [$createSessionMentionNode(segment.link.sessionId, segment.link.text)] : textNodes(segment.text),
  );
}

/** Which references an editor's text shows as chips. */
export type PromptChips = {
  /** The conversation whose files it references by its ID, besides `$OTTI_SESSION_ID`. */
  sessionId?: string | null;
  /** Its message can name skills: their references are chips. */
  skills?: boolean;
};

/** Text, its session links and, where the message can name them, its skills as nodes. */
function textAndSkillNodes(text: string, chips: PromptChips): LexicalNode[] {
  if (!chips.skills) return textAndMentionNodes(text);
  return splitSkillReferences(text).flatMap((segment) => (segment.kind === "skill" ? [$createSkillReferenceNode(segment.reference)] : textAndMentionNodes(segment.text)));
}

/** Inline nodes for `text`: its text, a chip for each reference to this conversation's artifacts, one for each session link and one for each skill it names. */
export function $createPromptNodes(text: string, chips: PromptChips): LexicalNode[] {
  return splitArtifactReferences(text, chips.sessionId).flatMap((segment) =>
    segment.kind === "reference" ? [$createArtifactReferenceNode(segment.filename, segment.text)] : textAndSkillNodes(segment.text, chips),
  );
}

/** Replace the whole content with `text`. The caller places the selection afterwards. */
export function $setPromptText(text: string, chips: PromptChips): void {
  const root = $getRoot();
  root.clear();
  const paragraph = $createParagraphNode();
  // Not `append(...nodes)`: a text of very many lines is more arguments than a call takes.
  paragraph.splice(0, 0, $createPromptNodes(text, chips));
  root.append(paragraph);
  $setTextDirection(root);
}

/**
 * A node transform: each block has the direction of its first letter, left to right without one, which is what
 * `dir="auto"` gives it. Lexical puts `auto` on a block that has no direction, and the browser then works it out again
 * over the whole block for every node that goes in or out: a long paste froze Safari for seconds. A file's chip counts
 * as the name it shows.
 */
export function $setTextDirection(root: RootNode): void {
  for (const block of root.getChildren()) {
    if (!$isElementNode(block)) continue;
    let direction: "ltr" | "rtl" | null = null;
    for (let node = block.getFirstChild(); node && !direction; node = node.getNextSibling())
      direction = getTextDirection($isArtifactReferenceNode(node) ? node.getFilename() : node.getTextContent());
    direction ??= "ltr";
    if (block.getDirection() !== direction) block.setDirection(direction);
  }
}

/** Where a selection point is in the prompt text. */
export function $textOffset(point: PointType): number {
  const root = $getRoot();
  const blocks = root.getChildren();
  let offset = 0;
  for (let b = 0; b < blocks.length; b++) {
    const block = blocks[b]!;
    if (b > 0) offset += 1;
    if (point.key === root.getKey() && point.offset === b) return offset;
    if (point.key === block.getKey()) {
      if (point.type === "element" && $isElementNode(block)) {
        const children = block.getChildren();
        for (let i = 0; i < point.offset && i < children.length; i++) offset += children[i]!.getTextContentSize();
        return offset;
      }
      return offset + Math.min(point.offset, block.getTextContentSize());
    }
    if (!$isElementNode(block)) {
      offset += block.getTextContentSize();
      continue;
    }
    for (const child of block.getChildren()) {
      const size = child.getTextContentSize();
      if (child.getKey() === point.key) return offset + Math.min(point.offset, size);
      offset += size;
    }
  }
  return offset;
}

type PointSpec = { key: string; offset: number; type: "text" | "element" };

/** The selection point at a prompt-text offset: inside a text node where one holds it, else beside a chip or line break. */
function $pointAtTextOffset(target: number): PointSpec {
  const root = $getRoot();
  const blocks = root.getChildren();
  let offset = 0;
  for (let b = 0; b < blocks.length; b++) {
    const block = blocks[b]!;
    if (b > 0) offset += 1;
    const size = block.getTextContentSize();
    if (target > offset + size && b < blocks.length - 1) {
      offset += size;
      continue;
    }
    if (!$isElementNode(block)) return { key: root.getKey(), offset: target > offset ? b + 1 : b, type: "element" };
    const children = block.getChildren();
    for (let i = 0; i < children.length; i++) {
      const child = children[i]!;
      const childSize = child.getTextContentSize();
      if ($isTextNode(child) && target <= offset + childSize) return { key: child.getKey(), offset: Math.max(0, target - offset), type: "text" };
      if (target <= offset) return { key: block.getKey(), offset: i, type: "element" };
      // Inside a chip: chips are atomic, so after it.
      if (target < offset + childSize) return { key: block.getKey(), offset: i + 1, type: "element" };
      offset += childSize;
    }
    return { key: block.getKey(), offset: children.length, type: "element" };
  }
  return { key: root.getKey(), offset: blocks.length, type: "element" };
}

/** Select from one prompt-text offset to another (clamped to the text). */
export function $selectTextOffsets(anchorOffset: number, focusOffset: number): RangeSelection {
  const length = $promptText().length;
  const clamp = (offset: number) => Math.max(0, Math.min(offset, length));
  const anchor = $pointAtTextOffset(clamp(anchorOffset));
  const focus = $pointAtTextOffset(clamp(focusOffset));
  const selection = $createRangeSelection();
  selection.anchor.set(anchor.key, anchor.offset, anchor.type);
  selection.focus.set(focus.key, focus.offset, focus.type);
  $setSelection(selection);
  return selection;
}

/** Put `chip` in place of the text from `start` to `end`, which lies in one text node. The selection stays with the text around it. */
export function $chipText(start: number, end: number, chip: LexicalNode): void {
  const point = $pointAtTextOffset(start + 1);
  const node = point.type === "text" ? $getNodeByKey(point.key) : null;
  const from = point.offset - 1;
  const to = from + end - start;
  if (!$isTextNode(node) || to > node.getTextContentSize()) return;
  const selection = $getSelection();
  const selected = $isRangeSelection(selection) ? [$textOffset(selection.anchor), $textOffset(selection.focus)] : null;
  node.splitText(from, to)[from > 0 ? 1 : 0]!.replace(chip);
  if (!selected) return;
  const longer = chip.getTextContentSize() - (end - start);
  const [anchor, focus] = selected.map((offset) => (offset >= end ? offset + longer : offset));
  $selectTextOffsets(anchor!, focus!);
}

/**
 * A node transform: a complete reference typed (or otherwise assembled) in a
 * text node becomes a chip, a skill's too, and so does a typed session link once something
 * follows it: while it ends the text, its ID may still be growing. The
 * selection moves with the split text, so a caret at the end of the
 * reference ends up after the chip.
 */
export function $chipReferencesInTextNode(node: TextNode, { sessionId, skills }: PromptChips): void {
  if (!node.isSimpleText() || node.isComposing() || !node.isAttached()) return;
  const text = node.getTextContent();
  const origin = pageOrigin();
  type Chip = { start: number; end: number; create: () => LexicalNode };
  const chips: Chip[] = [];
  if (text.includes(`[${ARTIFACTS_REF}/`))
    for (const match of text.matchAll(artifactReferencePattern(sessionId))) {
      const start = match.index ?? 0;
      chips.push({ start, end: start + match[0].length, create: () => $createArtifactReferenceNode(match[1]!, match[0]) });
    }
  if (skills) {
    let index = 0;
    for (const segment of splitSkillReferences(text)) {
      if (segment.kind === "skill") chips.push({ start: index, end: index + segment.text.length, create: () => $createSkillReferenceNode(segment.reference) });
      index += segment.text.length;
    }
  }
  for (const link of sessionMentionLinks(text, origin)) {
    const end = link.index + link.text.length;
    if (end < text.length && !chips.some((chip) => chip.start < end && link.index < chip.end))
      chips.push({ start: link.index, end, create: () => $createSessionMentionNode(link.sessionId, link.text) });
  }
  if (!chips.length) return;
  chips.sort((left, right) => left.start - right.start);
  const parts = node.splitText(...chips.flatMap((chip) => [chip.start, chip.end]));
  let position = 0;
  let next = 0;
  for (const part of parts) {
    const size = part.getTextContentSize();
    const chip = chips[next];
    if (chip && position === chip.start) {
      part.replace(chip.create());
      next += 1;
    }
    position += size;
  }
}
