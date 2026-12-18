/**
 * A mention of a session, shown in the prompt editors
 * as a chip [A Dead-letter queue]: the owner's picture or initial and the
 * session's name. Like a file chip (artifact-reference-node.tsx) it is one
 * atomic inline node: as text (copy, the prompt's value, what the agent
 * reads) it is the session's link (shared/session-mentions.ts), so Backspace
 * removes it whole and undo brings it back. A click on the chip of one of
 * the user's own sessions opens it in the preview's dialog.
 */
import { Component, useRef, type ErrorInfo, type JSX, type ReactNode } from "react";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { DecoratorNode, type DOMConversionMap, type DOMExportOutput, type LexicalNode, type NodeKey, type SerializedLexicalNode, type Spread } from "lexical";
import { PersonAvatar } from "@/app/teams/team-ui";
import { getMobileChatHeaderSessionName } from "@/app/components/MobileChatHeader";
import { focusPromptEditor } from "./prompt-editor-focus";
import { sessionMentionTitle, useSessionMention, type SessionMention } from "./session-mention-data";
import { isPreviewableSessionMention, useSessionMentionPreview } from "./session-mention-preview-context";

export type SerializedSessionMentionNode = Spread<{ sessionId: string; reference: string }, SerializedLexicalNode>;

export class SessionMentionNode extends DecoratorNode<JSX.Element> {
  __sessionId: string;
  __reference: string;

  static override getType(): string {
    return "session-mention";
  }

  static override clone(node: SessionMentionNode): SessionMentionNode {
    return new SessionMentionNode(node.__sessionId, node.__reference, node.__key);
  }

  static override importJSON(json: SerializedSessionMentionNode): SessionMentionNode {
    return $createSessionMentionNode(json.sessionId, json.reference);
  }

  /** Pastes are plain text, where session links become chips; no HTML import. */
  static override importDOM(): DOMConversionMap | null {
    return null;
  }

  constructor(sessionId: string, reference: string, key?: NodeKey) {
    super(key);
    this.__sessionId = sessionId;
    this.__reference = reference;
  }

  override exportJSON(): SerializedSessionMentionNode {
    return { ...super.exportJSON(), sessionId: this.__sessionId, reference: this.__reference };
  }

  /** The chip's host keeps it on one line with the word before it
   * (`.session-chip-glue`, with the word joiner `decorate` puts first). */
  override createDOM(): HTMLElement {
    const host = document.createElement("span");
    host.className = "prompt-chip-host session-chip-glue";
    return host;
  }

  override updateDOM(): false {
    return false;
  }

  /** Copied as HTML, a chip is its link. */
  override exportDOM(): DOMExportOutput {
    const element = document.createElement("span");
    element.textContent = this.__reference;
    return { element };
  }

  override getTextContent(): string {
    return this.getLatest().__reference;
  }

  override isInline(): true {
    return true;
  }

  /** Arrow keys move over a chip, and Backspace removes it, instead of selecting it. */
  override isKeyboardSelectable(): false {
    return false;
  }

  getSessionId(): string {
    return this.getLatest().__sessionId;
  }

  override decorate(): JSX.Element {
    return (
      <>
        {SESSION_CHIP_JOINER}
        <MentionBoundary fallback={<span className="session-chip" title={this.__reference}>Session</span>}>
          <SessionMentionChip sessionId={this.__sessionId} reference={this.__reference} />
        </MentionBoundary>
      </>
    );
  }
}

/**
 * A word joiner (U+2060), first in a chip's no-wrap host. A browser may
 * break a line before an inline block such as the chip, even after a
 * no-break space; the joiner, inside the host's `white-space: nowrap`, takes
 * that opportunity away. With a no-break space before the host (the `@`
 * list's, or the transcript's), the chip wraps together with the word
 * before it. It is the host's DOM only, never the chip's text.
 */
export const SESSION_CHIP_JOINER = "\u2060";

export function $createSessionMentionNode(sessionId: string, reference: string): SessionMentionNode {
  return new SessionMentionNode(sessionId, reference);
}

export function $isSessionMentionNode(node: LexicalNode | null | undefined): node is SessionMentionNode {
  return node instanceof SessionMentionNode;
}

/** A chip that fails to render shows a plain label; the editor stays usable. */
class MentionBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("A session mention chip failed to render", error, info.componentStack);
  }

  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/**
 * What a chip shows of its session as the signed-in user reads it: the
 * owner's picture or initial and the session's name, "Session" while it
 * loads, and neither name nor owner for a session they can't read (not
 * shared with them, revoked, deleted). `state` styles it; `title` is its
 * tooltip, with the link.
 */
export function useSessionMentionChip(sessionId: string, reference: string): { state: "loading" | "readable" | "unreadable"; title: string; face: ReactNode; session: SessionMention | null } {
  const mention = useSessionMention(sessionId);
  const session = mention.data;
  if (session) {
    const whose = session.own ? "Your session" : `${session.owner.name}'s session`;
    return {
      state: "readable",
      title: `${sessionMentionTitle(session)}\n${reference}`,
      session,
      face: (
        <>
          <PersonAvatar person={session.owner} className="session-chip-avatar" />
          <span className="sr-only">{whose}: </span>
          <span className="session-chip-name">{getMobileChatHeaderSessionName(session)}</span>
        </>
      ),
    };
  }
  if (mention.isPending) return { state: "loading", title: reference, session: null, face: <span className="session-chip-name">Session</span> };
  return {
    state: "unreadable",
    title: mention.isError ? `${reference}\nCould not load this session` : `${reference}\nYou can't open this session`,
    session: null,
    face: <span className="session-chip-name">{mention.isError ? "Session (not loaded)" : "Session you can't open"}</span>,
  };
}

function SessionMentionChip({ sessionId, reference }: { sessionId: string; reference: string }) {
  const [editor] = useLexicalComposerContext();
  const openPreview = useSessionMentionPreview();
  const { state, title, face, session } = useSessionMentionChip(sessionId, reference);
  // Whether the text had the focus when the pointer went down on the chip: closing the preview returns it there.
  const editorFocusedAtPointer = useRef<boolean | null>(null);
  const editorFocused = () => {
    const root = editor.getRootElement();
    return !!root && root.contains(document.activeElement);
  };
  if (openPreview && isPreviewableSessionMention(session)) {
    return (
      // Clicks on a chip neither move the caret nor take focus from the text. The chip is out of the tab order, as a
      // file chip's name is, so Tab keeps leaving the editor; arrow keys still move over it and Backspace removes it.
      <button
        type="button"
        tabIndex={-1}
        className="session-chip"
        data-state={state}
        title={title}
        aria-haspopup="dialog"
        onPointerDown={() => {
          editorFocusedAtPointer.current = editorFocused();
        }}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => {
          const returnToText = editorFocusedAtPointer.current ?? editorFocused();
          editorFocusedAtPointer.current = null;
          openPreview(session, () => {
            if (returnToText) focusPromptEditor(editor);
          });
        }}
      >
        {face}
      </button>
    );
  }
  return (
    // Clicks on a chip neither move the caret nor take focus from the text.
    <span className="session-chip" data-state={state} title={title} onMouseDown={(event) => event.preventDefault()}>
      {face}
    </span>
  );
}
