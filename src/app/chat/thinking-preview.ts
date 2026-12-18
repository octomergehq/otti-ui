export interface StreamingThinkingPreview {
  label: string;
  content: string;
  hasHiddenContent: boolean;
}

interface ThinkingSectionHeader {
  label: string;
  start: number;
  end: number;
}

interface MarkdownFence {
  marker: "`" | "~";
  length: number;
}

const FALLBACK_THINKING_LABEL = "Thinking...";

function parseFence(line: string): MarkdownFence | undefined {
  const match = /^ {0,3}(`{3,}|~{3,})/.exec(line);
  const fence = match?.[1];
  if (!fence) return undefined;

  return {
    marker: fence[0] as MarkdownFence["marker"],
    length: fence.length,
  };
}

function closesFence(line: string, fence: MarkdownFence): boolean {
  const match = /^ {0,3}(`+|~+)[\t ]*$/.exec(line);
  const marker = match?.[1];
  return Boolean(marker && marker[0] === fence.marker && marker.length >= fence.length);
}

function stripSurroundingStrongMarkup(value: string): string {
  const trimmed = value.trim();

  for (const delimiter of ["**", "__"] as const) {
    if (trimmed.startsWith(delimiter) && trimmed.endsWith(delimiter) && trimmed.length > delimiter.length * 2) {
      return trimmed.slice(delimiter.length, -delimiter.length).trim();
    }
  }

  return trimmed;
}

function parseHeaderLabel(line: string): string | undefined {
  const atxHeading = /^ {0,3}#{1,6}(?:[\t ]+|$)(.*)$/.exec(line);
  if (atxHeading) {
    const headingContent = (atxHeading[1] ?? "").replace(/[\t ]+#+[\t ]*$/, "");
    const label = stripSurroundingStrongMarkup(headingContent);
    return label || undefined;
  }

  const boldLabel = /^ {0,3}(\*\*|__)(.+)\1[\t ]*$/.exec(line);
  const label = boldLabel?.[2]?.trim();
  return label || undefined;
}

function findLatestHeader(markdown: string): ThinkingSectionHeader | undefined {
  const linePattern = /[^\r\n]*(?:\r\n|\r|\n|$)/g;
  let activeFence: MarkdownFence | undefined;
  let latestHeader: ThinkingSectionHeader | undefined;

  for (const match of markdown.matchAll(linePattern)) {
    const rawLine = match[0];
    if (!rawLine) break;

    const line = rawLine.replace(/(?:\r\n|\r|\n)$/, "");

    if (activeFence) {
      if (closesFence(line, activeFence)) activeFence = undefined;
      continue;
    }

    const openingFence = parseFence(line);
    if (openingFence) {
      activeFence = openingFence;
      continue;
    }

    const label = parseHeaderLabel(line);
    if (label) {
      latestHeader = {
        label,
        start: match.index,
        end: match.index + rawLine.length,
      };
    }
  }

  return latestHeader;
}

function trimLeadingBlankLines(value: string): string {
  return value.replace(/^(?:[\t ]*(?:\r\n|\r|\n))+/, "");
}

export function getStreamingThinkingPreview(thinking: string): StreamingThinkingPreview {
  const latestHeader = findLatestHeader(thinking);
  if (!latestHeader) {
    return {
      label: FALLBACK_THINKING_LABEL,
      content: thinking,
      hasHiddenContent: false,
    };
  }

  return {
    label: latestHeader.label,
    content: trimLeadingBlankLines(thinking.slice(latestHeader.end)),
    hasHiddenContent: thinking.slice(0, latestHeader.start).trim().length > 0,
  };
}
