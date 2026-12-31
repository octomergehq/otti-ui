import { useMemo, type ComponentProps } from "react";
import { File, Image } from "lucide-react";
import remarkBreaks from "remark-breaks";
import { defaultRemarkPlugins, type StreamdownProps } from "streamdown";
import { Streamdown, WorkerAwareLink } from "@/components/ui/streamdown";
import { workerImageType } from "../../../shared/worker-file-types";
import { AppLink } from "@/app/teams/team-ui";
import type { MessageAttachment } from "../../../shared/message-attachments";
import { parseSessionMentionLink, splitTranscriptMentions } from "../../../shared/session-mentions";
import { ARTIFACTS_REF, artifactReferencePattern, splitArtifactReferences, type PromptSegment } from "./artifact-reference";
import { CappedPreview } from "./capped-preview";
import { SESSION_CHIP_JOINER, useSessionMentionChip } from "./session-mention-node";
import { splitSkillReferences, type SkillSegment } from "../../../shared/skill-references";
import { SkillChip } from "./skill-reference-node";
import { sessionMentionTitle } from "./session-mention-data";
import { remarkSessionMentions, SESSION_ID_LINK, SESSION_LINK } from "./session-mention-markdown";
import { useArtifactHref, useArtifactPreview } from "./worker-file-viewer";
import { previewableName } from "./worker-file-preview";

type RemarkPlugins = NonNullable<StreamdownProps["remarkPlugins"]>;

/** The chat's Markdown with its session mentions as chips; `extra` goes before the mentions'. */
const mentionPlugins = (extra: RemarkPlugins = []): RemarkPlugins => [
  ...Object.values(defaultRemarkPlugins),
  ...extra,
  [remarkSessionMentions, { origin: window.location.origin }],
];

// Prompts keep single line breaks without changing Markdown block structure
// (or adding extra breaks inside code blocks and after existing hard breaks).
const messagePlugins = () => mentionPlugins([remarkBreaks]);

const ARTIFACT_LINK = "r5d-artifact:";
const escapeLinkText = (text: string) => text.replace(/[\\`*_[\]<>]/g, "\\$&");
/** Code spans and fences, whose text stays as it is. */
const CODE = /(```[\s\S]*?(?:```|$)|`[^`\n]*`)/g;

/**
 * References to the conversation's files (`[$OTTI_ROOT/artifacts/$OTTI_SESSION_ID/findings.md]`)
 * read as chips that preview the file. Code keeps its text, and so do
 * references from before `$OTTI_ROOT` (`[$R5D_ROOT/artifacts/…]`), a clean cut.
 */
export function linkArtifactReferences(content: string, sessionId?: string | null): string {
  if (!content.includes(`${ARTIFACTS_REF}/`)) return content;
  return content
    .split(CODE)
    .map((part, index) =>
      index % 2 === 1
        ? part
        : part.replace(artifactReferencePattern(sessionId), (_reference, filename: string) => `[${escapeLinkText(filename)}](${ARTIFACT_LINK}${encodeURIComponent(filename)})`),
    )
    .join("");
}

const SKILL_LINK = "r5d-skill:";

/** The skills a person's message names (`[/deploy]($OTTI_ROOT/skills/deploy/SKILL.md)`) read as chips. Code keeps its text. */
function linkSkillReferences(content: string): string {
  return content
    .split(CODE)
    .map((part, index) =>
      index % 2 === 1
        ? part
        : splitSkillReferences(part)
            .map((segment) => (segment.kind === "skill" ? `[/${segment.reference.name}](${SKILL_LINK}${segment.reference.name})` : segment.text))
            .join(""),
    )
    .join("");
}

/** A mentioned session: its owner and name, opening it where the reader opens it (their chat, or its team page).
 * Like the editor's chip, it keeps to the word before it (`SESSION_CHIP_JOINER`). */
function SessionChip({ state, title, face, session }: ReturnType<typeof useSessionMentionChip>) {
  return (
    // not-prose: the message's typography styles stay out of the chip.
    <span className="session-chip-glue not-prose">
      {SESSION_CHIP_JOINER}
      {session ? (
        <AppLink href={session.path} className="session-chip" data-state={state} title={title}>
          {face}
        </AppLink>
      ) : (
        <span className="session-chip" data-state={state} title={title}>
          {face}
        </span>
      )}
    </span>
  );
}

/** A link to a session on this r5d (shared/session-mentions.ts): its chip, also while it loads and for a session the reader can't open. */
function SessionMentionLink({ reference }: { reference: string }) {
  const link = parseSessionMentionLink(reference, window.location.origin);
  const chip = useSessionMentionChip(link?.sessionId ?? "", reference);
  if (!link) return <WorkerAwareLink href={reference}>{reference}</WorkerAwareLink>;
  return <SessionChip {...chip} />;
}

/** A session's ID on its own, full or short (`d5b47412`): its chip once the server says the reader reads the
 * session it names, with that session's full ID in its tooltip; the ID as written until then, and for any other ID,
 * such as a project's, a commit's or one of a session the reader can't open. */
function SessionIdMention({ sessionId }: { sessionId: string }) {
  const chip = useSessionMentionChip(sessionId, sessionId);
  return chip.session ? <SessionChip {...chip} title={`${sessionMentionTitle(chip.session)}\n${chip.session.id}`} /> : sessionId;
}

const decoded = (text: string) => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};

/** A Markdown link of a message rendered with `remarkSessionMentions`: a mentioned session's chip, else an ordinary link. */
function MessageLink({ href, children, ...props }: ComponentProps<"a"> & { node?: unknown }) {
  if (href?.startsWith(SESSION_LINK)) return <SessionMentionLink reference={decoded(href.slice(SESSION_LINK.length))} />;
  if (href?.startsWith(SESSION_ID_LINK)) return <SessionIdMention sessionId={href.slice(SESSION_ID_LINK.length)} />;
  return (
    <WorkerAwareLink href={href} {...props}>
      {children}
    </WorkerAwareLink>
  );
}

const MESSAGE_LINK_COMPONENTS = { a: MessageLink };

/**
 * A reference to one of the conversation's files in sent text, as a chip that
 * previews the file from the worker holding it, or downloads one no
 * preview shows. The file's own page: Cmd/Ctrl-click and the browser's
 * link menu open it in a tab of its own. Where it has none (a teammate's read
 * of a shared session, which opens the attachment as it was recorded),
 * the chip is a button.
 */
function MessageFileChip({ filename, attachments }: { filename: string; attachments?: readonly MessageAttachment[] }) {
  const preview = useArtifactPreview();
  const artifactHref = useArtifactHref();
  const Icon = workerImageType(filename) ? Image : File;
  const worker = attachments?.find((attachment) => attachment.filename === filename)?.worker ?? null;
  const action = `${previewableName(filename) ? "Preview" : "Download"} ${filename}`;
  const chip = "inline-flex max-w-full items-center gap-1 rounded-md border border-border bg-muted/60 px-1.5 py-px align-baseline text-[0.85em] font-medium text-foreground no-underline";
  // The name gives the chip its baseline, so it lines up with the text around it.
  // Otherwise the icon's bottom edge would (the icon has no baseline), and the name would sit high.
  const face = (
    <>
      <Icon className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="self-baseline truncate">{filename}</span>
    </>
  );
  const page = artifactHref?.(filename, worker) ?? undefined;
  if (preview && !page)
    return (
      <button type="button" className={`${chip} cursor-pointer hover:bg-muted`} title={action} onClick={() => preview(filename, worker)}>
        {face}
      </button>
    );
  return preview ? (
    <a
      href={page}
      role={page ? undefined : "button"}
      tabIndex={page ? undefined : 0}
      className={`${chip} cursor-pointer hover:bg-muted`}
      title={action}
      onClick={(event) => {
        if (page && (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0)) return;
        event.preventDefault();
        preview(filename, worker);
      }}
    >
      {face}
    </a>
  ) : (
    <span className={chip} title={filename}>
      {face}
    </span>
  );
}

type TypedSegment = { kind: "text"; text: string } | { kind: "file"; filename: string } | { kind: "skill"; name: string } | { kind: "session"; link: string } | { kind: "sessionId"; id: string };

/** `text` as plain text, file references, the skills it names, session links and session IDs, in order (see `TypedText`). */
function typedSegments(text: string, sessionId: string | null | undefined, origin: string): TypedSegment[] {
  const segments: TypedSegment[] = [];
  const parts = splitArtifactReferences(text, sessionId).flatMap((part): Array<PromptSegment | SkillSegment> => (part.kind === "reference" ? [part] : splitSkillReferences(part.text)));
  for (const part of parts) {
    if (part.kind === "reference") {
      segments.push({ kind: "file", filename: part.filename });
      continue;
    }
    if (part.kind === "skill") {
      segments.push({ kind: "skill", name: part.reference.name });
      continue;
    }
    for (const piece of splitTranscriptMentions(part.text, origin)) {
      if (piece.kind === "text") {
        segments.push({ kind: "text", text: piece.text });
        continue;
      }
      // The chip wraps together with the word before it, as in a message.
      const before = segments.at(-1);
      if (before?.kind === "text" && /\S $/.test(before.text)) before.text = `${before.text.slice(0, -1)}\u00a0`;
      segments.push(piece.kind === "session" ? { kind: "session", link: piece.link.text } : { kind: "sessionId", id: piece.mention.text });
    }
  }
  return segments;
}

/**
 * The user's own words as typed, such as an answer to the agent's questions or
 * its notes: nothing in them is Markdown, but references to the
 * conversation's files, the skills they name and links to sessions read as
 * chips, as in the user's messages and in the prompt editors that wrote them,
 * and so do sessions' IDs, as in messages. The caller lays the text out (`whitespace-pre-wrap`
 * keeps its lines).
 */
export function TypedText({ text, attachments, sessionId }: { text: string; attachments?: readonly MessageAttachment[]; sessionId?: string | null }) {
  const segments = useMemo(() => typedSegments(text, sessionId, window.location.origin), [text, sessionId]);
  return (
    <>
      {segments.map((segment, index) =>
        segment.kind === "text" ? (
          segment.text
        ) : segment.kind === "file" ? (
          <MessageFileChip key={index} filename={segment.filename} attachments={attachments} />
        ) : segment.kind === "skill" ? (
          <SkillChip key={index} name={segment.name} />
        ) : segment.kind === "session" ? (
          <SessionMentionLink key={index} reference={segment.link} />
        ) : (
          <SessionIdMention key={index} sessionId={segment.id} />
        ),
      )}
    </>
  );
}

/**
 * Markdown the agent wrote, its replies and its requests to the user, and of a
 * message another agent or a tool sent into the conversation (`r5dctl session
 * prompt`, a subagent's report): its session links and the sessions' IDs it
 * names on their own read as chips, as in the person's own
 * messages. A Markdown link to a session stays a link.
 */
export function SessionMentionMarkdown({ content, className }: { content: string; className?: string }) {
  const remarkPlugins = useMemo(() => mentionPlugins(), []);
  return (
    <Streamdown mode="static" remarkPlugins={remarkPlugins} components={MESSAGE_LINK_COMPONENTS} className={className}>
      {content}
    </Streamdown>
  );
}

function MessageMarkdown({ content, attachments, sessionId }: { content: string; attachments?: readonly MessageAttachment[]; sessionId?: string | null }) {
  const linked = useMemo(() => linkSkillReferences(linkArtifactReferences(content, sessionId)), [content, sessionId]);
  const remarkPlugins = useMemo(() => messagePlugins(), []);
  const components = useMemo(
    () => ({
      a: ({ href, children, ...props }: ComponentProps<"a"> & { node?: unknown }) => {
        if (href?.startsWith(ARTIFACT_LINK)) return <MessageFileChip filename={decoded(href.slice(ARTIFACT_LINK.length))} attachments={attachments} />;
        if (href?.startsWith(SKILL_LINK)) return <SkillChip name={href.slice(SKILL_LINK.length)} />;
        return (
          <MessageLink href={href} {...props}>
            {children}
          </MessageLink>
        );
      },
    }),
    [attachments],
  );
  return (
    <Streamdown
      mode="static"
      remarkPlugins={remarkPlugins}
      components={components}
      typed={content}
      className="prose prose-sm max-w-none text-foreground dark:prose-invert [&_p]:mb-2 [&_p:last-child]:mb-0 [&_blockquote>:first-child]:mt-0 word-break-break-all [overflow-wrap:anywhere]"
    >
      {linked}
    </Streamdown>
  );
}

/**
 * A sent message, compact without truncating the stored or displayed message
 * (`CappedPreview`): a long one shows its start, and "Show more" expands it in
 * the chat, or a still longer one opens in a dialog ("View full message"). The
 * bubble itself never scrolls. Whether it is expanded outlives its row as the
 * history virtualizes (by `expansionKey`).
 */
export function UserMessageContent({
  content,
  attribution,
  attachments,
  sessionId,
  expansionKey,
}: {
  content: string;
  attribution?: string;
  /** The message's files: a reference to one previews it from the worker holding it. */
  attachments?: readonly MessageAttachment[];
  /** References naming this conversation's id are chips too. */
  sessionId?: string | null;
  /** Names this message among the chat's (its item's expansion scope), so that it stays expanded when it remounts. */
  expansionKey: string;
}) {
  return (
    <CappedPreview
      className="min-w-0 rounded-2xl border border-border bg-background px-4 py-3 text-left"
      // A link to the item expands it (`openItemDisclosures`).
      expansionKey={`user-message:${expansionKey}`}
      label="View full message"
      title="User message"
      // Only an attribution describes the message.
      description={attribution}
      regionLabel="Full message content"
    >
      <MessageMarkdown content={content} attachments={attachments} sessionId={sessionId} />
    </CappedPreview>
  );
}
