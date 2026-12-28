import { useId } from "react";
import { Input } from "@/components/ui/input";
import {
  validateMcpFormContent,
  type McpFormSchema,
  type McpFormContent,
  type McpFormValue,
} from "../../../../shared/mcp-elicitation-form";

/** A native select in the frame of the app's `Input`. */
const SELECT =
  "min-h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-xs transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm dark:bg-input/30";

export type McpElicitationFormProps = {
  schema: McpFormSchema;
  value: McpFormContent;
  onChange: (value: McpFormContent) => void;
  disabled?: boolean;
};

/** Controlled inputs only. The owner supplies explicit accept/decline actions. */
export function McpElicitationForm({ schema, value, onChange, disabled = false }: McpElicitationFormProps) {
  const id = useId();
  const validation = validateMcpFormContent(schema, value);
  function change(name: string, next: McpFormValue | undefined) {
    const updated = { ...value };
    if (next === undefined) delete updated[name];
    else updated[name] = next;
    onChange(updated);
  }
  return (
    <fieldset
      disabled={disabled}
      className="space-y-3"
      onKeyDown={(event) => {
        // Never let Enter implicitly submit an enclosing form.
        if (event.key === "Enter") event.preventDefault();
      }}
    >
      <legend className="font-medium">Information requested by MCP server</legend>
      <p role="note" className="text-sm text-amber-700">
        Do not enter passwords, API keys, tokens, payment credentials, or other secrets. This information will be sent to the requesting
        server. The client cannot reliably detect every unsafe request.
      </p>
      {Object.entries(schema.properties).map(([name, field], index) => {
        const fieldId = `${id}-${index}`;
        const current = value[name];
        const required = schema.required.includes(name);
        const common = {
          id: fieldId,
          "aria-describedby": field.description ? `${fieldId}-description` : undefined,
          "aria-required": required,
          disabled,
        };
        return (
          <div key={name} className="space-y-1">
            <label htmlFor={fieldId} className="block text-sm font-medium">
              {field.title ?? name}
              {required ? " (required)" : " (optional)"}
            </label>
            {field.description && (
              <p id={`${fieldId}-description`} className="text-sm text-muted-foreground">
                {field.description}
              </p>
            )}
            {field.type === "array" ? (
              <select
                {...common}
                className={SELECT}
                multiple
                value={Array.isArray(current) ? current : []}
                onChange={(event) =>
                  change(
                    name,
                    Array.from(event.target.selectedOptions, (o) => o.value),
                  )
                }
              >
                {field.options?.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.title}
                  </option>
                ))}
              </select>
            ) : field.type === "boolean" ? (
              <select
                {...common}
                className={SELECT}
                value={typeof current === "boolean" ? String(current) : ""}
                onChange={(event) => change(name, event.target.value === "" ? undefined : event.target.value === "true")}
              >
                <option value="">Choose…</option>
                <option value="true">Yes</option>
                <option value="false">No</option>
              </select>
            ) : field.options ? (
              <select
                {...common}
                className={SELECT}
                value={typeof current === "string" ? `value:${current}` : ""}
                onChange={(event) => change(name, event.target.value === "" ? undefined : event.target.value.slice(6))}
              >
                <option value="">Choose…</option>
                {field.options.map((o) => (
                  <option key={o.value} value={`value:${o.value}`}>
                    {o.title}
                  </option>
                ))}
              </select>
            ) : field.type === "number" || field.type === "integer" ? (
              <Input
                {...common}
                type="number"
                step={field.type === "integer" ? 1 : "any"}
                min={field.minimum}
                max={field.maximum}
                value={typeof current === "number" ? current : ""}
                onChange={(event) => change(name, event.target.value === "" ? undefined : event.target.valueAsNumber)}
              />
            ) : (
              <Input
                {...common}
                type={field.format === "email" ? "email" : field.format === "uri" ? "url" : field.format === "date" ? "date" : "text"}
                placeholder={field.format === "date-time" ? "2025-11-25T12:00:00Z" : undefined}
                autoComplete="off"
                minLength={field.minLength}
                maxLength={field.maxLength ?? 4096}
                value={typeof current === "string" ? current : ""}
                onChange={(event) => change(name, event.target.value === "" && !required ? undefined : event.target.value)}
              />
            )}
          </div>
        );
      })}
      {!validation.ok && (
        <p role="status" className="text-sm text-muted-foreground">
          {validation.error}
        </p>
      )}
    </fieldset>
  );
}
