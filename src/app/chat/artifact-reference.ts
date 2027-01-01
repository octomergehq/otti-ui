/**
 * References to files in the conversation's artifacts folder, as the composer
 * writes them into a prompt: `[$OTTI_ROOT/artifacts/$OTTI_SESSION_ID/findings.md]`
 * (an attached file) or `[$OTTI_ROOT/artifacts/<conversation id>/findings.md]`
 * (one chosen with Select artifact). The agent reads them as ordinary
 * text; the prompt editors show each as a chip [findings.md ×].
 * References from before `$OTTI_ROOT` (`[$R5D_ROOT/artifacts/…]`) are none:
 * they stay text, a clean cut (the rename kept no fallback for the old name).
 */
import { apartFromWords } from "../../../shared/message-words";
import { withSkillNames } from "../../../shared/skill-references";

/** The artifacts folders as the agent writes them: a conversation's is `<this>/<conversation id>`. */
export const ARTIFACTS_REF = "$OTTI_ROOT/artifacts";

/** The artifacts folder as the agent writes it. */
export const SESSION_ARTIFACTS_REF = `${ARTIFACTS_REF}/$OTTI_SESSION_ID`;

/** The reference the composer inserts for an attached file. */
export function artifactReference(filename: string): string {
  return `[${SESSION_ARTIFACTS_REF}/${filename}]`;
}

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Bracketed references to one flat file of this conversation's folder: `$OTTI_SESSION_ID` or the conversation's own id. */
export function artifactReferencePattern(sessionId?: string | null): RegExp {
  const session = sessionId ? `(?:\\$OTTI_SESSION_ID|${escape(sessionId)})` : "\\$OTTI_SESSION_ID";
  return new RegExp(`\\[${escape(ARTIFACTS_REF)}/${session}/([^\\]\\s/]+)\\]`, "g");
}

/** The prompt as a person reads it: each reference as its file's name, or its skill's as `/name` (draft chips, queued messages, copied text). */
export function withReferenceNames(value: string, sessionId?: string | null): string {
  return withSkillNames(value.replace(artifactReferencePattern(sessionId), (reference: string, filename: string, at: number) => apartFromWords(value, at, reference.length, filename)));
}

export type PromptSegment = { kind: "text"; text: string } | { kind: "reference"; text: string; filename: string };

/** The prompt as text and references, in order; joining every segment's `text` gives the prompt back. */
export function splitArtifactReferences(value: string, sessionId?: string | null): PromptSegment[] {
  const segments: PromptSegment[] = [];
  let last = 0;
  for (const match of value.matchAll(artifactReferencePattern(sessionId))) {
    const start = match.index ?? 0;
    if (start > last) segments.push({ kind: "text", text: value.slice(last, start) });
    segments.push({ kind: "reference", text: match[0], filename: match[1]! });
    last = start + match[0].length;
  }
  if (last < value.length) segments.push({ kind: "text", text: value.slice(last) });
  return segments;
}

/** The files a prompt references, once each, in order. */
export function referencedArtifacts(value: string, sessionId?: string | null): string[] {
  return [...new Set(splitArtifactReferences(value, sessionId).flatMap((segment) => (segment.kind === "reference" ? [segment.filename] : [])))];
}

/** The prompt with its references to attached files that got another name (`names`, from the old one to the new) under the new one. */
export function renameArtifactReferences(value: string, names: ReadonlyMap<string, string>): string {
  if (!names.size) return value;
  return value.replace(artifactReferencePattern(), (reference, filename: string) => {
    const name = names.get(filename);
    return name ? artifactReference(name) : reference;
  });
}

/**
 * The prompt without its references to `filename`. A reference on a line of
 * its own takes its line with it; one between words leaves one space.
 */
export function removeArtifactReferences(value: string, filename: string, sessionId?: string | null): string {
  let result = value;
  // From the end, so the earlier matches' offsets stay valid.
  const matches = [...value.matchAll(artifactReferencePattern(sessionId))].filter((match) => match[1] === filename).reverse();
  for (const match of matches) {
    let start = match.index ?? 0;
    let end = start + match[0].length;
    const lineStart = start === 0 || result[start - 1] === "\n";
    const lineEnd = end === result.length || result[end] === "\n";
    if (lineStart && lineEnd) {
      if (end < result.length) end += 1;
      else if (start > 0) start -= 1;
    } else if (result[start - 1] === " " && (result[end] === " " || lineEnd)) start -= 1;
    else if (lineStart && result[end] === " ") end += 1;
    result = result.slice(0, start) + result.slice(end);
  }
  return result;
}
