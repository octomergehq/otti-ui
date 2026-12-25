/**
 * A `computer` call's two parts in the transcript: the steps an agent asked
 * for on the screen of one of the user's computers, in words, and what it was
 * answered: which step failed and why, the screenshot, the text on the screen.
 *
 * Both come from stored calls and results, read with `computer-tool.ts`: a
 * shape it doesn't know shows as raw JSON instead (tool-parts.tsx,
 * tool-results.tsx).
 */
import type { ReactNode } from "react";
import { AlertCircle, CheckCircle } from "lucide-react";
import { computerHits, computerStepWords, ComputerToolResult, ComputerToolStep, type ComputerToolResult as ComputerResult } from "../../../shared/computer-tool";
import { isToolRecord } from "./invalid-tool";
import { CodeBox, DetailList, PartNote, type CodeRow } from "./tool-code-box";

/** A step in full: what is typed keeps its lines, and a click on a point says what was there. */
const stepText = (step: ComputerToolStep, hit?: string) => (step.action === "type" ? `type “${step.text ?? ""}”` : `${computerStepWords(step, "asked", 300)}${hit ? `, on “${hit}”` : ""}`);

/** The steps, numbered. The one that failed is marked, and those after it, which didn't run, are dimmed. While the model
 * writes the call, the steps it has finished. The computer is the one the call names, else the one that answered it
 * (`names`: where the chat names workers, after which computers are named). */
export function ComputerCallInput({ input, output, names }: { input: Record<string, unknown>; output?: unknown; names: boolean }): ReactNode {
  const result = ComputerToolResult.safeParse(output), failed = result.success ? result.data.failed?.step : undefined;
  const computer = typeof input.computer === "string" && input.computer ? input.computer : names && result.success ? result.data.computer : undefined;
  const hits = computerHits(output);
  const steps = (Array.isArray(input.steps) ? input.steps : []).flatMap((entry) => {
    const step = ComputerToolStep.safeParse(entry);
    return step.success ? [step.data] : [];
  });
  const rows = steps.map((step, index): CodeRow => ({
    gutter: String(index + 1),
    content: stepText(step, hits.get(index + 1)),
    ...(failed === index + 1 ? { tone: "failure" as const } : failed !== undefined && index >= failed ? { tone: "dim" as const } : {}),
  }));
  return (
    <div className="min-w-0">
      {rows.length ? <CodeBox rows={rows} expansionKey="steps" /> : null}
      <DetailList
        {...(rows.length ? {} : { className: "mt-0" })}
        items={[
          ["computer", computer],
          ["look", typeof input.look === "string" ? input.look : "screenshot"],
        ]}
      />
    </div>
  );
}

/** What came back. `image` is the screenshot's preview. */
export function ComputerResultView({ result, image }: { result: ComputerResult; image: ReactNode }): ReactNode {
  const { failed, notes, text, lookError, ran, message } = result;
  if (result.code) return <PartNote>{message ?? "The user has the screen: nothing was done."}</PartNote>;
  return (
    <div className="min-w-0 space-y-1.5">
      {failed ? (
        <PartNote icon={<AlertCircle />} tone="failure">
          Step {failed.step}: {failed.error}
        </PartNote>
      ) : null}
      {notes?.map((note, index) => <PartNote key={index}>{note}</PartNote>)}
      {image}
      {text !== undefined ? text ? <CodeBox label="text on the screen" text={text} expansionKey="screen-text" /> : <PartNote>No text on the screen</PartNote> : null}
      {lookError ? <PartNote tone="warning">{lookError}</PartNote> : null}
      {!failed && !image && text === undefined && !lookError ? (
        <PartNote icon={<CheckCircle />} tone="addition">
          {ran === 1 ? "The step ran" : ran ? `All ${ran} steps ran` : "Done"}
        </PartNote>
      ) : null}
    </div>
  );
}

/** Whether a stored result is one of the tool's, for the renderer that picks the view. */
export function computerResult(value: unknown): ComputerResult | null {
  const result = isToolRecord(value) ? ComputerToolResult.safeParse(value) : null;
  return result?.success ? result.data : null;
}
