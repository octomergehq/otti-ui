/**
 * The text field of the composer, the message editors and the free-text
 * fields of the agent's questions: a Lexical plain-text editor whose
 * artifact references show as chips [findings.md ×] and whose session links
 * show as chips [A Dead-letter queue]. It is controlled by the prompt
 * as plain text, where a chip is its reference or link, and its `@` offers
 * sessions to mention and @project/branch references like the former
 * textarea.
 */
import {
  Component,
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type ErrorInfo,
  type ForwardedRef,
  type ReactNode,
} from "react";
import { LexicalComposer, type InitialConfigType } from "@lexical/react/LexicalComposer";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { ContentEditable, type ContentEditableElementProps } from "@lexical/react/LexicalContentEditable";
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary";
import { HistoryPlugin } from "@lexical/react/LexicalHistoryPlugin";
import { PlainTextPlugin } from "@lexical/react/LexicalPlainTextPlugin";
import {
  $addUpdateTag,
  $createTextNode,
  $getNodeByKey,
  $getRoot,
  $getSelection,
  $isDecoratorNode,
  $isElementNode,
  $isRangeSelection,
  $isTextNode,
  $setSelection,
  BLUR_COMMAND,
  COMMAND_PRIORITY_CRITICAL,
  COMMAND_PRIORITY_HIGH,
  COMMAND_PRIORITY_LOW,
  HISTORY_MERGE_TAG,
  HISTORY_PUSH_TAG,
  KEY_DOWN_COMMAND,
  PASTE_COMMAND,
  PASTE_TAG,
  TextNode,
  type LexicalEditor,
  type RangeSelection,
} from "lexical";
import { keepPreviousData } from "@tanstack/react-query";
import { api } from "@/api/client";
import { cn } from "@/lib/utils";
import { getChatSessionAppearance } from "@/app/chat/session-appearance";
import { getMobileChatHeaderSessionName } from "@/app/components/MobileChatHeader";
import { SessionStatusIcon } from "@/app/components/SessionExecutionIndicator";
import { SubagentIcon } from "@/app/components/SubagentIcon";
import { SessionOwnerLine } from "@/app/components/TeammateSessions";
import { teamStatusPresentation } from "@/app/teams/team-ui";
import { ArtifactReferenceChipContext, ArtifactReferenceChipStore, ArtifactReferenceNode } from "./artifact-reference-node";
import { insertTextIntoValueAtCursor } from "./composer-handle";
import { useMentionListPlacement } from "./mention-list-placement";
import { focusPromptEditor } from "./prompt-editor-focus";
import { projectMentionAtCursor, replaceProjectMention, sessionMatchesMentionQuery } from "./project-mentions";
import { $chipReferencesInTextNode, $createPromptNodes, $promptText, $selectTextOffsets, $setPromptText, $textOffset } from "./prompt-editor-text";
import { mapTextOffset, textChange } from "./draft-sync";
import { primeSessionMention, sessionMentionTitle, type SessionMention } from "./session-mention-data";
import { $createSessionMentionNode, SessionMentionNode } from "./session-mention-node";

export interface PromptEditorHandle {
  focus(): void;
  /** Insert at the caret with the spacing rules of `insertTextIntoValueAtCursor` (src/app/chat/composer-handle.ts): a space before/after when the neighbours are not whitespace. References in `text` become chips. False when the editor is not mounted. */
  insertTextAtCursor(text: string): boolean;
  /** Place the caret at the end of the text (used after prompt-history recall and for a launch's prefilled message). */
  moveCaretToEnd(): void;
  /**
   * Replace the text with another tab's version of it (the same draft open in several tabs): unlike a
   * new `value`, which puts the caret at the end, the caret and the selection stay with the text around them, and
   * the change is one step of the undo history. Nothing is reported back. False when the editor is not mounted;
   * the `value` then carries the text.
   */
  syncText(text: string): boolean;
  /** Whether an input method is composing text in the editor (a replaced text would break the composition). */
  isComposing(): boolean;
}

export interface ArtifactReferenceActions {
  /** How a chip shows the file it names, by filename. */
  describe(filename: string): { state: "pending" | "uploaded" | "artifact" | "unknown"; title?: string };
  /** Clicking a chip's name. */
  preview(filename: string): void;
  /** "Delete file and reference": delete the file (an uploaded file on the worker, or drop a pending local one). When it resolves true the editor removes every chip naming that file. Absent: no delete option. */
  deleteFile?(filename: string): Promise<boolean> | boolean;
}

export interface PromptEditorProps {
  /** The prompt as plain text; chips serialize to their reference text. */
  value: string;
  /** Every edit; never called back with a value equal to `value`. */
  onValueChange(value: string): void;
  placeholder?: string;
  /** Not editable (and dimmed like the textarea's disabled state). */
  disabled?: boolean;
  "aria-label"?: string;
  /** Elements that name the field (a question's custom answer); replaces `aria-label`. */
  "aria-labelledby"?: string;
  /** On the content editable, which is the scroll container, like the textarea's className. */
  className?: string;
  /** Key handling before the editor's own. Return true when handled (the handler calls preventDefault itself). Not called during IME composition or while the mention list consumes the key. */
  onKeyDown?(event: KeyboardEvent): boolean;
  /** Files pasted from the clipboard; the editor inserts no text for them (preventDefault). Text pastes go through the editor (references in pasted text become chips). */
  onPasteFiles?(files: File[]): void;
  /** Offer sessions to mention and @project/branch references. */
  mentions?: boolean;
  /** Suppress the suggestions while the text is an unedited recalled prompt. */
  suppressMentions?: boolean;
  /** References with this conversation id (not just $OTTI_SESSION_ID) are chips too; `@` leaves this conversation out of its sessions. */
  sessionId?: string | null;
  /** Without it chips still render; name click and × menu are inert except "Remove reference". */
  references?: ArtifactReferenceActions;
  /** Focus with the caret at the end on mount. */
  autoFocus?: boolean;
  /** "composer": the composer's field; "embedded": an edit box inside a message bubble, which pads it. */
  variant?: "composer" | "embedded";
  /** `data-*` attributes go on the outer wrapper (the composer passes data-reload-safe=""). */
  [dataAttribute: `data-${string}`]: string | undefined;
}

/** Marks updates that apply the `value` prop: they report no change back. */
const EXTERNAL_UPDATE_TAG = "prompt-editor-external";
const MENTION_LIST_KEYS = new Set(["ArrowDown", "ArrowUp", "Enter", "Tab"]);
/** How long typing pauses before `@` asks for matching sessions. */
const SESSION_SEARCH_DELAY_MS = 120;
/** Sessions `@` offers: the most recent ones on a bare `@`, more once a query narrows them. */
const RECENT_SESSIONS = 5;
const MATCHING_SESSIONS = 8;

/** The @mention at the caret, in prompt-text offsets; `nodeStart` is where the caret's text node starts. */
interface CaretMention {
  start: number;
  end: number;
  query: string;
  nodeKey: string;
  nodeStart: number;
}

/** One option of the `@` list: a session to mention, or a project or branch to reference. */
type MentionOption =
  | { kind: "session"; key: string; session: SessionMention }
  | { kind: "reference"; key: string; reference: string; complete: boolean };

interface MentionKeys {
  open: boolean;
  count: number;
  move(delta: number): void;
  choose(): void;
  dismiss(): void;
}

function sameMention(a: CaretMention | null, b: CaretMention | null): boolean {
  if (a === null || b === null) return a === b;
  return a.start === b.start && a.end === b.end && a.query === b.query && a.nodeKey === b.nodeKey && a.nodeStart === b.nodeStart;
}

/** The mention ending at a collapsed caret, if it lies within the caret's text node (a chip is not part of one). */
function $mentionAtCaret(selection: RangeSelection, text: string, offset: number): CaretMention | null {
  if (selection.anchor.type !== "text") return null;
  const node = selection.anchor.getNode();
  if (!node.isSimpleText()) return null;
  const found = projectMentionAtCursor(text, offset);
  const nodeStart = offset - selection.anchor.offset;
  if (!found || found.start < nodeStart) return null;
  return { ...found, nodeKey: node.getKey(), nodeStart };
}

function editorHasFocus(editor: LexicalEditor): boolean {
  const root = editor.getRootElement();
  return !!root && root.contains(document.activeElement);
}

/** Mark every chip dirty, so the next commit decorates it again and Lexical renders it into its current host. */
function $markChipsDirty(): void {
  for (const block of $getRoot().getChildren()) {
    if (!$isElementNode(block)) continue;
    for (const child of block.getChildren()) if ($isDecoratorNode(child)) child.markDirty();
  }
}

/** `value`, once it stopped changing for `delayMs`. */
function useSettledValue<T>(value: T, delayMs: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return settled;
}

/**
 * Replace the `@query` at the caret with a chip for the session,
 * then a space and the caret, unless a space or punctuation follows already.
 * The chip wraps together with the word before it, as "See [A Dead-letter
 * queue]": a space between them becomes a no-break space. The rest of a word
 * the caret was in goes with the query, as when a project reference
 * completes.
 */
function $insertSessionMention(mention: CaretMention, session: SessionMention): void {
  const node = $getNodeByKey(mention.nodeKey);
  if (!$isTextNode(node)) return;
  const text = node.getTextContent();
  const start = mention.start - mention.nodeStart;
  const end = mention.end - mention.nodeStart;
  if (text.slice(start, end) !== `@${mention.query}`) return;
  const tail = /^[\p{L}\p{N}_-]*/u.exec(text.slice(end))?.[0].length ?? 0;
  let before = text.slice(0, start);
  const after = text.slice(end + tail);
  if (/\S $/.test(before)) before = `${before.slice(0, -1)}\u00a0`;
  const chip = $createSessionMentionNode(session.id, `${window.location.origin}${session.path}`);
  const punctuation = /^[.,;:!?)\]]/.test(after);
  const rest = $createTextNode(punctuation || /^\s/.test(after) ? after : ` ${after}`);
  if (before) {
    node.setTextContent(before);
    node.insertAfter(chip);
  } else node.replace(chip);
  chip.insertAfter(rest);
  const caret = punctuation ? 0 : 1;
  rest.select(caret, caret);
}

/**
 * The mention list's highlighted option (the arrow keys move it) and a hovered one are the accent colour, green in the
 * dark theme. Everything on them takes the label's colour, as on the shared pickers' highlighted rows (command.tsx): the
 * muted lines (a session's owner and status, a project's path), and the icons, whose own colours (a session's status and
 * its working dot) would be hard to see on the green. Other rows keep their grey and their colours.
 */
const MENTION_OPTION_HIGHLIGHTED =
  "bg-accent text-accent-foreground [--muted-foreground:var(--accent-foreground)] [&_svg]:text-accent-foreground [&_[data-working-badge]]:bg-accent-foreground";
const MENTION_OPTION_HOVERED =
  "hover:bg-accent hover:text-accent-foreground hover:[--muted-foreground:var(--accent-foreground)] hover:[&_svg]:text-accent-foreground hover:[&_[data-working-badge]]:bg-accent-foreground";

/** A session in the `@` list: its status and name, and under them whose it is with its status in words ("Alex Kim · working", "You · done"). */
function SessionMentionOption({ session }: { session: SessionMention }) {
  const status = teamStatusPresentation(session, session.own ? session.owner.id : null);
  const appearance = getChatSessionAppearance(session);
  const ChatIcon = appearance.icon;
  return (
    <span className="flex min-w-0 flex-col gap-0.5">
      <span className="flex min-w-0 items-center gap-2">
        <SessionStatusIcon
          indicator={status.indicator}
          fallback={session.parentSessionId ? <SubagentIcon /> : <ChatIcon className={cn("h-3 w-3 flex-shrink-0", appearance.colorClass)} aria-hidden="true" />}
        />
        <span className="truncate text-sm">{getMobileChatHeaderSessionName(session)}</span>
      </span>
      <SessionOwnerLine person={session.owner} label={session.own ? "You" : session.owner.name} words={status.words} className="pl-5" />
    </span>
  );
}

function clipboardFiles(data: DataTransfer | null): File[] {
  const files: File[] = [];
  for (const item of Array.from(data?.items ?? [])) {
    if (item.kind !== "file") continue;
    const file = item.getAsFile();
    if (file) files.push(file);
  }
  return files;
}

type BodyProps = PromptEditorProps & { handle: ForwardedRef<PromptEditorHandle> };

function PromptEditorBody({
  handle,
  value,
  onValueChange,
  placeholder,
  disabled = false,
  className,
  onKeyDown,
  onPasteFiles,
  mentions = false,
  suppressMentions = false,
  sessionId = null,
  references,
  autoFocus = false,
  ...props
}: BodyProps) {
  const [editor] = useLexicalComposerContext();
  const listId = useId();

  // Listeners registered once read the latest props through refs.
  const callbacks = useRef({ onValueChange, onKeyDown, onPasteFiles });
  useLayoutEffect(() => {
    callbacks.current = { onValueChange, onKeyDown, onPasteFiles };
  });
  const mentionsEnabled = useRef(mentions);
  useLayoutEffect(() => {
    mentionsEnabled.current = mentions;
  }, [mentions]);
  /** The latest `value` prop. */
  const valueRef = useRef(value);
  /** The editor's content as text, as last committed (or about to be, for an applied `value`). */
  const editorText = useRef(value);
  const sessionIdRef = useRef(sessionId);
  /** The last selection as text offsets: where an insertion goes while the editor has none. Null: the end. */
  const lastRange = useRef<{ anchor: number; focus: number } | null>(null);

  const [caretMention, setCaretMentionState] = useState<CaretMention | null>(null);
  const caretMentionRef = useRef<CaretMention | null>(null);
  const [selected, setSelected] = useState(0);
  const setCaretMention = useCallback((next: CaretMention | null) => {
    if (sameMention(caretMentionRef.current, next)) return;
    caretMentionRef.current = next;
    setCaretMentionState(next);
    setSelected(0);
  }, []);

  // Local edits report the text; applied values report nothing back.
  useLayoutEffect(() => {
    editorText.current = editor.getEditorState().read($promptText);
    return editor.registerUpdateListener(({ editorState, tags }) => {
      const root = editor.getRootElement();
      const typing = !!root && document.activeElement === root;
      const state = editorState.read(
        (): { text: string; range: { anchor: number; focus: number } | null; mention: CaretMention | null } => {
          const text = $promptText();
          const selection = $getSelection();
          if (!$isRangeSelection(selection)) return { text, range: null, mention: null };
          const anchor = $textOffset(selection.anchor);
          const collapsed = selection.isCollapsed();
          const focus = collapsed ? anchor : $textOffset(selection.focus);
          const mention = mentionsEnabled.current && typing && collapsed ? $mentionAtCaret(selection, text, anchor) : null;
          return { text, range: { anchor, focus }, mention };
        },
        { editor },
      );
      if (state.range) lastRange.current = state.range;
      if (tags.has(EXTERNAL_UPDATE_TAG)) {
        editorText.current = state.text;
        // Only a value that reads differently in the editor (\r\n line ends) goes back.
        if (state.text !== valueRef.current) callbacks.current.onValueChange(state.text);
      } else if (state.text !== editorText.current) {
        editorText.current = state.text;
        callbacks.current.onValueChange(state.text);
      }
      setCaretMention(state.mention);
    });
  }, [editor, setCaretMention]);

  // A new conversation id can make references chips (or text again).
  useLayoutEffect(() => {
    if (sessionIdRef.current === sessionId) return;
    sessionIdRef.current = sessionId;
    const focused = editorHasFocus(editor);
    editor.update(
      () => {
        const selection = $getSelection();
        const range = $isRangeSelection(selection) ? { anchor: $textOffset(selection.anchor), focus: $textOffset(selection.focus) } : null;
        $setPromptText($promptText(), sessionId);
        if (focused && range) $selectTextOffsets(range.anchor, range.focus);
        else $setSelection(null);
      },
      { tag: [EXTERNAL_UPDATE_TAG, HISTORY_MERGE_TAG] },
    );
  }, [editor, sessionId]);

  // A `value` other than the editor's own text replaces the content: clearing
  // after a send, a recalled prompt, a tool setting the text. Its caret goes to
  // the end; an unfocused editor gets no selection, so it does not take focus.
  useLayoutEffect(() => {
    valueRef.current = value;
    if (value === editorText.current) return;
    editorText.current = value;
    lastRange.current = null;
    const focused = editorHasFocus(editor);
    editor.update(
      () => {
        $setPromptText(value, sessionIdRef.current);
        if (focused) $getRoot().selectEnd();
        else $setSelection(null);
      },
      { tag: [EXTERNAL_UPDATE_TAG, HISTORY_PUSH_TAG] },
    );
  }, [editor, value]);

  // React hides the editor while a Suspense boundary above it shows its
  // fallback, and shows it again afterwards by running its layout effects
  // anew. Two of Lexical's own get that wrong. LexicalComposer's sets the
  // editability the editor was created with, after this component's effects:
  // an editor created while its composer was busy (New Chat reading a draft's
  // files back after a reload) came back read-only for good, looking normal.
  // And Lexical rebuilds its DOM when its root element comes back, while the
  // chips' portals still point at the hosts it threw away: the chips vanished.
  // So the editability follows `disabled` whatever else sets it, and an editor
  // shown again renders its chips anew.
  const editableRef = useRef(!disabled);
  useLayoutEffect(() => {
    editableRef.current = !disabled;
    editor.setEditable(!disabled);
  }, [editor, disabled]);
  useLayoutEffect(() => {
    let active = true;
    let pending = false;
    const unregister = editor.registerEditableListener((editable) => {
      if (editable === editableRef.current || pending) return;
      // Once every listener has heard of the change: setting it again from in
      // here would hand the listeners after this one the stale value last.
      pending = true;
      queueMicrotask(() => {
        pending = false;
        if (active && editor.isEditable() !== editableRef.current) editor.setEditable(editableRef.current);
      });
    });
    return () => {
      active = false;
      unregister();
    };
  }, [editor]);
  const shownBefore = useRef(false);
  useLayoutEffect(() => {
    if (!shownBefore.current) {
      shownBefore.current = true;
      return;
    }
    let active = true;
    // After the commit that showed it, when Lexical's decorator listener listens again.
    queueMicrotask(() => {
      if (active) editor.update($markChipsDirty, { tag: [EXTERNAL_UPDATE_TAG, HISTORY_MERGE_TAG] });
    });
    return () => {
      active = false;
    };
  }, [editor]);

  // Chips read their file's state and actions from here, current after every render.
  const [chipStore] = useState(() => new ArtifactReferenceChipStore());
  useLayoutEffect(() => {
    chipStore.update(references, disabled);
  });

  const mentionKeys = useRef<MentionKeys>({ open: false, count: 0, move: () => {}, choose: () => {}, dismiss: () => {} });

  useLayoutEffect(() => {
    const unregister = [
      // A reference typed in full becomes a chip.
      editor.registerNodeTransform(TextNode, (node) => $chipReferencesInTextNode(node, sessionIdRef.current)),
      editor.registerCommand(
        KEY_DOWN_COMMAND,
        (event) => {
          if (event.isComposing || event.keyCode === 229) return false;
          const list = mentionKeys.current;
          if (list.open && event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            list.dismiss();
            return true;
          }
          if (list.open && list.count > 0 && MENTION_LIST_KEYS.has(event.key) && !event.shiftKey && !event.altKey && !event.metaKey && !event.ctrlKey) {
            event.preventDefault();
            if (event.key === "ArrowDown" || event.key === "ArrowUp") list.move(event.key === "ArrowDown" ? 1 : -1);
            else list.choose();
            return true;
          }
          if (callbacks.current.onKeyDown?.(event)) {
            // A handled key never reaches the text, nor Safari's beforeinput line break.
            event.preventDefault();
            return true;
          }
          return false;
        },
        COMMAND_PRIORITY_CRITICAL,
      ),
      editor.registerCommand(
        PASTE_COMMAND,
        (event) => {
          const data = "clipboardData" in event ? event.clipboardData : "dataTransfer" in event ? event.dataTransfer : null;
          if (!data) return false;
          const files = clipboardFiles(data);
          const pasteFiles = callbacks.current.onPasteFiles;
          if (files.length && pasteFiles) {
            event.preventDefault();
            pasteFiles(files);
            return true;
          }
          const selection = $getSelection();
          if (!$isRangeSelection(selection)) return false;
          event.preventDefault();
          const text = data.getData("text/plain") || data.getData("text/uri-list");
          if (text) {
            selection.insertNodes($createPromptNodes(text, sessionIdRef.current));
            $addUpdateTag(PASTE_TAG);
          }
          return true;
        },
        COMMAND_PRIORITY_HIGH,
      ),
      editor.registerCommand(
        BLUR_COMMAND,
        () => {
          setCaretMention(null);
          return false;
        },
        COMMAND_PRIORITY_LOW,
      ),
    ];
    return () => {
      for (const remove of unregister) remove();
    };
  }, [editor, setCaretMention]);

  useImperativeHandle(
    handle,
    () => {
      /** The current selection, or the remembered one (the end when there is none). */
      const $ensureSelection = (): RangeSelection => {
        const selection = $getSelection();
        if ($isRangeSelection(selection)) return selection;
        const end = $promptText().length;
        const remembered = lastRange.current;
        return $selectTextOffsets(remembered?.anchor ?? end, remembered?.focus ?? end);
      };
      return {
        focus() {
          if (!editor.getRootElement()) return;
          editor.update(() => {
            $ensureSelection();
          });
          focusPromptEditor(editor);
        },
        insertTextAtCursor(text) {
          if (!editor.getRootElement()) return false;
          editor.update(
            () => {
              const selection = $ensureSelection();
              const anchor = $textOffset(selection.anchor);
              const focus = $textOffset(selection.focus);
              const start = Math.min(anchor, focus);
              const result = insertTextIntoValueAtCursor($promptText(), start, Math.max(anchor, focus), text);
              selection.insertNodes($createPromptNodes(result.value.slice(start, result.selectionStart), sessionIdRef.current));
            },
            { tag: HISTORY_PUSH_TAG },
          );
          focusPromptEditor(editor);
          return true;
        },
        moveCaretToEnd() {
          if (!editor.getRootElement()) return;
          const focused = editorHasFocus(editor);
          lastRange.current = null;
          editor.update(() => {
            if (focused) $getRoot().selectEnd();
            else $setSelection(null);
          });
        },
        syncText(text) {
          if (!editor.getRootElement()) return false;
          if (text === editorText.current) return true;
          editorText.current = text;
          // A focused editor keeps its caret where it was in the text; an unfocused one gets no selection, so it
          // doesn't take the focus, and an insertion goes where its caret was (`lastRange`).
          const focused = editorHasFocus(editor);
          editor.update(
            () => {
              const change = textChange($promptText(), text);
              const map = (range: { anchor: number; focus: number }) => ({ anchor: mapTextOffset(range.anchor, change), focus: mapTextOffset(range.focus, change) });
              if (lastRange.current) lastRange.current = map(lastRange.current);
              const selection = $getSelection();
              const range = focused && $isRangeSelection(selection) ? map({ anchor: $textOffset(selection.anchor), focus: $textOffset(selection.focus) }) : null;
              $setPromptText(text, sessionIdRef.current);
              if (range) $selectTextOffsets(range.anchor, range.focus);
              else $setSelection(null);
            },
            { tag: [EXTERNAL_UPDATE_TAG, HISTORY_PUSH_TAG] },
          );
          return true;
        },
        isComposing() {
          return editor.isComposing();
        },
      };
    },
    [editor],
  );

  useEffect(() => {
    if (autoFocus) focusPromptEditor(editor);
    // Only when the editor mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor]);

  // `@`: sessions to mention, then @project/branch references as the
  // composer offered them before (an unedited recalled prompt suppresses both).
  const mention = mentions && !suppressMentions && !disabled ? caretMention : null;
  const projects = api.getProjects.useQuery({ queryKey: ["getProjects"], queryData: {}, enabled: !!mention });
  const project = projects.data?.payload.find((p) => mention?.query.startsWith(`${p.slug}/`));
  const branches = api.getProjectBranches.useQuery({
    queryKey: ["getProjectBranches", project?.id],
    queryData: { params: { projectId: project?.id ?? "" } },
    enabled: !!mention && !!project,
  });
  const referenceOptions: MentionOption[] = (
    project
      ? (branches.data?.payload.branches ?? [])
          .filter((b) => !b.deletion)
          .map((b) => ({ reference: `${project.slug}/${b.branchName}`, complete: true }))
      : (projects.data?.payload ?? []).map((p) => ({ reference: `${p.slug}/`, complete: false }))
  )
    .filter((option) => option.reference.toLowerCase().includes(mention?.query.toLowerCase() ?? ""))
    .slice(0, 12)
    .map((option) => ({ kind: "reference", key: `reference:${option.reference}`, ...option }));
  const referencesLoading = project ? branches.isPending : projects.isPending;
  const referencesFailed = project ? branches.isError : projects.isError;

  // Sessions are not offered once the text names a project's branch. The
  // list shows the answer for the query as typed, so an older answer kept
  // while the next one loads shows only the sessions that still match.
  const sessionQuery = mention && !project ? mention.query : null;
  const settledSessionQuery = useSettledValue(sessionQuery, SESSION_SEARCH_DELAY_MS);
  const sessionSearch = api.searchSessionMentions.useQuery({
    queryKey: ["searchSessionMentions", settledSessionQuery, sessionId],
    queryData: { query: { q: settledSessionQuery ?? "", ...(sessionId ? { exclude: sessionId } : {}), limit: settledSessionQuery ? MATCHING_SESSIONS : RECENT_SESSIONS } },
    enabled: sessionQuery !== null && settledSessionQuery !== null,
    placeholderData: keepPreviousData,
    staleTime: 15_000,
    retry: false,
  });
  const sessionOptions: MentionOption[] = sessionQuery === null || sessionSearch.data?.status !== 200
    ? []
    : sessionSearch.data.payload.sessions
        .filter((session) => sessionMatchesMentionQuery(session, sessionQuery))
        .slice(0, sessionQuery ? MATCHING_SESSIONS : RECENT_SESSIONS)
        .map((session) => ({ kind: "session", key: `session:${session.id}`, session }));
  const sessionsLoading = sessionQuery !== null && (settledSessionQuery !== sessionQuery || sessionSearch.isFetching) && !sessionOptions.length;
  const sessionsFailed = sessionQuery !== null && sessionSearch.isError;

  const options = [...sessionOptions, ...referenceOptions];
  const index = Math.min(selected, Math.max(0, options.length - 1));

  const choose = (option: MentionOption) => {
    if (!mention) return;
    if (option.kind === "session") {
      primeSessionMention(option.session);
      editor.update(() => $insertSessionMention(mention, option.session));
    } else {
      editor.update(() => {
        const node = $getNodeByKey(mention.nodeKey);
        if (!$isTextNode(node)) return;
        const text = node.getTextContent();
        const start = mention.start - mention.nodeStart;
        const end = mention.end - mention.nodeStart;
        if (text.slice(start, end) !== `@${mention.query}`) return;
        const next = replaceProjectMention(text, { start, end }, option.reference, option.complete);
        node.setTextContent(next.value).select(next.cursor, next.cursor);
      });
    }
    setSelected(0);
  };

  useLayoutEffect(() => {
    mentionKeys.current = {
      open: !!mention,
      count: options.length,
      move: (delta) => setSelected((index + delta + options.length) % options.length),
      choose: () => {
        const option = options[index];
        if (option) choose(option);
      },
      dismiss: () => setCaretMention(null),
    };
  });

  // The list opens above the field, or below it when the field is near the
  // top of what the page shows, never taller than the room on its side.
  const listScroll = useRef<HTMLDivElement>(null);
  useMentionListPlacement(listScroll, !!mention);

  // The option the arrow keys reach stays in view in the list's own scroll
  // (not the page's: the composer may sit over a phone's keyboard). The first
  // shows with the heading above it, also when arriving options put another
  // option first (a short list scrolled to a project while sessions loaded).
  const activeOptionId = mention && options.length ? `${listId}-${index}` : null;
  const activeOptionKey = activeOptionId ? options[index]?.key : undefined;
  const activeOptionFirst = index === 0;
  useEffect(() => {
    const list = listScroll.current;
    const option = activeOptionId ? document.getElementById(activeOptionId) : null;
    if (!list || !option || !list.contains(option)) return;
    if (activeOptionFirst) {
      list.scrollTop = 0;
      return;
    }
    const top = option.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (top + option.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = top + option.offsetHeight - list.clientHeight;
  }, [activeOptionId, activeOptionKey, activeOptionFirst]);

  const editableProps: Omit<ContentEditableElementProps, "editor" | "aria-placeholder"> = {
    className: cn("prompt-editor-input", className),
    role: mentions ? "combobox" : "textbox",
    ...(props["aria-labelledby"] ? { ariaLabelledBy: props["aria-labelledby"] } : { ariaLabel: props["aria-label"] ?? "Message" }),
    ariaMultiline: true,
    ariaAutoComplete: mentions ? "list" : undefined,
    ariaControls: mention ? listId : undefined,
    ariaExpanded: mentions ? !!mention : undefined,
    ariaActiveDescendant: activeOptionId ?? undefined,
    "aria-disabled": disabled || undefined,
  };

  const optionButton = (option: MentionOption, i: number) => (
    <button
      key={option.key}
      id={`${listId}-${i}`}
      role="option"
      aria-selected={i === index}
      type="button"
      tabIndex={-1}
      title={option.kind === "session" ? `${sessionMentionTitle(option.session)} (${option.session.projectSlug} · ${option.session.branchName})` : undefined}
      className={`block w-full rounded px-2 py-1.5 text-left text-sm ${i === index ? MENTION_OPTION_HIGHLIGHTED : MENTION_OPTION_HOVERED}`}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => choose(option)}
    >
      {option.kind === "session" ? (
        <SessionMentionOption session={option.session} />
      ) : (
        <>
          <span className="block break-all">@{option.reference}</span>
          {option.complete && <span className="block break-all text-xs text-muted-foreground">projects/{option.reference}</span>}
        </>
      )}
    </button>
  );
  const note = (text: string) => <div className="px-2 pb-1.5 pt-0.5 text-xs text-muted-foreground">{text}</div>;
  const showSessions = !project && (sessionOptions.length > 0 || sessionsLoading || sessionsFailed);
  const showReferences = !!project || referenceOptions.length > 0 || referencesLoading || referencesFailed || !showSessions;

  return (
    <>
      {mention && (
        <div ref={listScroll} className="prompt-mention-list overflow-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-md">
          <div id={listId} role="listbox" aria-label={project ? "Branches to reference" : "Sessions to mention and workspace projects to reference"}>
            {showSessions && (
              <div role="group" aria-labelledby={`${listId}-sessions`}>
                <div id={`${listId}-sessions`} className="px-2 py-1 text-xs text-muted-foreground">
                  Mention a session
                  {mention.query ? <span className="text-muted-foreground/70"> matching “{mention.query}”</span> : null}
                </div>
                {sessionOptions.map((option, i) => optionButton(option, i))}
                {!sessionOptions.length && note(sessionsFailed ? "Could not load sessions. Close and type @ to retry." : "Loading…")}
              </div>
            )}
            {showReferences && (
              <div role="group" aria-labelledby={`${listId}-references`}>
                <div id={`${listId}-references`} className="px-2 py-1 text-xs text-muted-foreground">
                  {project ? "Select branch" : "Reference a workspace project"}
                </div>
                {referenceOptions.map((option, i) => optionButton(option, sessionOptions.length + i))}
                {!referenceOptions.length &&
                  note(referencesFailed ? "Could not load references. Close and type @ to retry." : referencesLoading ? "Loading…" : project ? "No matching branches" : "No matching sessions or projects")}
              </div>
            )}
          </div>
        </div>
      )}
      <ArtifactReferenceChipContext.Provider value={chipStore}>
        <PlainTextPlugin
          contentEditable={
            placeholder ? (
              <ContentEditable {...editableProps} aria-placeholder={placeholder} placeholder={<div className="prompt-editor-placeholder">{placeholder}</div>} />
            ) : (
              <ContentEditable {...editableProps} />
            )
          }
          ErrorBoundary={LexicalErrorBoundary}
        />
      </ArtifactReferenceChipContext.Provider>
      <HistoryPlugin />
    </>
  );
}

const LexicalPromptEditor = forwardRef<PromptEditorHandle, PromptEditorProps>(function LexicalPromptEditor(props, ref) {
  const [initialConfig] = useState(
    (): InitialConfigType => ({
      namespace: "r5d-prompt",
      nodes: [ArtifactReferenceNode, SessionMentionNode],
      theme: { paragraph: "prompt-editor-paragraph" },
      editable: !props.disabled,
      onError: (error) => console.error("Prompt editor error", error),
      editorState: () => $setPromptText(props.value, props.sessionId),
    }),
  );
  return (
    <LexicalComposer initialConfig={initialConfig}>
      <PromptEditorBody {...props} handle={ref} />
    </LexicalComposer>
  );
});

/** If the editor itself fails, the prompt stays editable in a plain text field. */
class PromptEditorBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("The prompt editor failed; showing a plain text field", error, info.componentStack);
  }

  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

const PromptTextareaFallback = forwardRef<HTMLTextAreaElement, PromptEditorProps>(function PromptTextareaFallback(props, ref) {
  const { value, onValueChange, placeholder, disabled, className, onKeyDown, onPasteFiles } = props;
  return (
    <textarea
      ref={ref}
      className={cn("prompt-editor-fallback", className)}
      value={value}
      placeholder={placeholder}
      disabled={disabled}
      {...(props["aria-labelledby"] ? { "aria-labelledby": props["aria-labelledby"] } : { "aria-label": props["aria-label"] ?? "Message" })}
      onChange={(event) => onValueChange(event.target.value)}
      onKeyDown={(event) => {
        if (!event.nativeEvent.isComposing && onKeyDown?.(event.nativeEvent)) event.preventDefault();
      }}
      onPaste={(event) => {
        const files = clipboardFiles(event.clipboardData);
        if (!files.length || !onPasteFiles) return;
        event.preventDefault();
        onPasteFiles(files);
      }}
    />
  );
});

function insertIntoTextarea(textarea: HTMLTextAreaElement | null, onValueChange: (value: string) => void, text: string): boolean {
  if (!textarea) return false;
  const result = insertTextIntoValueAtCursor(textarea.value, textarea.selectionStart, textarea.selectionEnd, text);
  onValueChange(result.value);
  requestAnimationFrame(() => {
    textarea.focus();
    textarea.setSelectionRange(result.selectionStart, result.selectionEnd);
  });
  return true;
}

export const PromptEditor = forwardRef<PromptEditorHandle, PromptEditorProps>(function PromptEditor(props, ref) {
  const { variant = "composer", disabled = false } = props;
  const lexical = useRef<PromptEditorHandle>(null);
  const fallback = useRef<HTMLTextAreaElement>(null);
  const latest = useRef(props);
  useLayoutEffect(() => {
    latest.current = props;
  });
  useImperativeHandle(
    ref,
    () => ({
      focus() {
        if (lexical.current) lexical.current.focus();
        else fallback.current?.focus();
      },
      insertTextAtCursor(text) {
        return lexical.current ? lexical.current.insertTextAtCursor(text) : insertIntoTextarea(fallback.current, latest.current.onValueChange, text);
      },
      moveCaretToEnd() {
        if (lexical.current) return lexical.current.moveCaretToEnd();
        const textarea = fallback.current;
        textarea?.setSelectionRange(textarea.value.length, textarea.value.length);
      },
      // The plain text field takes another tab's text through its `value`.
      syncText(text) {
        return lexical.current ? lexical.current.syncText(text) : false;
      },
      isComposing() {
        return lexical.current?.isComposing() ?? false;
      },
    }),
    [],
  );
  const dataAttributes = Object.fromEntries(Object.entries(props).filter(([name]) => name.startsWith("data-")));
  return (
    <div {...dataAttributes} className="prompt-editor" data-variant={variant} data-disabled={disabled ? "" : undefined}>
      <PromptEditorBoundary fallback={<PromptTextareaFallback ref={fallback} {...props} />}>
        <LexicalPromptEditor ref={lexical} {...props} />
      </PromptEditorBoundary>
    </div>
  );
});
