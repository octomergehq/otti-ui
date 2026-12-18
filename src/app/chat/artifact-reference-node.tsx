/**
 * A reference to a file in the conversation's artifacts folder, shown in the
 * prompt editors as a chip [icon findings.md ×]. The chip is one atomic
 * inline node: as text (copy, the prompt's value) it is its reference, such as
 * `[$OTTI_ROOT/artifacts/$OTTI_SESSION_ID/findings.md]`.
 */
import { Component, createContext, useContext, useRef, useSyncExternalStore, type ErrorInfo, type JSX, type ReactNode } from "react";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import {
  $getNodeByKey,
  $getRoot,
  $getSelection,
  $isElementNode,
  $isLineBreakNode,
  $isRangeSelection,
  $isTextNode,
  DecoratorNode,
  type DOMConversionMap,
  type DOMExportOutput,
  type LexicalNode,
  type NodeKey,
  type PointType,
  type SerializedLexicalNode,
  type Spread,
  type TextNode,
} from "lexical";
import { File, Image, X } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { ArtifactReferenceActions } from "./prompt-editor";
import { focusPromptEditor } from "./prompt-editor-focus";
import { previewableName } from "./worker-file-preview";

export type SerializedArtifactReferenceNode = Spread<{ filename: string; reference: string }, SerializedLexicalNode>;

const IMAGE_FILE = /\.(apng|avif|bmp|gif|heic|heif|ico|jpe?g|png|svg|tiff?|webp)$/i;

export class ArtifactReferenceNode extends DecoratorNode<JSX.Element> {
  __filename: string;
  __reference: string;

  static override getType(): string {
    return "artifact-reference";
  }

  static override clone(node: ArtifactReferenceNode): ArtifactReferenceNode {
    return new ArtifactReferenceNode(node.__filename, node.__reference, node.__key);
  }

  static override importJSON(json: SerializedArtifactReferenceNode): ArtifactReferenceNode {
    return $createArtifactReferenceNode(json.filename, json.reference);
  }

  /** Pastes are plain text, where references become chips; no HTML import. */
  static override importDOM(): DOMConversionMap | null {
    return null;
  }

  constructor(filename: string, reference: string, key?: NodeKey) {
    super(key);
    this.__filename = filename;
    this.__reference = reference;
  }

  override exportJSON(): SerializedArtifactReferenceNode {
    return { ...super.exportJSON(), filename: this.__filename, reference: this.__reference };
  }

  override createDOM(): HTMLElement {
    const host = document.createElement("span");
    host.className = "prompt-chip-host";
    return host;
  }

  override updateDOM(): false {
    return false;
  }

  /** Copied as HTML, a chip is its reference text. */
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

  /** Arrow keys move over a chip instead of selecting it. */
  override isKeyboardSelectable(): false {
    return false;
  }

  getFilename(): string {
    return this.getLatest().__filename;
  }

  override decorate(): JSX.Element {
    const fallback = (
      <span className="prompt-chip" title={this.__reference}>
        {this.__filename}
      </span>
    );
    return (
      <ChipBoundary fallback={fallback}>
        <ArtifactReferenceChip nodeKey={this.__key} filename={this.__filename} reference={this.__reference} />
      </ChipBoundary>
    );
  }
}

export function $createArtifactReferenceNode(filename: string, reference: string): ArtifactReferenceNode {
  return new ArtifactReferenceNode(filename, reference);
}

export function $isArtifactReferenceNode(node: LexicalNode | null | undefined): node is ArtifactReferenceNode {
  return node instanceof ArtifactReferenceNode;
}

/** The chips in the editor, optionally only those naming `filename`. */
export function $artifactReferenceNodes(filename?: string): ArtifactReferenceNode[] {
  const nodes: ArtifactReferenceNode[] = [];
  for (const block of $getRoot().getChildren()) {
    if (!$isElementNode(block)) continue;
    for (const child of block.getChildren())
      if ($isArtifactReferenceNode(child) && (filename === undefined || child.getFilename() === filename)) nodes.push(child);
  }
  return nodes;
}

const endsWithSpace = (node: LexicalNode | null): node is TextNode => $isTextNode(node) && node.getTextContent().endsWith(" ");
const startsWithSpace = (node: LexicalNode | null): node is TextNode => $isTextNode(node) && node.getTextContent().startsWith(" ");

/** Remove one space at the start or end of a text node, keeping selection offsets in it valid. */
function $trimSpace(node: TextNode, at: "start" | "end"): void {
  const text = node.getTextContent();
  const index = at === "start" ? 0 : text.length - 1;
  if (text.length <= 1) {
    node.remove();
    return;
  }
  const selection = $getSelection();
  if ($isRangeSelection(selection)) {
    for (const point of [selection.anchor, selection.focus] satisfies PointType[])
      if (point.type === "text" && point.key === node.getKey() && point.offset > index) point.set(point.key, point.offset - 1, "text");
  }
  node.setTextContent(text.slice(0, index) + text.slice(index + 1));
}

/**
 * Remove a chip the way `removeArtifactReferences` removes its text: a
 * reference on a line of its own takes its line with it; one between words
 * leaves one space.
 */
export function $removeArtifactReferenceNode(node: ArtifactReferenceNode): void {
  const previous = node.getPreviousSibling();
  const next = node.getNextSibling();
  const lineStart = previous === null || $isLineBreakNode(previous);
  const lineEnd = next === null || $isLineBreakNode(next);
  if (lineStart && lineEnd) {
    if ($isLineBreakNode(next)) next.remove();
    else if ($isLineBreakNode(previous)) previous.remove();
  } else if (endsWithSpace(previous) && (lineEnd || startsWithSpace(next))) {
    $trimSpace(previous, "end");
  } else if (lineStart && startsWithSpace(next)) {
    $trimSpace(next, "start");
  }
  node.remove();
}

/** A chip that fails to render shows its file name; the editor stays usable. */
class ChipBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("An artifact reference chip failed to render", error, info.componentStack);
  }

  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

type FileDescription = ReturnType<ArtifactReferenceActions["describe"]>;

function describe(references: ArtifactReferenceActions | undefined, filename: string): FileDescription | null {
  if (!references) return null;
  try {
    return references.describe(filename);
  } catch (error) {
    console.error("Could not describe a referenced file", error);
    return { state: "unknown" };
  }
}

/** What a chip shows, as a string so that an unchanged view is equal by value. */
type ChipView = [state: FileDescription["state"] | null, title: string | null, canPreview: boolean, canDelete: boolean, disabled: boolean];

/**
 * What the chips of one editor act through. The editor updates it after every
 * render; a chip re-renders only when its own view changes, so typing does not
 * re-render every chip.
 */
export class ArtifactReferenceChipStore {
  private current: { references: ArtifactReferenceActions | undefined; disabled: boolean } = { references: undefined, disabled: false };
  private readonly listeners = new Set<() => void>();

  update(references: ArtifactReferenceActions | undefined, disabled: boolean): void {
    this.current = { references, disabled };
    for (const listener of this.listeners) listener();
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** The latest actions, for event handlers. */
  references(): ArtifactReferenceActions | undefined {
    return this.current.references;
  }

  view(filename: string): string {
    const { references, disabled } = this.current;
    const description = describe(references, filename);
    const view: ChipView = [description?.state ?? null, description?.title ?? null, !!references, !!references?.deleteFile, disabled];
    return JSON.stringify(view);
  }
}

export const ArtifactReferenceChipContext = createContext(new ArtifactReferenceChipStore());

function ArtifactReferenceChip({ nodeKey, filename, reference }: { nodeKey: NodeKey; filename: string; reference: string }) {
  const [editor] = useLexicalComposerContext();
  const store = useContext(ArtifactReferenceChipContext);
  const view = useSyncExternalStore(store.subscribe, () => store.view(filename));
  const [state, description, canPreview, hasDelete, disabled] = JSON.parse(view) as ChipView;
  // Whether the text had focus when the menu opened: closing the menu returns it there.
  const editorWasFocused = useRef(false);
  const canDeleteFile = hasDelete && state !== "unknown";
  const detail = description ?? (state === "unknown" ? "Not in this conversation's attachments" : null);
  const title = detail ? `${reference}\n${detail}` : reference;
  const Icon = IMAGE_FILE.test(filename) ? Image : File;

  const removeReference = () => {
    editor.update(() => {
      const node = $getNodeByKey(nodeKey);
      if ($isArtifactReferenceNode(node)) $removeArtifactReferenceNode(node);
    });
  };

  const deleteFile = async () => {
    const remove = store.references()?.deleteFile;
    if (!remove) return;
    let deleted = false;
    try {
      deleted = await remove(filename);
    } catch (error) {
      console.error(`Could not delete ${filename}`, error);
    }
    if (!deleted) return;
    editor.update(() => {
      for (const node of $artifactReferenceNodes(filename)) $removeArtifactReferenceNode(node);
    });
  };

  return (
    // Clicks on a chip neither move the caret nor take focus from the text.
    <span className="prompt-chip" data-file-state={state ?? undefined} title={title} onMouseDown={(event) => event.preventDefault()}>
      <Icon className="prompt-chip-icon" aria-hidden="true" />
      {canPreview ? (
        <button
          type="button"
          tabIndex={-1}
          className="prompt-chip-name"
          // A file on this device shows in the viewer; an uploaded one no preview shows downloads.
          aria-label={`${state !== "pending" && !previewableName(filename) ? "Download" : "Preview"} ${filename}`}
          onClick={() => store.references()?.preview(filename)}
        >
          {filename}
        </button>
      ) : (
        <span className="prompt-chip-name">{filename}</span>
      )}
      <DropdownMenu
        onOpenChange={(open) => {
          if (!open) return;
          const root = editor.getRootElement();
          editorWasFocused.current = !!root && root.contains(document.activeElement);
        }}
      >
        <DropdownMenuTrigger asChild disabled={disabled}>
          <button type="button" tabIndex={-1} className="prompt-chip-menu" aria-label={`Reference options for ${filename}`}>
            <X aria-hidden="true" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          side="top"
          align="start"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (editorWasFocused.current) focusPromptEditor(editor);
          }}
        >
          <DropdownMenuItem onSelect={removeReference}>Remove reference</DropdownMenuItem>
          {canDeleteFile && (
            <DropdownMenuItem variant="destructive" onSelect={() => void deleteFile()}>
              {state === "pending" ? (
                "Delete file and reference"
              ) : (
                // An uploaded file is deleted from its worker now, not when the message is saved.
                <span className="flex min-w-0 flex-col">
                  <span>Delete file and reference</span>
                  <span className="text-[11px] opacity-80">Deletes the file from its worker right away</span>
                </span>
              )}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </span>
  );
}
