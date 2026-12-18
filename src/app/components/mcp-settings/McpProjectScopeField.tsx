import { useMemo, useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { McpProjectScope } from "../../../../shared/mcp-servers";

export type McpProjectOption = { id: string; label: string };

export type McpProjectScopeValue = { projectScope: McpProjectScope; projectIds: string[] };

interface McpProjectScopeFieldProps {
  idPrefix: string;
  value: McpProjectScopeValue;
  projects: McpProjectOption[] | null;
  projectsError: string | null;
  disabled: boolean;
  onChange: (value: McpProjectScopeValue) => void;
}

const FILTER_THRESHOLD = 8;

/** "All projects" or a multi-select of the user's projects. */
export function McpProjectScopeField({ idPrefix, value, projects, projectsError, disabled, onChange }: McpProjectScopeFieldProps) {
  const [filter, setFilter] = useState("");
  const options = useMemo(() => {
    const known = projects ?? [];
    const knownIds = new Set(known.map((project) => project.id));
    // Keep selections that are not in the list (for example a deleted project) visible so they can be removed.
    const unknown = value.projectIds.filter((id) => !knownIds.has(id)).map((id) => ({ id, label: `Unknown project (${id})` }));
    return [...known, ...unknown];
  }, [projects, value.projectIds]);
  const query = filter.trim().toLowerCase();
  const visible = query ? options.filter((option) => option.label.toLowerCase().includes(query)) : options;
  const selected = new Set(value.projectIds);

  return (
    <div className="space-y-2">
      <Label htmlFor={`${idPrefix}-scope`}>Project scope</Label>
      <select
        id={`${idPrefix}-scope`}
        className="block w-full rounded-md border bg-background p-2 text-sm"
        value={value.projectScope}
        disabled={disabled}
        onChange={(event) => onChange({ ...value, projectScope: event.target.value as McpProjectScope })}
      >
        <option value="all">All projects</option>
        <option value="selected">Selected projects only</option>
      </select>
      {value.projectScope === "selected" && (
        <fieldset className="space-y-2 rounded-md border bg-background p-3" disabled={disabled}>
          <legend className="px-1 text-sm font-medium">Projects that can use this server</legend>
          {projectsError && (
            <p role="alert" className="text-sm text-destructive">
              {projectsError}
            </p>
          )}
          {!projects && !projectsError && <p className="text-sm text-muted-foreground">Loading projects…</p>}
          {projects && options.length === 0 && <p className="text-sm text-muted-foreground">You have no projects yet.</p>}
          {options.length > FILTER_THRESHOLD && (
            <Input
              aria-label="Filter projects"
              placeholder="Filter projects"
              value={filter}
              disabled={disabled}
              onChange={(event) => setFilter(event.target.value)}
            />
          )}
          {options.length > 0 && (
            <ul className="max-h-56 space-y-1 overflow-y-auto" aria-label="Projects">
              {visible.map((option) => {
                const checkboxId = `${idPrefix}-project-${option.id}`;
                return (
                  <li key={option.id} className="flex min-w-0 items-center gap-2 py-0.5">
                    <Checkbox
                      id={checkboxId}
                      checked={selected.has(option.id)}
                      disabled={disabled}
                      onCheckedChange={(checked) =>
                        onChange({
                          ...value,
                          projectIds:
                            checked === true
                              ? [...value.projectIds.filter((id) => id !== option.id), option.id]
                              : value.projectIds.filter((id) => id !== option.id),
                        })
                      }
                    />
                    <Label htmlFor={checkboxId} className="min-w-0 truncate font-normal">
                      {option.label}
                    </Label>
                  </li>
                );
              })}
              {visible.length === 0 && <li className="text-sm text-muted-foreground">No projects match the filter.</li>}
            </ul>
          )}
          <p className="text-xs text-muted-foreground">
            {value.projectIds.length === 0
              ? "No projects selected: no agent can use this server until you select a project."
              : `${value.projectIds.length} project${value.projectIds.length === 1 ? "" : "s"} selected.`}
          </p>
        </fieldset>
      )}
    </div>
  );
}
