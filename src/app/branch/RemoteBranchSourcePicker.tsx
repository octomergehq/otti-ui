/**
 * New branch…'s "Repository branch" source: the branch of the project's remote the new branch starts from, chosen among
 * the remote's branches r5d has none of (newest first, those not merged; typing finds any of them by name on the
 * server) or by a name typed in full (the primary branch, a branch r5d has too). Below it, where pushes go: to the new
 * branch's name, not to the branch it starts from.
 */
import { useDeferredValue, useRef, useState } from "react";
import { Check, ChevronDown, GitBranch, Loader2 } from "lucide-react";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { shortRelativeTime } from "@/app/teams/team-ui";
import { PRODUCT_NAME } from "@/app/product-name";
import { looksLikeLink, useRemoteBranchRead, useRemoteBranches } from "./remote-branches-data";

/** What a person could type as a branch's name: no spaces, not a link. */
const typedName = (text: string) => {
  const name = text.trim();
  return name && !/\s/.test(name) && !looksLikeLink(name) ? name : null;
};

export function RemoteBranchSourcePicker({ projectId, id, value, onChange, disabled }: {
  projectId: string;
  id?: string;
  value: string;
  onChange: (name: string) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const search = useRef<HTMLInputElement>(null);
  const query = useDeferredValue(text.trim());
  useRemoteBranchRead(projectId, open);
  const list = useRemoteBranches(projectId, { filter: query ? "all" : "not_merged", ...(query ? { q: query } : {}), limit: 20, enabled: open });
  const payload = list.data?.status === 200 ? list.data.payload : undefined;
  // A project without a remote has no branch of it to offer, nor one to take by its name: the list says so instead.
  const noRemote = !!payload && !payload.remote;
  const remoteName = payload?.remote?.name ?? "the remote";
  const branches = payload?.branches ?? [];
  const typed = noRemote ? null : typedName(text);
  const offerTyped = typed && !branches.some((branch) => branch.name === typed);
  const choose = (name: string) => {
    onChange(name);
    setOpen(false);
  };
  const status = list.isError ? apiErrorMessage(list.error, `${remoteName} couldn't be read.`)
    : !payload || (payload.reading && !branches.length) ? "loading"
    : payload.error && !branches.length ? `Couldn't read ${remoteName}: ${payload.error.message}`
    : null;

  return (
    // Modal: it opens over a dialog, whose scroll lock would otherwise keep the wheel and touch from scrolling its list
    // (the popover is portaled outside the dialog's content).
    <Popover
      modal
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setText("");
      }}
    >
      <PopoverTrigger asChild>
        <Button id={id} type="button" variant="outline" disabled={disabled} aria-label={`Branch on the repository: ${value || "none chosen"}`} className="h-9 w-full min-w-0 justify-between gap-2 px-3 font-normal">
          <span className={cn("min-w-0 truncate", value ? "font-mono text-[13px]" : "text-muted-foreground")}>{value || "Choose a branch of the repository"}</span>
          <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        collisionPadding={12}
        aria-label="Choose a branch of the repository"
        className="flex max-h-[var(--radix-popover-content-available-height)] w-[min(26rem,calc(100vw-1.5rem))] flex-col overflow-hidden p-0"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          search.current?.focus();
        }}
      >
        <Command shouldFilter={false} className="min-h-0">
          <CommandInput ref={search} aria-label="Find a branch by name" placeholder="Find a branch, or type its name…" value={text} onValueChange={setText} />
          <CommandList aria-label={`Branches on ${remoteName}`} className="min-h-0 max-h-72">
            {!status && !branches.length && !offerTyped ? (
              <CommandEmpty>
                {noRemote ? "This project has no remote, so there is no repository branch to start from."
                  : query ? `No branch only on ${remoteName} matches “${query}”.`
                  : `Every branch on ${remoteName} is in ${PRODUCT_NAME}, merged or closed: type a branch's name.`}
              </CommandEmpty>
            ) : null}
            {offerTyped ? (
              <CommandGroup heading="By its name">
                <CommandItem value={`typed:${typed}`} onSelect={() => choose(typed)} className="min-h-11 gap-2 py-2">
                  <GitBranch aria-hidden="true" className="size-4 shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="block break-all font-mono text-[13px]">{typed}</span>
                    <span className="block text-xs text-muted-foreground">The branch of that name on {remoteName}, as it is when the branch is created</span>
                  </span>
                </CommandItem>
              </CommandGroup>
            ) : null}
            <CommandGroup heading={branches.length || status ? `Only on ${remoteName}` : undefined}>
              {branches.map((branch) => (
                <CommandItem key={branch.name} value={branch.name} onSelect={() => choose(branch.name)} className="min-h-11 gap-2 py-2">
                  <GitBranch aria-hidden="true" className="size-4 shrink-0" />
                  <span className="min-w-0 flex-1 break-all font-mono text-[13px]">{branch.name}</span>
                  {/* Muted grey, which on the highlighted item takes its label's colour (command.tsx). */}
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {[branch.review?.label, branch.commit?.login ?? branch.commit?.author, branch.commit?.date ? shortRelativeTime(branch.commit.date) : null].filter(Boolean).join(" · ")}
                  </span>
                  {branch.name === value ? (
                    <>
                      <span className="sr-only">Selected</span>
                      <Check aria-hidden="true" className="size-4 shrink-0" />
                    </>
                  ) : null}
                </CommandItem>
              ))}
              {status ? (
                <div role="status" className="flex items-center gap-2 px-2 py-2 text-xs text-muted-foreground">
                  {status === "loading" ? (
                    <>
                      <Loader2 aria-hidden="true" className="size-3.5 animate-spin" />
                      Reading from {remoteName}…
                    </>
                  ) : (
                    status
                  )}
                </div>
              ) : null}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/** Where a branch started from a branch of the remote pushes: to its own name, not to the branch it starts from. */
export function remoteSourcePushLine(newName: string, source: string, remoteName: string): string {
  const name = newName.trim();
  const from = source.trim();
  if (!name || !from) return `The new branch starts clean at the chosen branch's tip, fetched from ${remoteName} when it is created. Pushes go to the new branch's name.`;
  if (name === from) return `Pushes go to ${name} on ${remoteName}, the branch it starts from.`;
  return `Pushes go to ${name} on ${remoteName}, not to ${from}.`;
}
