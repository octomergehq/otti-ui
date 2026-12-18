/**
 * Code with syntax highlighting (src/lib/syntax-highlight.ts), as the `<code>` of a `<pre>`: its text is the code's,
 * so selecting and copying it gives the code. It shows plain until the highlighter has loaded, and stays plain where
 * the highlighter can't colour it. `mark` marks each place a value appears in it, such as an enrollment token.
 */
import { Fragment, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { highlightCode, loadHighlighter, loadedHighlighter, type CodeLanguage, type CodeSegment, type Highlighter } from "@/lib/syntax-highlight";

const MARK_CLASS = "rounded-sm bg-amber-500/20 px-0.5 text-amber-900 dark:text-amber-200";
/** A segment's colour in both themes, the light one alone or the dark one alone: each theme's colour is a custom
 * property, which the page's light or dark scheme picks; without one, the text takes the page's colour there. */
const COLOUR_CLASSES = {
  both: "text-(--code-light) dark:text-(--code-dark)",
  light: "text-(--code-light) dark:text-inherit",
  dark: "dark:text-(--code-dark)",
} as const;

function renderSegment(segment: CodeSegment, key: number): ReactNode {
  if (segment.mark)
    return (
      <mark key={key} className={MARK_CLASS}>
        {segment.text}
      </mark>
    );
  if (!segment.light && !segment.dark) return segment.text;
  const style = { "--code-light": segment.light, "--code-dark": segment.dark } as CSSProperties;
  return (
    <span key={key} style={style} className={COLOUR_CLASSES[segment.light ? (segment.dark ? "both" : "light") : "dark"]}>
      {segment.text}
    </span>
  );
}

export function HighlightedCode({ code, language, mark, className }: { code: string; language: CodeLanguage; mark?: string; className?: string }) {
  const [highlighter, setHighlighter] = useState<Highlighter | null>(loadedHighlighter);
  useEffect(() => {
    if (highlighter) return;
    let current = true;
    loadHighlighter().then(
      (loaded) => {
        if (current) setHighlighter(loaded);
      },
      // The code stays plain.
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [highlighter]);
  const lines = useMemo(() => highlightCode(highlighter, code, language, mark), [highlighter, code, language, mark]);
  return (
    <code className={className}>
      {lines.map((line, index) => (
        <Fragment key={index}>
          {index > 0 ? "\n" : null}
          {line.map(renderSegment)}
        </Fragment>
      ))}
    </code>
  );
}
