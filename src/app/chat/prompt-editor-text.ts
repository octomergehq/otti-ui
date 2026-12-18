/**
 * The prompt editor's content as plain text. The editor holds one
 * paragraph of text, tab and line-break nodes, a chip for each artifact
 * reference and a chip for each session link; as text, a chip is its
 * reference or link and a line break is "\n". Offsets here count characters
 * of that text, so a chip counts as the length of its reference.
 */
import {
  $createLineBreakNode,
  $createParagraphNode,
  $createRangeSelection,
  $createTabNode,
  $createTextNode,
  $getRoot,
  $isElementNode,
  $isTextNode,
  $setSelection,
  type LexicalNode,
  type PointType,
  type RangeSelection,
  type TextNode,
} from "lexical";
import { sessionMentionLinks, splitSessionMentions } from "../../../shared/session-mentions";
import { ARTIFACTS_REF, artifactReferencePattern, splitArtifactReferences } from "./artifact-reference";
import { $createArtifactReferenceNode } from "./artifact-reference-node";
import { $createSessionMentionNode } from "./session-mention-node";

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

/** Inline nodes for `text`: its text, a chip for each reference to this conversation's artifacts and one for each session link. */
export function $createPromptNodes(text: string, sessionId?: string | null): LexicalNode[] {
  return splitArtifactReferences(text, sessionId).flatMap((segment) =>
    segment.kind === "reference" ? [$createArtifactReferenceNode(segment.filename, segment.text)] : textAndMentionNodes(segment.text),
  );
}

/** Replace the whole content with `text`. The caller places the selection afterwards. */
export function $setPromptText(text: string, sessionId?: string | null): void {
  const root = $getRoot();
  root.clear();
  const paragraph = $createParagraphNode();
  paragraph.append(...$createPromptNodes(text, sessionId));
  root.append(paragraph);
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

/**
 * A node transform: a complete reference typed (or otherwise assembled) in a
 * text node becomes a chip, and so does a typed session link once something
 * follows it: while it ends the text, its ID may still be growing. The
 * selection moves with the split text, so a caret at the end of the
 * reference ends up after the chip.
 */
export function $chipReferencesInTextNode(node: TextNode, sessionId?: string | null): void {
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
