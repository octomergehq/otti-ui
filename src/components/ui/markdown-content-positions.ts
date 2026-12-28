type Point = { line: number; column: number; offset?: number };
type HastNode = { type: string; tagName?: string; value?: string; properties?: Record<string, unknown>; children?: HastNode[]; position?: { start: Point; end: Point } };

/**
 * Streamdown renders an element again only when its place in the source changes (its components are memoized on the
 * node's start and end positions): it was made for streamed text, which only grows. Text that is replaced by other text
 * of the same length keeps every element where it was, and the old text would stay on screen. This rehype step, last,
 * writes a hash of each element's content (its text, its properties and its children's hashes) into its position's end
 * column, so that a change renders again exactly the elements it changed, and nothing else (a code block elsewhere keeps
 * its highlighting).
 */
export function rehypeContentPositions() {
  const visit = (node: HastNode): number => {
    let hash = 2166136261;
    const mix = (text: string) => {
      for (let index = 0; index < text.length; index++) {
        hash ^= text.charCodeAt(index);
        hash = Math.imul(hash, 16777619);
      }
    };
    mix(`${node.type}:${node.tagName ?? ""}`);
    if (typeof node.value === "string") mix(node.value);
    if (node.properties) mix(JSON.stringify(node.properties));
    for (const child of node.children ?? []) mix(String(visit(child)));
    hash >>>= 0;
    if (node.type === "element") {
      const start = node.position?.start ?? { line: 0, column: 0 };
      const end = node.position?.end ?? { line: 0, column: 0 };
      node.position = { start: { ...start }, end: { ...end, column: hash } };
    }
    return hash;
  };
  return (tree: HastNode) => {
    visit(tree);
  };
}
