/**
 * Skills a message names. Typing `/` in the composer lists the chat's
 * skills, and the one a person picks stands in the message as a chip. As text
 * (a draft, the queue, a copy between editors, what the agent reads) a chip is
 * a Markdown link to the skill's SKILL.md, named as it was picked:
 *
 * - an account skill: `[/deploy]($OTTI_ROOT/skills/deploy/SKILL.md)`;
 * - a project's: `[/release](.agents/skills/release/SKILL.md)`, below the
 *   checkout of the branch the chat works on, whichever that is.
 *
 * The link is all a message carries of a skill: the agent reads the SKILL.md
 * itself, and nothing of a skill runs by itself.
 */

/** A skill as a message names it: `path` is its SKILL.md, under `$OTTI_ROOT/` for an account skill, else below the checkout. */
export type SkillReference = { scope: "account" | "project"; name: string; path: string };

const ACCOUNT_SKILLS = "$OTTI_ROOT/skills";
/** The name is the folder's too, so both must agree: `\1`. */
const REFERENCE = /\[\/([a-z0-9]+(?:-[a-z0-9]+)*)\]\((\$OTTI_ROOT\/skills|\.(?:agents|claude)\/skills)\/\1\/SKILL\.md\)/g;

const referenceOf = (match: RegExpMatchArray): SkillReference => {
  const name = match[1]!;
  const folder = match[2]!;
  return { scope: folder === ACCOUNT_SKILLS ? "account" : "project", name, path: `${folder}/${name}/SKILL.md` };
};

/** How a message names a listed skill, whose `path` is under `$OTTI_ROOT/` in the skill lists: a project's without its branch's checkout. */
export function skillReferenceOf(skill: SkillReference): SkillReference {
  const below = skill.scope === "project" ? /\.(?:agents|claude)\/skills\/[^/]+\/SKILL\.md$/.exec(skill.path)?.[0] : undefined;
  return { scope: skill.scope, name: skill.name, path: below ?? skill.path };
}

/** A skill's reference as text. */
export const skillReferenceText = (reference: Pick<SkillReference, "name" | "path">): string => `[/${reference.name}](${reference.path})`;

export type SkillSegment = { kind: "text"; text: string } | { kind: "skill"; text: string; reference: SkillReference };

/** `text` as plain text and skill references, in order; joining every segment's `text` gives it back. */
export function splitSkillReferences(text: string): SkillSegment[] {
  const segments: SkillSegment[] = [];
  let last = 0;
  for (const match of text.matchAll(REFERENCE)) {
    if (match.index > last) segments.push({ kind: "text", text: text.slice(last, match.index) });
    segments.push({ kind: "skill", text: match[0], reference: referenceOf(match) });
    last = match.index + match[0].length;
  }
  if (last < text.length) segments.push({ kind: "text", text: text.slice(last) });
  return segments;
}

/** Whether `text` names a skill. */
export const namesSkills = (text: string): boolean => splitSkillReferences(text).some((segment) => segment.kind === "skill");

/** `text` as a person reads it: each reference as its skill's name (`/deploy`). */
export function withSkillNames(text: string): string {
  return text.replace(REFERENCE, (_reference, name: string) => `/${name}`);
}
