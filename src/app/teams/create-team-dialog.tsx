import { useState } from "react";
import { useRouter } from "@richie-router/react";
import { Loader2, Plus } from "lucide-react";
import { client, queryClient } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { isValidTeamSlug, suggestTeamSlug, TEAM_NAME_MAX_LENGTH, TEAM_SLUG_HINT, teamPath } from "../../../shared/teams";
import { TEAMS_QUERY_KEY } from "./team-ui";

/** Dialog for creating a team from the Teams sidebar tab (or any empty-state prompt). */
export function CreateTeamDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated?: (slug: string) => void;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [slugInput, setSlugInput] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const slug = slugInput ?? suggestTeamSlug(name);
  const slugProblem = slug && !isValidTeamSlug(slug) ? TEAM_SLUG_HINT : null;

  const reset = () => {
    setName("");
    setSlugInput(null);
    setError(null);
  };

  const handleOpenChange = (next: boolean) => {
    if (!next && !busy) reset();
    onOpenChange(next);
  };

  const create = async () => {
    if (!name.trim() || !slug || slugProblem || busy) return;
    setBusy(true);
    setError(null);
    try {
      const { payload } = await client.createTeam({ body: { name: name.trim(), slug } });
      await queryClient.invalidateQueries({ queryKey: [...TEAMS_QUERY_KEY] });
      reset();
      onOpenChange(false);
      onCreated?.(payload.slug);
      router.history.push(teamPath(payload.slug));
      window.dispatchEvent(new PopStateEvent("popstate"));
    } catch (cause) {
      setError(apiErrorMessage(cause, "The team could not be created."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Create a team</DialogTitle>
          <DialogDescription>
            Share sessions, branches or whole projects read-only with a team. Members follow work live; they can&apos;t prompt, stop or fork a session or reach your workers.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void create();
          }}
        >
          <label className="grid gap-1.5 text-xs font-medium">
            Name
            <Input
              autoFocus
              value={name}
              maxLength={TEAM_NAME_MAX_LENGTH}
              onChange={(event) => setName(event.target.value)}
              placeholder="Acme platform"
            />
          </label>
          <label className="grid gap-1.5 text-xs font-medium">
            URL
            <span className="flex items-center gap-1.5">
              <span className="shrink-0 font-mono text-xs text-muted-foreground">/t/</span>
              <Input
                value={slug}
                onChange={(event) => setSlugInput(event.target.value.toLowerCase())}
                placeholder="acme-platform"
                className="font-mono"
              />
            </span>
          </label>
          <p className={cn("text-xs", slugProblem ? "text-destructive" : "text-muted-foreground")}>
            {slugProblem ?? "The URL is permanent: team pages and branch links use it. You become the team's admin."}
          </p>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => handleOpenChange(false)} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={!name.trim() || !slug || Boolean(slugProblem) || busy}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
              Create team
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
