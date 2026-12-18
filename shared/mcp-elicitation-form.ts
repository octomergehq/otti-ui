// MCP 2025-11-25 schema, verified against modelcontextprotocol/modelcontextprotocol
// commit 046fa30efd374370afb87ef830bd788eac5f217e, schema/2025-11-25/schema.ts.
// Deliberately bounded subset: unknown keywords (including pattern) fail closed.
export type McpFormValue = string | number | boolean | string[];
export type McpFormContent = Record<string, McpFormValue>;
export type McpFormField = {
  type: "string" | "number" | "integer" | "boolean" | "array";
  title?: string;
  description?: string;
  minLength?: number;
  maxLength?: number;
  format?: "email" | "uri" | "date" | "date-time";
  minimum?: number;
  maximum?: number;
  minItems?: number;
  maxItems?: number;
  options?: { value: string; title: string }[];
  default?: McpFormValue;
};
export type McpFormSchema = { type: "object"; properties: Record<string, McpFormField>; required: string[] };
type Failure = { ok: false; error: string };
const fail = (error: string): Failure => ({ ok: false, error });
const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
const forbiddenNames = new Set(["__proto__", "prototype", "constructor"]);
function object(value: unknown): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
  );
}
function text(v: unknown, max = 2048): v is string {
  return typeof v === "string" && v.length <= max;
}
function keys(o: Record<string, unknown>, allowed: string[]) {
  if (Object.keys(o).some((k) => !allowed.includes(k))) throw new Error("Unsupported schema keyword.");
}
// Heuristic only: a client cannot perfectly infer malicious intent. The UI must
// warn users, and callers must not expose form schemas/content to the model.
function sensitive(value: string): boolean {
  const s = value
    .normalize("NFKC")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  return /password|passwd|passphrase|secret|apikey|accesstoken|authtoken|bearertoken|refreshtoken|token|privatekey|credential|creditcard|debitcard|cardnumber|cardsecurity|cvv|cvc|securitycode|bankaccount|routingnumber|seedphrase|recoveryphrase|onetimepassword|otp|pincode/.test(
    s,
  );
}
function options(v: unknown, titled: boolean, titles?: unknown): { value: string; title: string }[] {
  if (!Array.isArray(v) || v.length < 1 || v.length > 100) throw new Error("Invalid enum options.");
  if (titles !== undefined && (!Array.isArray(titles) || titles.length !== v.length || !titles.every((t) => text(t, 256))))
    throw new Error("Invalid enum titles.");
  const result = v.map((entry, i) => {
    if (titled) {
      if (!object(entry)) throw new Error("Invalid titled option.");
      keys(entry, ["const", "title"]);
      if (!text(entry.const, 256) || !text(entry.title, 256)) throw new Error("Invalid titled option.");
      return { value: entry.const, title: entry.title };
    }
    if (!text(entry, 256)) throw new Error("Invalid enum value.");
    return { value: entry, title: Array.isArray(titles) ? (titles[i] as string) : entry };
  });
  if (new Set(result.map((o) => o.value)).size !== result.length) throw new Error("Duplicate enum values.");
  return result;
}
export function parseMcpFormSchema(input: unknown): { ok: true; schema: McpFormSchema } | Failure {
  try {
    // Bound traversal before serialization, including cyclic and non-JSON values.
    let budget = 0;
    const visit = (v: unknown, depth: number): void => {
      if (++budget > 10000 || depth > 7) throw new Error("Schema is too complex.");
      if (typeof v === "string") {
        if (v.length > 4096) throw new Error("Schema text is too long.");
        return;
      }
      if (v === null || typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v))) return;
      if (!object(v) && !Array.isArray(v)) throw new Error("Schema must be JSON data.");
      for (const descriptor of Object.values(Object.getOwnPropertyDescriptors(v))) {
        if (!own(descriptor, "value")) throw new Error("Schema must be JSON data.");
        visit(descriptor.value, depth + 1);
      }
    };
    visit(input, 0);
    if (JSON.stringify(input).length > 32768) return fail("Schema is too large.");
    if (!object(input)) return fail("Expected an object schema.");
    keys(input, ["$schema", "type", "properties", "required"]);
    if (input.$schema !== undefined && input.$schema !== "https://json-schema.org/draft/2020-12/schema")
      return fail("Unsupported schema dialect.");
    if (input.type !== "object" || !object(input.properties)) return fail("Expected flat object properties.");
    const entries = Object.entries(input.properties);
    if (entries.length > 32) return fail("Too many form fields.");
    const required = input.required ?? [];
    if (
      !Array.isArray(required) ||
      required.length > 32 ||
      !required.every((k) => text(k, 128) && own(input.properties as object, k)) ||
      new Set(required).size !== required.length
    )
      return fail("Invalid required fields.");
    const properties: Record<string, McpFormField> = {};
    for (const [name, raw] of entries) {
      if (!name || name.length > 128 || forbiddenNames.has(name) || !object(raw)) return fail("Invalid field.");
      if (
        sensitive(name) ||
        (typeof raw.title === "string" && sensitive(raw.title)) ||
        (typeof raw.description === "string" && sensitive(raw.description))
      )
        return fail("Sensitive information must not be requested through forms.");
      const f: McpFormField = { type: raw.type as McpFormField["type"] };
      for (const k of ["title", "description"] as const) {
        if (raw[k] !== undefined) {
          if (!text(raw[k], k === "title" ? 256 : 2048)) return fail("Invalid field text.");
          f[k] = raw[k];
        }
      }
      const allowed = ["type", "title", "description", "default"];
      if (raw.type === "string") {
        if (raw.enum !== undefined || raw.oneOf !== undefined) {
          if (raw.enum !== undefined && raw.oneOf !== undefined) return fail("Ambiguous enum.");
          allowed.push("enum", "oneOf", "enumNames");
          if (raw.oneOf !== undefined && raw.enumNames !== undefined) return fail("Ambiguous enum titles.");
          f.options = options(raw.enum ?? raw.oneOf, raw.oneOf !== undefined, raw.enumNames);
        } else {
          allowed.push("minLength", "maxLength", "format");
          for (const k of ["minLength", "maxLength"] as const)
            if (raw[k] !== undefined) {
              if (!Number.isInteger(raw[k]) || (raw[k] as number) < 0 || (raw[k] as number) > 4096) return fail("Invalid string bounds.");
              f[k] = raw[k] as number;
            }
          if ((f.minLength ?? 0) > (f.maxLength ?? 4096)) return fail("Invalid string bounds.");
          if (raw.format !== undefined) {
            if (!["email", "uri", "date", "date-time"].includes(raw.format as string)) return fail("Unsupported string format.");
            f.format = raw.format as McpFormField["format"];
          }
        }
      } else if (raw.type === "number" || raw.type === "integer") {
        allowed.push("minimum", "maximum");
        for (const k of ["minimum", "maximum"] as const)
          if (raw[k] !== undefined) {
            if (typeof raw[k] !== "number" || !Number.isFinite(raw[k])) return fail("Invalid numeric bounds.");
            f[k] = raw[k];
          }
        if (f.minimum !== undefined && f.maximum !== undefined && f.minimum > f.maximum) return fail("Invalid numeric bounds.");
      } else if (raw.type === "array") {
        allowed.push("items", "minItems", "maxItems");
        if (!object(raw.items)) return fail("Invalid multi-select items.");
        if (raw.items.anyOf !== undefined) {
          keys(raw.items, ["anyOf"]);
          f.options = options(raw.items.anyOf, true);
        } else {
          keys(raw.items, ["type", "enum"]);
          if (raw.items.type !== "string") return fail("Invalid multi-select items.");
          f.options = options(raw.items.enum, false);
        }
        for (const k of ["minItems", "maxItems"] as const)
          if (raw[k] !== undefined) {
            if (!Number.isInteger(raw[k]) || (raw[k] as number) < 0 || (raw[k] as number) > 100) return fail("Invalid selection bounds.");
            f[k] = raw[k] as number;
          }
        if ((f.minItems ?? 0) > Math.min(f.maxItems ?? 100, f.options.length)) return fail("Invalid selection bounds.");
      } else if (raw.type !== "boolean") return fail("Unsupported field type.");
      keys(raw, allowed);
      if (raw.default !== undefined) {
        if (!validValue(f, raw.default)) return fail("Invalid default value.");
        f.default = Array.isArray(raw.default) ? ([...raw.default] as string[]) : (raw.default as McpFormValue);
      }
      properties[name] = f;
    }
    return { ok: true, schema: { type: "object", properties, required: [...required] } };
  } catch {
    return fail("Unsupported, invalid, or oversized form schema.");
  }
}
function validDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s);
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === s;
}
function validValue(f: McpFormField, v: unknown): v is McpFormValue {
  if (f.type === "boolean") return typeof v === "boolean";
  if (f.type === "number" || f.type === "integer")
    return (
      typeof v === "number" &&
      Number.isFinite(v) &&
      (f.type !== "integer" || Number.isSafeInteger(v)) &&
      (f.minimum === undefined || v >= f.minimum) &&
      (f.maximum === undefined || v <= f.maximum)
    );
  if (f.type === "array")
    return (
      Array.isArray(v) &&
      v.length <= (f.maxItems ?? 100) &&
      v.length >= (f.minItems ?? 0) &&
      new Set(v).size === v.length &&
      v.every((x) => typeof x === "string" && f.options?.some((o) => o.value === x))
    );
  if (typeof v !== "string" || v.length > 8192) return false;
  const length = [...v].length;
  if (length > (f.maxLength ?? 4096) || length < (f.minLength ?? 0)) return false;
  if (f.options && !f.options.some((o) => o.value === v)) return false;
  if (f.format === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return false;
  if (f.format === "uri") {
    try {
      if (/\s/.test(v)) return false;
      new URL(v);
    } catch {
      return false;
    }
  }
  if (f.format === "date" && !validDate(v)) return false;
  if (
    f.format === "date-time" &&
    (!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/i.test(v) ||
      !validDate(v.slice(0, 10)) ||
      !Number.isFinite(Date.parse(v)))
  )
    return false;
  return true;
}
export function validateMcpFormContent(schema: McpFormSchema, input: unknown): { ok: true; content: McpFormContent } | Failure {
  try {
    if (!object(input) || Object.keys(input).length > 32) return fail("Invalid form content.");
    const content: McpFormContent = {};
    for (const k of schema.required) if (!own(input, k)) return fail(`Required field: ${k}`);
    for (const k of Object.keys(input)) {
      const d = Object.getOwnPropertyDescriptor(input, k);
      if (forbiddenNames.has(k) || !own(schema.properties, k) || !d || !own(d, "value") || !validValue(schema.properties[k]!, d.value))
        return fail(`Invalid field: ${k}`);
      content[k] = Array.isArray(d.value) ? [...d.value] : d.value;
    }
    if (JSON.stringify(content).length > 32768) return fail("Form content is too large.");
    return { ok: true, content };
  } catch {
    return fail("Invalid form content.");
  }
}
/** Accepts the standard requestedSchema (not a normalized schema). */
export function validateMcpFormRequest(message: unknown, schema: unknown): { ok: true; schema: McpFormSchema } | Failure {
  if (!text(message, 4096) || !message.trim()) return fail("Invalid form message.");
  if (sensitive(message)) return fail("Sensitive information must not be requested through forms.");
  return parseMcpFormSchema(schema);
}
