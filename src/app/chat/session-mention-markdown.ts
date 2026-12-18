/**
 * Session mentions in a chat's Markdown: the remark plugin that makes the
 * session links a message holds, and the session IDs it names on their own
 * (full or short, `sessionIdMentions`), into mentions, which `MessageLink`
 * (user-message-content.tsx) shows as chips. It reads the parsed Markdown, so
 * what the writer formatted stays as written: a Markdown link (`[the review
 * session](<link>)`) and an autolink (`<<link>>`) stay links with their text,
 * and code keeps its text. A link on its own is a mention: the GFM autolink of
 * a bare address, which spans its text and nothing else.
 */
import { parseSessionMentionLink, splitTranscriptMentions } from "../../../shared/session-mentions";

/** A mention's destination in the tree: a session's link, the link encoded (`r5d-session:<link>`)… */
export const SESSION_LINK = "r5d-session:";
/** …or a session's ID (`r5d-session-id:<id>`), full or short, a chip only once the server says the reader reads that session. */
export const SESSION_ID_LINK = "r5d-session-id:";

type Point = { offset?: number };
type MarkdownNode = { type: string; value?: string; url?: string; children?: MarkdownNode[]; position?: { start: Point; end: Point } };

/** What keeps its text as written: code, raw HTML, links and references with their text, and definitions. */
const AS_WRITTEN = new Set(["inlineCode", "code", "html", "link", "linkReference", "definition", "image", "imageReference"]);

const mention = (url: string, text: string): MarkdownNode => ({ type: "link", url, children: [{ type: "text", value: text }] });
const sessionLinkMention = (link: { text: string; sessionId: string }) => mention(`${SESSION_LINK}${encodeURIComponent(link.text)}`, link.sessionId);
const isMention = (node: MarkdownNode) => node.type === "link" && !!node.url && (node.url.startsWith(SESSION_LINK) || node.url.startsWith(SESSION_ID_LINK));

/** A link that is a session's address on its own, as GFM links a bare address: the mention. */
function bareLinkMention(link: MarkdownNode, origin: string): MarkdownNode | null {
  const text = link.children?.length === 1 && link.children[0]?.type === "text" ? link.children[0].value : undefined;
  const start = link.position?.start.offset;
  const end = link.position?.end.offset;
  // `[text](link)` and `<link>` span more than their text.
  if (text === undefined || text !== link.url || start === undefined || end === undefined || end - start !== text.length) return null;
  const session = parseSessionMentionLink(text, origin);
  return session ? sessionLinkMention(session) : null;
}

/** A text node's session links and session IDs as mentions, between the rest of its text. */
function textMentions(node: MarkdownNode, origin: string): MarkdownNode[] {
  const segments = splitTranscriptMentions(node.value ?? "", origin);
  if (segments.every((segment) => segment.kind === "text")) return [node];
  return segments.map((segment) =>
    segment.kind === "text"
      ? { type: "text", value: segment.text }
      : segment.kind === "session"
        ? sessionLinkMention(segment.link)
        : mention(`${SESSION_ID_LINK}${segment.mention.text}`, segment.mention.text),
  );
}

function mentionsIn(parent: MarkdownNode, origin: string): void {
  if (!parent.children) return;
  const children = parent.children.flatMap((child) => {
    if (child.type === "text") return textMentions(child, origin);
    if (child.type === "link") return [bareLinkMention(child, origin) ?? child];
    if (!AS_WRITTEN.has(child.type)) mentionsIn(child, origin);
    return [child];
  });
  // A chip wraps together with the word before it: the space between them is
  // a no-break space (the chip's host does the rest, SESSION_CHIP_JOINER).
  children.forEach((child, index) => {
    const before = children[index - 1];
    if (!isMention(child) || before?.type !== "text" || !before.value?.endsWith(" ")) return;
    if (index > 1 || /\S $/.test(before.value)) before.value = `${before.value.slice(0, -1)}\u00a0`;
  });
  parent.children = children;
}

/** The plugin, with this r5d's address (`window.location.origin`), whose session links are mentions. */
export function remarkSessionMentions({ origin }: { origin: string }) {
  return (tree: MarkdownNode) => mentionsIn(tree, origin);
}
