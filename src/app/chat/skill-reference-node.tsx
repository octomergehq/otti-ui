/**
 * A skill a message names, shown in the prompt editors and in sent messages
 * as a chip [/deploy]. In an editor it is one atomic inline node, like a file
 * chip (artifact-reference-node.tsx): as text (the prompt's value, what the
 * agent reads) it is its reference (shared/skill-references.ts), Backspace
 * removes it whole and undo brings it back.
 */
import { Component, createContext, useContext, type ErrorInfo, type JSX, type ReactNode } from "react";
import { DecoratorNode, type DOMConversionMap, type DOMExportOutput, type LexicalNode, type NodeKey, type SerializedLexicalNode, type Spread } from "lexical";
import { skillReferenceText, type SkillReference } from "../../../shared/skill-references";
import type { ChatSkill } from "./skill-data";

export type SerializedSkillReferenceNode = Spread<{ name: string; path: string; scope: SkillReference["scope"] }, SerializedLexicalNode>;

export class SkillReferenceNode extends DecoratorNode<JSX.Element> {
  __reference: SkillReference;

  static override getType(): string {
    return "skill-reference";
  }

  static override clone(node: SkillReferenceNode): SkillReferenceNode {
    return new SkillReferenceNode(node.__reference, node.__key);
  }

  static override importJSON({ name, path, scope }: SerializedSkillReferenceNode): SkillReferenceNode {
    return $createSkillReferenceNode({ name, path, scope });
  }

  /** Pastes are plain text, where references become chips; no HTML import. */
  static override importDOM(): DOMConversionMap | null {
    return null;
  }

  constructor(reference: SkillReference, key?: NodeKey) {
    super(key);
    this.__reference = reference;
  }

  override exportJSON(): SerializedSkillReferenceNode {
    return { ...super.exportJSON(), ...this.getLatest().__reference };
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
    element.textContent = this.getTextContent();
    return { element };
  }

  override getTextContent(): string {
    return skillReferenceText(this.getLatest().__reference);
  }

  override isInline(): true {
    return true;
  }

  /** Arrow keys move over a chip, and Backspace removes it, instead of selecting it. */
  override isKeyboardSelectable(): false {
    return false;
  }

  override decorate(): JSX.Element {
    const { name, path } = this.__reference;
    return (
      <ChipBoundary fallback={<SkillChip name={name} />}>
        <EditorSkillChip name={name} path={path} />
      </ChipBoundary>
    );
  }
}

export function $createSkillReferenceNode({ name, path, scope }: SkillReference): SkillReferenceNode {
  return new SkillReferenceNode({ name, path, scope });
}

export function $isSkillReferenceNode(node: LexicalNode | null | undefined): node is SkillReferenceNode {
  return node instanceof SkillReferenceNode;
}

/** The skills the chat has now, by the path a message names them by; null while they aren't known. The editor sets it. */
export const KnownSkillsContext = createContext<ReadonlyMap<string, ChatSkill> | null>(null);

/** An editor's chip: its tooltip says what the skill is for, and one the chat no longer has (or another project's) is crossed out. */
function EditorSkillChip({ name, path }: { name: string; path: string }) {
  const known = useContext(KnownSkillsContext);
  const skill = known?.get(path);
  if (known && !skill) return <SkillChip name={name} title="This chat has no such skill now. Remove it, or pick another." gone />;
  return <SkillChip name={name} title={skill?.description} />;
}

/** The chip itself. Clicks on it neither move the caret nor take the focus from an editor's text. */
export function SkillChip({ name, title, gone = false }: { name: string; title?: string; gone?: boolean }) {
  return (
    <span className="skill-chip font-mono" data-state={gone ? "gone" : undefined} title={title} onMouseDown={(event) => event.preventDefault()}>
      <span className="skill-chip-name">/{name}</span>
    </span>
  );
}

/** A chip that fails to render shows its skill's name; the editor stays usable. */
class ChipBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("A skill's chip failed to render", error, info.componentStack);
  }

  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
