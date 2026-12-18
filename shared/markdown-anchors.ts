/**
 * GitHub-style heading slugs and Markdown section/anchor lookup, shared across
 * rendered Markdown previews and source viewers (Monaco) with no dependencies.
 */

/**
 * GitHub-compatible heading slug (`github-slugger` rules): lowercased, keeping
 * letters, combining marks, digits, connector punctuation (such as `_`),
 * hyphens and spaces, then turning each space into `-`. Consecutive hyphens
 * are preserved (e.g. `Admin → Billing` -> `admin--billing`).
 */
export function markdownHeadingSlug(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, "")
    .replace(/ /g, "-");
}

/**
 * Collapses repeated hyphens and trims edge hyphens so links like `#api-auth`
 * also match headings like `## API & Auth` (whose exact GitHub slug is
 * `api--auth`) when no exact slug matches.
 */
export function normalizeMarkdownAnchor(value: string): string {
  return markdownHeadingSlug(value).replace(/-+/g, "-").replace(/^-|-$/g, "");
}

/**
 * Stateful per-document heading slugger matching GitHub's duplicate numbering:
 * `setup`, `setup-1`, `setup-2`, …
 */
export function createMarkdownSlugger() {
  const seen = new Set<string>();
  return {
    slug(text: string): string {
      const base = markdownHeadingSlug(text);
      let candidate = base;
      let suffix = 0;
      while (seen.has(candidate)) {
        suffix += 1;
        candidate = `${base}-${suffix}`;
      }
      seen.add(candidate);
      return candidate;
    },
  };
}

/** Strip inline Markdown formatting from a heading line to approximate its rendered text. */
function stripInlineMarkdown(raw: string): string {
  return raw
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\[[^\]]*\]/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/\\([\\`*_{}[\]()#+\-.!~|])/g, "$1")
    .replace(/\*\*|__|~~|\*/g, "")
    .replace(/(?<![\p{L}\p{N}])_+|_+(?![\p{L}\p{N}])/gu, "")
    .trim();
}

export type MarkdownSectionEntry = {
  line: number;
  slug: string;
  explicitAnchor?: string;
};

/**
 * Fast linear scan of a Markdown document's headings (ATX and Setext) and
 * explicit HTML `id` / `name` anchors, skipping fenced code blocks. Works even
 * on large Markdown files (>100 KB) where full AST rendering is skipped.
 */
export function scanMarkdownSections(content: string): MarkdownSectionEntry[] {
  const lines = content.split(/\r?\n/);
  const slugger = createMarkdownSlugger();
  const entries: MarkdownSectionEntry[] = [];
  let fenceChar = "";
  let fenceLength = 0;

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]!;
    const fence = /^[ \t]{0,3}(`{3,}|~{3,})/.exec(line);
    if (fence) {
      const marker = fence[1]!;
      if (!fenceChar) {
        // Opening backtick fence cannot contain backticks in its info string.
        if (marker[0] !== "`" || !line.slice(fence[0].length).includes("`")) {
          fenceChar = marker[0]!;
          fenceLength = marker.length;
        }
      } else if (marker[0] === fenceChar && marker.length >= fenceLength && /^[ \t]*$/.test(line.slice(fence[0].length))) {
        fenceChar = "";
        fenceLength = 0;
      }
      continue;
    }
    if (fenceChar) continue;

    // ATX heading: `# Title` (optionally with closing `###`).
    const atx = /^[ \t]{0,3}#{1,6}(?:[ \t]+|$)(.*)$/.exec(line);
    if (atx) {
      const raw = atx[1]!.replace(/[ \t]+#+[ \t]*$/, "").trim();
      const text = stripInlineMarkdown(raw);
      const slug = slugger.slug(text);
      const explicit = /\bid=(?:"([^"]+)"|'([^']+)')/i.exec(raw);
      entries.push({ line: index + 1, slug, explicitAnchor: explicit?.[1] ?? explicit?.[2] });
      continue;
    }

    // Setext heading: non-empty paragraph line followed by `===` or `---`.
    if (index + 1 < lines.length && /\S/.test(line) && !/^[ \t]{0,3}(?:>|[-+*][ \t]|\d+[.)][ \t])/.test(line)) {
      const underline = lines[index + 1]!;
      if (/^[ \t]{0,3}(?:=+|-+)[ \t]*$/.test(underline)) {
        const text = stripInlineMarkdown(line.trim());
        entries.push({ line: index + 1, slug: slugger.slug(text) });
        index += 1;
        continue;
      }
    }

    // Explicit HTML anchor (`<a id="foo">`, `<a name="foo">`, `<h2 id="foo">`, etc.).
    const htmlAnchor = /<[a-z][a-z\d-]*\b[^>]*\b(?:id|name)=(?:"([^"]+)"|'([^']+)')/gi;
    let match: RegExpExecArray | null;
    while ((match = htmlAnchor.exec(line)) !== null) {
      const id = (match[1] ?? match[2] ?? "").trim();
      if (id) entries.push({ line: index + 1, slug: "", explicitAnchor: id });
    }
  }

  return entries;
}

/**
 * Pick the best matching candidate for a requested Markdown `#anchor`, using
 * three tiers so exact GitHub slugs win while natural variations still resolve:
 * 1. Exact case-insensitive match against generated slug or explicit HTML anchor.
 * 2. Exact match after slugifying the requested anchor (e.g. `#Key%20Findings`).
 * 3. Match after collapsing repeated hyphens (e.g. `#api-auth` -> `api--auth`).
 */
export function matchMarkdownAnchor<T>(
  candidates: readonly T[],
  anchor: string,
  describe: (item: T) => { slug?: string | null; explicitAnchor?: string | null },
): T | null {
  const trimmed = anchor.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();

  // Tier 1: exact case-insensitive match on slug or explicit HTML id/name.
  for (const item of candidates) {
    const { slug, explicitAnchor } = describe(item);
    if (slug && slug.toLowerCase() === lower) return item;
    if (explicitAnchor && explicitAnchor.toLowerCase() === lower) return item;
  }

  // Tier 2: GitHub-slugified match (handles raw heading text like `#Key Findings`).
  const slugged = markdownHeadingSlug(trimmed);
  if (slugged) {
    for (const item of candidates) {
      const { slug, explicitAnchor } = describe(item);
      if (slug && slug.toLowerCase() === slugged) return item;
      if (explicitAnchor && markdownHeadingSlug(explicitAnchor) === slugged) return item;
    }
  }

  // Tier 3: collapsed-hyphen match (handles `#api-auth` matching `api--auth`).
  const normalized = normalizeMarkdownAnchor(trimmed);
  if (normalized) {
    for (const item of candidates) {
      const { slug, explicitAnchor } = describe(item);
      if (slug && normalizeMarkdownAnchor(slug) === normalized) return item;
      if (explicitAnchor && normalizeMarkdownAnchor(explicitAnchor) === normalized) return item;
    }
  }

  return null;
}

/** The 1-based line number of a Markdown heading or explicit anchor in `content`, or null if absent. */
export function findMarkdownAnchorLine(content: string, anchor: string): number | null {
  const matched = matchMarkdownAnchor(scanMarkdownSections(content), anchor, (entry) => entry);
  return matched ? matched.line : null;
}
