import { useMemo, type CSSProperties, type ReactNode } from "react";
import { parseTerminalOutput, type TerminalTextSegment, type TerminalTextStyle } from "@/lib/terminal-output";

/**
 * ANSI colors whose palette values miss 4.5:1 on the light theme map to the
 * transcript's tones instead: green to the addition tone and red to
 * the failure tone, in both themes. Dim text uses `muted-foreground`, never
 * opacity.
 */
const TONE_CLASSES: Record<string, string> = {
  "var(--ansi-green)": "text-emerald-700 dark:text-emerald-400",
  "var(--ansi-bright-green)": "text-emerald-700 dark:text-emerald-400",
  "var(--ansi-red)": "text-red-600 dark:text-red-400",
  "var(--ansi-bright-red)": "text-red-600 dark:text-red-400",
};

function segmentStyle(style: TerminalTextStyle): { style: CSSProperties; className?: string } {
  const foreground = style.inverse ? (style.background ?? "var(--background)") : style.foreground;
  const background = style.inverse ? (style.foreground ?? "var(--foreground)") : style.background;
  const decorations = [style.underline ? "underline" : "", style.strikethrough ? "line-through" : ""].filter(Boolean);
  const toneClass = !style.inverse && foreground ? TONE_CLASSES[foreground] : undefined;
  const color = toneClass ? undefined : foreground ?? (style.dim ? "var(--muted-foreground)" : undefined);
  return {
    style: {
      ...(color ? { color } : {}),
      ...(background ? { backgroundColor: background } : {}),
      ...(style.bold ? { fontWeight: 700 } : {}),
      ...(style.italic ? { fontStyle: "italic" } : {}),
      ...(decorations.length > 0 ? { textDecorationLine: decorations.join(" ") } : {}),
      ...(style.hidden ? { visibility: "hidden" } : {}),
    },
    ...(toneClass ? { className: toneClass } : {}),
  };
}

/** Styled segments as React nodes (plain strings for unstyled text). */
export function renderAnsiSegments(segments: ReadonlyArray<TerminalTextSegment>): ReactNode[] {
  return segments.map((segment, index) => {
    if (Object.keys(segment.style).length === 0) return segment.text;
    const { style, className } = segmentStyle(segment.style);
    return (
      <span key={index} style={style} className={className}>
        {segment.text}
      </span>
    );
  });
}

/** Terminal output split into lines of styled segments, after the terminal's own rewrites (carriage returns, cursor moves). */
export function ansiLines(text: string): TerminalTextSegment[][] {
  const lines: TerminalTextSegment[][] = [[]];
  for (const segment of parseTerminalOutput(text)) {
    const parts = segment.text.split("\n");
    parts.forEach((part, index) => {
      if (index > 0) lines.push([]);
      if (part) lines[lines.length - 1]!.push({ text: part, style: segment.style });
    });
  }
  if (lines.length > 1 && lines[lines.length - 1]!.length === 0) lines.pop();
  return lines;
}

export function AnsiOutput({ text, className }: { text: string; className?: string }) {
  const segments = useMemo(() => parseTerminalOutput(text), [text]);
  return <pre className={className}>{renderAnsiSegments(segments)}</pre>;
}
