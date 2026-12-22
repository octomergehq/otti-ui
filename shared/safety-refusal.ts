/**
 * A safety refusal: the model provider's own safety check stopped a response,
 * before any output or partway through it. The request reached the model and
 * the provider answered, so it is neither a transport failure nor a rejected
 * request, and sending the same thing again is usually refused again.
 *
 * Every provider says it in its own words (a stop reason, a finish reason, a
 * refusal part, an error code); this is the one shape they are read into. It
 * is stored on transcripts, so readers check it with `isSafetyRefusal`.
 * Dependency-free: the server, the CLI and the web app all read it.
 */
export type SafetyRefusal = {
  /** The provider's token for the policy area, such as `cyber`. An open
   * vocabulary: any token may appear, and none when the provider named none. */
  category?: string;
  /** The provider's explanation, written for people. Shown, never parsed. */
  explanation?: string;
};

const CATEGORY = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;
/** The longest explanation that is kept, in characters. */
export const REFUSAL_EXPLANATION_MAX = 600;

/** One line of display text: control characters and runs of white space become a space, and a long text is cut. */
function displayLine(value: string, limit: number): string {
  let line = "";
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0;
    const unusable = code < 0x20 || (code >= 0x7f && code <= 0x9f) || code === 0x2028 || code === 0x2029 || (code >= 0xd800 && code <= 0xdfff);
    line += unusable ? " " : character;
  }
  const characters = Array.from(line.replace(/\s+/g, " ").trim());
  return characters.length > limit ? `${characters.slice(0, limit - 1).join("").trimEnd()}…` : characters.join("");
}

/** A refusal from what a provider reported of it: only a usable category and explanation are kept. */
export function safetyRefusal(reported: { category?: unknown; explanation?: unknown } = {}): SafetyRefusal {
  const category = typeof reported.category === "string" ? reported.category.trim() : "";
  const explanation = typeof reported.explanation === "string" ? displayLine(reported.explanation, REFUSAL_EXPLANATION_MAX) : "";
  return {
    ...(CATEGORY.test(category) ? { category } : {}),
    ...(explanation ? { explanation } : {}),
  };
}

export function isSafetyRefusal(value: unknown): value is SafetyRefusal {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const refusal = value as Record<string, unknown>;
  return (refusal.category === undefined || typeof refusal.category === "string") && (refusal.explanation === undefined || typeof refusal.explanation === "string");
}

/** Policy areas in plain words, by the tokens providers use for them, compared without case and separators. */
const AREAS: Readonly<Record<string, string>> = {
  cyber: "cybersecurity",
  cyberpolicy: "cybersecurity",
  bio: "biology",
  biopolicy: "biology",
  cryptanalysis: "cryptography and math research",
  frontierllm: "LLM development",
  reasoningextraction: "writing out the model's reasoning",
  generalharms: "general harms",
  misalignmentpolicyviolation: "misalignment",
  guardrail: "a guardrail of the provider account",
};

const areaKey = (category: string) => category.toLowerCase().replace(/[^a-z0-9]/g, "");

/** The policy area in words: a known one's name, else the provider's own token, readable. Undefined without a category that names one. */
export function safetyRefusalArea(refusal: SafetyRefusal): string | undefined {
  if (!refusal.category || areaKey(refusal.category) === "other") return undefined;
  return AREAS[areaKey(refusal.category)] ?? refusal.category.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_.-]+/g, " ").trim().toLowerCase();
}

/** Whether the refusal is about the request asking the model to write out its reasoning: another wording helps then, another model doesn't. */
export function refusesReasoningRequest(refusal: SafetyRefusal): boolean {
  return !!refusal.category && areaKey(refusal.category) === "reasoningextraction";
}
