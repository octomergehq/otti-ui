import { useEffect, useLayoutEffect, useRef } from "react";
import { z } from "zod";

/** The native WebMCP API (Chrome 153+). No polyfill, globals, or backend bridge. */
interface ModelContext {
  registerTool(tool: {
    name: string;
    description: string;
    inputSchema: Record<string, unknown>;
    annotations: { readOnlyHint: boolean; untrustedContentHint: boolean };
    execute: (input: unknown, options: { signal: AbortSignal }) => Promise<unknown>;
  }, options: { signal: AbortSignal }): Promise<void>;
}

export function defineWebMCPTool<S extends z.ZodType>(definition: {
  name: string;
  description: string;
  schema: S;
  readOnly: boolean;
}) {
  return { ...definition, inputSchema: z.toJSONSchema(definition.schema, { io: "input" }) };
}

/** Keep metadata stable while callbacks read the latest committed React state.
 * Each owner registers only while mounted; cleanup invalidates retained callbacks
 * too. In particular, neither a navigation nor sign-out leaves a callable draft.
 */
export function useWebMCPTool<S extends z.ZodType>(
  definition: ReturnType<typeof defineWebMCPTool<S>>,
  execute: (input: z.output<S>) => unknown,
  scope: string | null,
) {
  const current = useRef({ execute, scope });
  useLayoutEffect(() => { current.current = { execute, scope }; });
  useEffect(() => {
    if (scope === null) return;
    const context = (document as Document & { modelContext?: ModelContext }).modelContext;
    if (!context || typeof context.registerTool !== "function") return;
    const controller = new AbortController();
    const failure = (error: string) => ({ content: [{ type: "text", text: JSON.stringify({ error }) }], isError: true });
    try {
      void Promise.resolve(context.registerTool({
        name: definition.name,
        description: definition.description,
        inputSchema: definition.inputSchema,
        annotations: { readOnlyHint: definition.readOnly, untrustedContentHint: true },
        execute: async (input, options) => {
          if (controller.signal.aborted || options.signal.aborted || current.current.scope !== scope)
            return failure("This page changed. Discover tools again.");
          const parsed = definition.schema.safeParse(input);
          if (!parsed.success) return failure(z.prettifyError(parsed.error));
          try {
            const result = current.current.execute(parsed.data);
            return { content: [{ type: "text", text: JSON.stringify(result) }] };
          } catch (error) {
            return failure(error instanceof Error ? error.message : "The action could not be completed. Use the page controls.");
          }
        },
      }, { signal: controller.signal })).catch(() => {
        // Experimental API / permissions policy failure must never break the UI.
      });
    } catch {
      // Feature detection alone does not guarantee registration is permitted.
    }
    return () => controller.abort();
  }, [definition, scope]);
}
