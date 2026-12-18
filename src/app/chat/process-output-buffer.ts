export const MAX_PROCESS_OUTPUT_CHARACTERS = 500_000;

export type ProcessStream = "stdout" | "stderr";

/** Text one stream wrote: a run of output between writes of the other stream. */
export type ProcessOutputChunk = { stream: ProcessStream; text: string };

/**
 * A command's output as its terminal shows it: both streams in the order the process wrote them (the server's
 * `chunks`; from a worker that did not record the order, each read's stdout and then its stderr), consecutive text of
 * one stream in one chunk. The oldest text gives way past `maxCharacters` (`omittedCharacters`).
 */
export type ProcessOutputBuffer = {
  chunks: ProcessOutputChunk[];
  /** Characters of all chunks together. */
  length: number;
  omittedCharacters: number;
};

export function createProcessOutputBuffer(): ProcessOutputBuffer {
  return { chunks: [], length: 0, omittedCharacters: 0 };
}

/** The buffer with `chunks` added at its end, its oldest text dropped past `maxCharacters`. */
export function appendProcessOutput(
  current: ProcessOutputBuffer,
  chunks: readonly ProcessOutputChunk[],
  maxCharacters = MAX_PROCESS_OUTPUT_CHARACTERS,
): ProcessOutputBuffer {
  const added = chunks.filter((chunk) => chunk.text);
  if (!added.length) return current;
  const next = current.chunks.slice();
  let length = current.length;
  for (const chunk of added) {
    const last = next.at(-1);
    if (last?.stream === chunk.stream) next[next.length - 1] = { stream: chunk.stream, text: last.text + chunk.text };
    else next.push(chunk);
    length += chunk.text.length;
  }
  let omitted = current.omittedCharacters;
  const limit = Math.max(1, maxCharacters);
  while (length > limit && next.length) {
    const first = next[0]!;
    const excess = length - limit;
    if (first.text.length <= excess) {
      next.shift();
      length -= first.text.length;
      omitted += first.text.length;
    } else {
      next[0] = { stream: first.stream, text: first.text.slice(excess) };
      length -= excess;
      omitted += excess;
    }
  }
  return { chunks: next, length, omittedCharacters: omitted };
}

/** All of the output's text, both streams in their order. */
export function processOutputText(buffer: Pick<ProcessOutputBuffer, "chunks">): string {
  return buffer.chunks.map((chunk) => chunk.text).join("");
}

/** The last `characters` of the output (cut at a line's start when one is near), for a tail that never lays out a long buffer. */
export function processOutputTail(buffer: ProcessOutputBuffer, characters: number): { chunks: ProcessOutputChunk[]; cut: boolean } {
  if (buffer.length <= characters) return { chunks: buffer.chunks, cut: false };
  const chunks: ProcessOutputChunk[] = [];
  let left = characters;
  for (let index = buffer.chunks.length - 1; index >= 0 && left > 0; index--) {
    const chunk = buffer.chunks[index]!;
    if (chunk.text.length <= left) {
      chunks.unshift(chunk);
      left -= chunk.text.length;
    } else {
      let text = chunk.text.slice(chunk.text.length - left);
      // Start at a whole line when one starts within the first few hundred characters.
      const newline = text.indexOf("\n");
      if (newline >= 0 && newline < 400) text = text.slice(newline + 1);
      if (text) chunks.unshift({ stream: chunk.stream, text });
      left = 0;
    }
  }
  return { chunks, cut: true };
}
