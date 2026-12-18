import { z } from "zod";

const headerName = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;
// HTTP field values allow HTAB, visible ASCII and obs-text, not control bytes.
const headerValue = /^[\t\x20-\x7e\x80-\xff]*$/;
const changesShape = z.object({
  set: z.record(z.string(), z.string()).optional(),
  remove: z.array(z.string()).optional(),
  clear: z.boolean().optional(),
}).strict();

/** Keep raw values (including malformed types) out of Zod issues and messages. */
export const headerChangesSchema = z.unknown().transform((input, ctx): z.infer<typeof changesShape> => {
  const parsed = changesShape.safeParse(input);
  const invalid = () => {
    ctx.addIssue({ code: "custom", message: "Invalid header changes: use valid HTTP headers without duplicate or conflicting names" });
    return z.NEVER;
  };
  if (!parsed.success) return invalid();
  const names = new Set<string>();
  for (const [name, value] of Object.entries(parsed.data.set ?? {})) {
    const normalized = name.toLowerCase();
    if (!headerName.test(name) || !headerValue.test(value) || names.has(normalized)) return invalid();
    names.add(normalized);
  }
  for (const name of parsed.data.remove ?? []) {
    const normalized = name.toLowerCase();
    if (!headerName.test(name) || names.has(normalized)) return invalid();
    names.add(normalized);
  }
  return parsed.data;
});

export type HeaderChanges = z.infer<typeof headerChangesSchema>;
