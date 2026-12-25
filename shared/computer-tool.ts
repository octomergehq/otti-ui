/**
 * The `computer` tool, with which an agent sees and uses the screen of one of
 * the user's computers, as a conversation records it: what the agent asked
 * for, and what it was answered. The server checks calls with this, and the
 * chat reads stored calls and results with it.
 */
import { z } from "zod";
import { COMPUTER_LIMITS, COMPUTER_STEP_ACTIONS, COMPUTER_WITH_USER } from "@ricsam/r5d-api/computer";

export const COMPUTER_TOOL = "computer";

/** Left out, null and an empty text are the same: some models fill in every field. */
const text = z.string().nullish().transform((value) => value || undefined);
const number = z
  .union([z.number(), z.string().trim().regex(/^-?\d+(\.\d+)?$/).transform(Number)])
  .nullish()
  .transform((value) => value ?? undefined);

/** A key step whose keys a model wrote as `key` or `keys`, as other computer tools name them, with them as its text. */
function keysAsText(raw: unknown): unknown {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
  const { key, keys, ...step } = raw as Record<string, unknown>, named = key ?? keys;
  if (step.action !== "key" || step.text || !named) return raw;
  return { ...step, text: Array.isArray(named) ? named.join("+") : named };
}
/** One step, its fields as flat as the tool takes them: which ones count depends on the action. */
export const ComputerToolStep = z.preprocess(
  keysAsText,
  z
    .object({
      action: z.enum(COMPUTER_STEP_ACTIONS),
      /** Where, in the pixels of the last screenshot. */
      x: number,
      y: number,
      /** What to type, the keys to press, or words on the screen. */
      text,
      /** Where a drag ends. */
      to_x: number,
      to_y: number,
      /** Modifier keys held during a click, a drag or a scroll. */
      hold: z.union([z.string(), z.array(z.string()).transform((keys) => keys.join("+"))]).nullish().transform((value) => value || undefined),
      direction: z.enum(["up", "down", "left", "right"]).nullish().transform((value) => value ?? undefined),
      amount: number,
      seconds: number,
    })
    .strict(),
);
export type ComputerToolStep = z.infer<typeof ComputerToolStep>;

export const COMPUTER_LOOKS = ["screenshot", "text", "both", "none"] as const;
export const ComputerToolInput = z
  .object({
    computer: text,
    steps: z.array(ComputerToolStep).max(COMPUTER_LIMITS.steps).nullish().transform((steps) => steps ?? []),
    look: z.enum(COMPUTER_LOOKS).nullish().transform((look) => look ?? ("screenshot" as const)),
  })
  .strict();
export type ComputerToolInput = z.infer<typeof ComputerToolInput>;

/** Whether a step's point counts: both numbers, and not the zeros a model fills in beside words. */
export function stepPoint(step: ComputerToolStep): { x: number; y: number } | null {
  if (step.x === undefined || step.y === undefined || (step.text !== undefined && step.x === 0 && step.y === 0)) return null;
  return { x: step.x, y: step.y };
}
/** Where a scroll goes: down unless the step says it, or gives a negative distance. */
export const scrollDirection = (step: ComputerToolStep) => step.direction ?? ((step.amount ?? 0) < 0 ? "up" : "down");
/** Seconds a wait takes: until its words show at most, else exactly. */
export const waitSeconds = (step: ComputerToolStep) => step.seconds || (step.text ? 10 : 1);

const count = z.number().int().nonnegative();
const Size = z.object({ width: z.number().int().positive(), height: z.number().int().positive() });

/** What a call was answered, when it reached the computer. A call that didn't has `error`. */
export const ComputerToolResult = z.object({
  type: z.literal("computer"),
  /** The computer's name. */
  computer: z.string().min(1).max(100),
  /** The user has the screen: nothing was done, and `message` says what to do. Not an error: the agent waits for them. */
  code: z.literal(COMPUTER_WITH_USER).optional(),
  message: z.string().optional(),
  /** How many steps ran, from the first; absent from a call without steps. */
  ran: count.optional(),
  /** The step that failed: those after it didn't run. */
  failed: z.object({ step: z.number().int().positive(), code: z.string().max(64), error: z.string() }).optional(),
  /** What else the agent should know, such as a text that stayed on the clipboard. */
  notes: z.array(z.string()).optional(),
  /** Where the steps that named words pointed, in the screenshot's pixels, and what the clicks on a point hit: `label`
   * is the text that was there. */
  pointed: z.array(z.object({ step: z.number().int().positive(), x: z.number(), y: z.number(), label: z.string().optional() })).optional(),
  /** The size of the screen in the agent's coordinates: the pixels of its screenshots. */
  screen: Size.optional(),
  /** The text on the screen, one line each, after the `x,y` of its middle. */
  text: z.string().optional(),
  /** Why it couldn't look afterwards. */
  lookError: z.string().optional(),
  /** The screenshot: its name in the conversation's artifacts folder, once it was saved there. */
  file: z.string().max(4096).optional(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  mediaType: z.string().max(100).optional(),
  fileSizeBytes: count.optional(),
  /** The bytes model requests deliver. */
  modelImage: z.object({ path: z.string().min(1).max(4096), sha256: z.string().regex(/^[a-f0-9]{64}$/), mediaType: z.string().max(100) }).optional(),
});
export type ComputerToolResult = z.infer<typeof ComputerToolResult>;

/** Text on one line, in quotes, cut to a length. */
const shortened = (value: string, length: number) => {
  const line = value.replace(/\s+/g, " ").trim();
  return `“${line.length > length ? `${line.slice(0, length - 1).trimEnd()}…` : line}”`;
};
/** A step that ran, one that runs now, and one as it was asked for. */
export type ComputerStepForm = "done" | "doing" | "asked";
const VERBS: Record<ComputerToolStep["action"], Record<ComputerStepForm, string>> = {
  click: { done: "clicked", doing: "clicking", asked: "click" },
  double_click: { done: "double-clicked", doing: "double-clicking", asked: "double-click" },
  right_click: { done: "right-clicked", doing: "right-clicking", asked: "right-click" },
  move: { done: "moved to", doing: "moving to", asked: "move to" },
  drag: { done: "dragged", doing: "dragging", asked: "drag" },
  scroll: { done: "scrolled", doing: "scrolling", asked: "scroll" },
  type: { done: "typed", doing: "typing", asked: "type" },
  key: { done: "pressed", doing: "pressing", asked: "press" },
  wait: { done: "waited", doing: "waiting", asked: "wait" },
  password: { done: "typed", doing: "typing", asked: "type" },
};
/** What a step does, in words: its verb, and what it acts on, such as `clicked` and `“Continue”`. A click on a point goes
 * by the text it hit (`hit`), when that is known. */
export function computerStepPhrase(step: ComputerToolStep, form: ComputerStepForm = "done", length = 40, hit?: string): { verb: string; object: string } {
  const verb = VERBS[step.action][form], point = hit ? null : stepPoint(step);
  const at = hit ? shortened(hit, length) : point ? `${point.x}, ${point.y}` : step.text ? shortened(step.text, length) : "";
  const held = step.hold ? ` with ${step.hold} held` : "";
  const object = () => {
    switch (step.action) {
      case "click":
      case "double_click":
      case "right_click":
        return `${point ? "at " : ""}${at}${held}`;
      case "move":
        return at;
      case "drag":
        return `from ${at} to ${step.to_x}, ${step.to_y}${held}`;
      case "scroll":
        return `${scrollDirection(step)}${at ? ` at ${at}` : ""}${held}`;
      case "type":
        return shortened(step.text ?? "", length);
      case "key":
        return step.text ?? "";
      case "wait":
        return step.text ? `for ${shortened(step.text, length)}` : `${waitSeconds(step)} s`;
      case "password":
        return "the VM’s password";
    }
  };
  return { verb, object: object() };
}
export function computerStepWords(step: ComputerToolStep, form: ComputerStepForm = "done", length = 40, hit?: string): string {
  const { verb, object } = computerStepPhrase(step, form, length, hit);
  return `${verb} ${object}`.trim();
}

/** The text a call's clicks on a point hit, by step, from its stored result. */
export function computerHits(stored: unknown): Map<number, string> {
  const result = ComputerToolResult.safeParse(stored);
  return new Map((result.success ? result.data.pointed ?? [] : []).flatMap(({ step, label }) => (label ? [[step, label] as const] : [])));
}

/** A stored call, or null when it isn't one the tool takes. */
export function readComputerCall(input: unknown): ComputerToolInput | null {
  const call = ComputerToolInput.safeParse(input ?? {});
  return call.success ? call.data : null;
}
