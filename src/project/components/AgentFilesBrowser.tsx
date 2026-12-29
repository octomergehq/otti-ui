import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { BookOpen, Check, ChevronLeft, GitBranch, Plus, RefreshCw, Trash2, TriangleAlert } from "lucide-react";
import { Link } from "@richie-router/react";
import { client } from "@/api/client";
import { useBackCloses } from "@/app/navigation/use-app-history";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { AgentFileGroup, AgentFileScope } from "../../../shared/agent-files";
import { AgentFileEditor } from "./AgentFileEditor";
import { BranchCodeViewer, type BranchCodeFileSource } from "./BranchCodeViewer";
import { agentFilesFetch, agentScopeKey, newSkillErrors, skillTemplate } from "./agent-file-source";
import { hasPendingAgentMutation, runAgentFileMutation, useAgentFileUser, agentMutationKey, agentFileConflict } from "./agent-file-operation";
import { apiErrorMessage } from "@/api/api-error";
import { scrollBoxesOf } from "@/lib/scroll";
import { cn } from "@/lib/utils";

function GitNotice({ scope }: { scope: AgentFileScope }) {
  return scope.type === "project" ? <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground"><GitBranch className="h-3.5 w-3.5" />Changes become uncommitted project files. <Link to="/b/$projectId/$branchName/git" params={{ projectId: scope.projectId, branchName: scope.branchName }} className="underline underline-offset-4">Review and commit in Git</Link></p> : <p className="text-xs text-muted-foreground">Account files synchronize to every worker. No project commit needed.</p>;
}
function NewSkill({ groups, onClose, onCreated }: { groups: AgentFileGroup[]; onClose: () => void; onCreated: () => void }) {
  const [scopeIndex, setScopeIndex] = useState(0);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const errors = newSkillErrors(name, description);
  const group = groups[scopeIndex];
  const userId = useAgentFileUser();
  const operationKey = agentMutationKey(userId, "new-skill");
  const pending = hasPendingAgentMutation(operationKey);
  async function create() {
    if (!group || (!pending && errors.length)) return;
    setBusy(true); setError(null);
    try {
      const path = `${group.scope.type === "account" ? "skills" : ".agents/skills"}/${name}/SKILL.md`;
      await runAgentFileMutation(operationKey, userId, { kind: "write", scope: group.scope, files: [{ path, content: skillTemplate(name, description), expectedSha256: "absent" }] }); onCreated();
    } catch (cause) {
      // A new skill expects its SKILL.md to be absent.
      setError(agentFileConflict(cause) ? "A skill with this folder name already exists here. Choose another name." : apiErrorMessage(cause, "File operation failed"));
    }
    finally { setBusy(false); }
  }
  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}><DialogContent showCloseButton={!busy}>
    <form className="space-y-5" onSubmit={event => { event.preventDefault(); void create(); }}>
      <div><p className="mb-2 font-mono text-xs uppercase tracking-widest text-muted-foreground">Reusable procedures</p><DialogTitle className="text-xl font-semibold">New skill</DialogTitle><DialogDescription className="mt-2">Create a file-backed procedure in your account or project.</DialogDescription></div>
      <div className="space-y-2"><Label htmlFor="skill-scope">Scope</Label><select id="skill-scope" disabled={busy || pending} className="h-9 w-full rounded-md border bg-background px-3 text-sm" value={scopeIndex} onChange={event => { setScopeIndex(Number(event.target.value)); setError(null); }}>{groups.map((group, index) => <option key={agentScopeKey(group.scope)} value={index}>{group.label}{group.scope.type === "project" ? ` · ${group.scope.branchName}` : " · every project"}</option>)}</select></div>
      <div className="space-y-2"><Label htmlFor="skill-name">Folder name</Label><Input id="skill-name" autoFocus disabled={busy || pending} value={name} maxLength={64} placeholder="deploy-service" onChange={event => { setName(event.target.value); setError(null); }} /><p className="text-xs text-muted-foreground">Lowercase letters, digits and single hyphens. The folder and skill names must match.</p></div>
      <div className="space-y-2"><Label htmlFor="skill-description">When should an agent use it?</Label><Textarea id="skill-description" disabled={busy || pending} value={description} maxLength={1024} placeholder="Deploy a service safely. Use when…" onChange={event => { setDescription(event.target.value); setError(null); }} /><p className="text-right text-xs text-muted-foreground">{description.length} / 1,024</p></div>
      {(name || description) && errors.length > 0 && <ul className="space-y-1 text-xs text-destructive">{errors.map(error => <li key={error}>{error}</li>)}</ul>}
      {error && <p role="alert" className="text-sm text-destructive">{error} {pending ? "The answer did not arrive, so the skill may have been created. Retry repeats the same request; it is never applied twice." : ""}</p>}
      {pending && !error && !busy && <p role="status" className="text-sm text-muted-foreground">An earlier attempt to create a skill has no answer yet. Retry asks for it again; it is never applied twice.</p>}
      <div className="flex justify-end gap-2"><Button type="button" variant="ghost" disabled={busy} onClick={onClose}>Cancel</Button><Button type="submit" disabled={!userId || busy || (!pending && (!!error || errors.length > 0 || !group))}>{busy ? "Creating…" : pending ? "Retry" : "Create skill"}</Button></div>
    </form>
  </DialogContent></Dialog>;
}

function SkillDetail({ group, path, onBack, refresh, heading: Heading = "h1", viewerClassName = "min-h-[28rem] flex-1" }: {
  group: AgentFileGroup; path: string; onBack: () => void; refresh: () => void;
  /** h2 under a page's own h1 (branch settings). */
  heading?: "h1" | "h2";
  /** The skill files' size: they fill a full-height page, or take a height of their own in a scrolling one. */
  viewerClassName?: string;
}) {
  const skill = group.skills.find(skill => skill.path === path)!;
  const userId = useAgentFileUser();
  const operationKey = agentMutationKey(userId, `delete:${agentScopeKey(group.scope)}:${path}`);
  const pending = hasPendingAgentMutation(operationKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const source = useMemo<BranchCodeFileSource>(() => ({
    id: `${agentScopeKey(group.scope)}:${path}`, title: "Skill files", description: path,
    fetch: agentFilesFetch(group.files, path),
    renderFile: selected => <AgentFileEditor key={selected} scope={group.scope} path={path + selected} onSaved={refresh} />,
  // Keep the file source stable while metadata refreshes after a save, so the
  // tree does not unmount the editor or erase its completion notice.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [agentScopeKey(group.scope), path, refresh]);
  async function remove() {
    if (!pending && !window.confirm(`Delete ${skill.name} and every file in ${path}? Every worker deletes its copy of the folder, including edits it has not synchronized yet.`)) return;
    setBusy(true); setError(null);
    try { await runAgentFileMutation(operationKey, userId, { kind: "delete", scope: group.scope, path }); onBack(); refresh(); }
    catch (cause) { setError(apiErrorMessage(cause, "File operation failed")); }
    finally { setBusy(false); }
  }
  return <div className="flex min-h-0 flex-1 flex-col">
    <header className="space-y-3 border-b p-4 sm:px-6">
      <div className="flex items-center justify-between gap-3"><Button size="sm" variant="ghost" onClick={onBack}><ChevronLeft className="h-4 w-4" />All skills</Button><Button variant="ghost" size="sm" disabled={!userId || busy || (!!error && !pending)} onClick={() => void remove()}><Trash2 className="h-3.5 w-3.5" />{busy ? "Deleting…" : pending ? "Retry deletion" : "Delete skill"}</Button></div>
      <div className="flex flex-wrap items-baseline gap-3"><Heading className="font-mono text-xl font-semibold">{skill.name}</Heading><span className="rounded border px-2 py-0.5 text-xs text-muted-foreground">{group.label}{group.scope.type === "project" ? ` / ${group.scope.branchName}` : " · account"}</span></div>
      <p className="max-w-3xl text-sm text-muted-foreground">{skill.description || "This skill needs valid front matter before agents can discover it."}</p>
      {!skill.valid && <p role="alert" className="text-sm text-amber-600 dark:text-amber-400">Invalid skill: {skill.errors.join(" ")}</p>}
      <GitNotice scope={group.scope} />
      {error && <p role="alert" className="text-sm text-destructive">{error} {pending ? "The answer did not arrive, so the skill may already be deleted. Retry deletion repeats the same request; it is never applied twice." : "Reload to check the current skill before retrying."}</p>}
    </header>
    <div className={viewerClassName}><BranchCodeViewer projectId={group.scope.type === "project" ? group.scope.projectId : "account"} branchName={group.scope.type === "project" ? group.scope.branchName : "account"} fileSource={source} /></div>
  </div>;
}

type SkillRef = { group: string; path: string };

/** A branch's instruction files and skills, or the account's and every project's default branch's; refresh reads them again. */
function useAgentFileGroups(branch?: { projectId: string; branchName: string }) {
  const projectId = branch?.projectId;
  const branchName = branch?.branchName;
  const [groups, setGroups] = useState<AgentFileGroup[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion(value => value + 1), []);
  useEffect(() => {
    let active = true;
    setLoading(true); setError(null);
    void client.getAgentFiles({ query: projectId && branchName ? { scope: "project", projectId, branchName } : { scope: "all" } }).then(({ payload }) => { if (active) setGroups(payload.groups); }).catch(cause => { if (active) setError(apiErrorMessage(cause, "File operation failed")); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [projectId, branchName, version]);
  return { groups, error, loading, refresh };
}

/** The opened skill's group, while it still has the skill. */
function openedSkillGroup(groups: AgentFileGroup[], skill: SkillRef | null) {
  return skill ? groups.find(group => agentScopeKey(group.scope) === skill.group && group.skills.some(item => item.path === skill.path)) : undefined;
}

/**
 * The skill opened in the list's place. It starts at its top, and closing it, which Back does too on a phone, shows the
 * list where it was, whether the page scrolls the list or a box of its own does.
 */
function useOpenedSkill(groups: AgentFileGroup[], refresh: () => void) {
  const [selected, setSelected] = useState<SkillRef | null>(null);
  const group = openedSkillGroup(groups, selected);
  const opened = !!group;
  const close = () => { setSelected(null); refresh(); };
  useBackCloses(opened, close);
  // The skill takes the list's place in an effect after `useBackCloses`, so that Back's history entry is written while
  // the list is still on screen: the browser keeps the list's scroll position with the entry under it, and may put that
  // back by itself.
  const [swapped, setSwapped] = useState(false);
  useEffect(() => setSwapped(opened), [opened]);
  const shown = group && selected && swapped ? { group, path: selected.path } : null;
  const listPlace = useRef<[Element, number][]>([]);
  const showsSkill = !!shown;
  useLayoutEffect(() => {
    for (const [box, top] of listPlace.current) box.scrollTo({ top: showsSkill ? 0 : top, behavior: "instant" });
  }, [showsSkill]);
  const open = (skill: SkillRef, card: Element) => {
    listPlace.current = scrollBoxesOf(card).map(box => [box, box.scrollTop]);
    setSelected(skill);
  };
  return { shown, open, close };
}

const WORKSPACE_NOTE = "Reads and saves use the canonical workspace. No connected worker required.";

function AgentFileActions({ loading, canCreate, onReload, onCreate }: { loading: boolean; canCreate: boolean; onReload: () => void; onCreate: () => void }) {
  return <div className="flex gap-2"><Button variant="outline" size="sm" onClick={onReload} disabled={loading}><RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />Reload</Button><Button size="sm" disabled={!canCreate} onClick={onCreate}><Plus className="h-3.5 w-3.5" />New skill</Button></div>;
}

/** Each group's skills as cards; a card opens its skill. */
function SkillGroups({ groups, gridClassName, onOpen }: { groups: AgentFileGroup[]; gridClassName: string; onOpen: (skill: SkillRef, card: Element) => void }) {
  return <>
    {groups.map(group => <section key={agentScopeKey(group.scope)} aria-label={`${group.label} skills`}>
      <div className="mb-3 flex flex-wrap items-center gap-2"><h2 className="text-base font-semibold">{group.label}</h2><span className="font-mono text-xs text-muted-foreground">{group.scope.type === "account" ? "account · every project" : group.scope.branchName}</span><span className="ml-auto text-xs text-muted-foreground">{group.skills.length} {group.skills.length === 1 ? "skill" : "skills"}</span></div>
      {!group.skills.length ? <div className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">No skills here yet. Create a focused procedure that agents can reuse.</div> : <div className={cn("grid gap-3", gridClassName)}>{group.skills.map(skill => <button key={skill.path} className="group flex min-w-0 flex-col gap-3 rounded-lg border bg-card p-4 text-left transition-colors hover:border-emerald-600/50 hover:bg-muted/30 focus-visible:outline-2 focus-visible:outline-ring" onClick={event => onOpen({ group: agentScopeKey(group.scope), path: skill.path }, event.currentTarget)}>
        <div className="flex w-full items-start justify-between gap-2"><h3 className="break-all font-mono text-sm font-semibold">{skill.name}</h3><span className={`flex shrink-0 items-center gap-1 text-[10px] ${skill.valid ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}`}>{skill.valid ? <Check className="h-3 w-3" /> : <TriangleAlert className="h-3 w-3" />}{skill.valid ? "Valid" : "Invalid"}</span></div>
        <p className="line-clamp-3 text-sm leading-relaxed text-muted-foreground">{skill.description || skill.errors.join(" ")}</p>
        <div className="mt-auto w-full border-t pt-3 text-[11px] text-muted-foreground"><p className="truncate font-mono">{skill.path}</p>{skill.updatedAt ? <p className="mt-1">Updated {new Date(skill.updatedAt).toLocaleDateString()}</p> : null}</div>
      </button>)}</div>}
    </section>)}
    <p className="text-xs text-muted-foreground">Only valid skills enter the agent index. Supporting text files appear in the skill tree; binary assets and oversized files are not previewed. Project discovery includes .agents/skills and .claude/skills.</p>
  </>;
}

/** Skills (`/skills`): account skills and every project's default-branch skills. */
export function AgentFilesBrowser() {
  const { groups, error, loading, refresh } = useAgentFileGroups();
  const { shown, open, close } = useOpenedSkill(groups, refresh);
  const [creating, setCreating] = useState(false);
  return <main className="flex h-[100dvh] min-h-0 flex-1 flex-col overflow-auto" aria-label="Skills">
    {shown ? <SkillDetail group={shown.group} path={shown.path} onBack={close} refresh={refresh} /> : <>
      <header className="flex flex-wrap items-start justify-between gap-4 border-b p-5 sm:p-7">
        <div><p className="mb-2 font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Agent workspace</p><h1 className="flex items-center gap-2 text-2xl font-semibold"><BookOpen className="h-5 w-5 text-emerald-600" />Skills</h1><p className="mt-2 max-w-2xl text-sm text-muted-foreground">Procedures agents discover when the task calls for them. Type / in a chat to use one yourself. Account-wide and default-branch project skills, in one place.</p><p className="mt-2 text-xs text-muted-foreground">{WORKSPACE_NOTE}</p></div>
        <AgentFileActions loading={loading} canCreate={groups.length > 0} onReload={refresh} onCreate={() => setCreating(true)} />
      </header>
      {error && <p role="alert" className="p-5 text-sm text-destructive">{error}</p>}
      {loading && !groups.length && <p role="status" className="p-6 text-sm text-muted-foreground">Loading instructions and skills…</p>}
      <div className="space-y-8 p-5 sm:p-7"><SkillGroups groups={groups} gridClassName="lg:grid-cols-2 xl:grid-cols-3" onOpen={open} /></div>
    </>}
    {creating && <NewSkill groups={groups} onClose={() => setCreating(false)} onCreated={() => { setCreating(false); refresh(); }} />}
  </main>;
}

/**
 * Branch settings → Instructions & skills: the AGENTS.md files and skills
 * agents on the branch read. The settings page gives it its heading, so an
 * opened skill's name is an h2; the page scrolls, so the skill's files get a
 * height of their own.
 */
export function BranchAgentFiles({ projectId, branchName }: { projectId: string; branchName: string }) {
  const { groups, error, loading, refresh } = useAgentFileGroups({ projectId, branchName });
  const { shown, open, close } = useOpenedSkill(groups, refresh);
  const [creating, setCreating] = useState(false);
  const [instruction, setInstruction] = useState("AGENTS.md");
  const projectGroup = groups.find(group => group.scope.type === "project" && group.scope.projectId === projectId);
  return <div className="@container min-w-0 space-y-8">
    {shown ? <div className="overflow-hidden rounded-lg border"><SkillDetail heading="h2" viewerClassName="h-[70dvh] min-h-[28rem]" group={shown.group} path={shown.path} onBack={close} refresh={refresh} /></div> : <>
      <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-xs text-muted-foreground">{WORKSPACE_NOTE}</p><AgentFileActions loading={loading} canCreate={groups.length > 0} onReload={refresh} onCreate={() => setCreating(true)} /></div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {loading && !groups.length && <p role="status" className="text-sm text-muted-foreground">Loading instructions and skills…</p>}
      {projectGroup && <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-base font-semibold">Branch instructions</h2><GitNotice scope={projectGroup.scope} /></div>
        <div className="flex flex-wrap gap-2"><Button size="sm" variant={instruction === "AGENTS.md" ? "secondary" : "outline"} onClick={() => setInstruction("AGENTS.md")}>Root AGENTS.md</Button>{projectGroup.files.filter(file => file.path !== "AGENTS.md" && file.path.endsWith("/AGENTS.md")).map(file => <Button key={file.path} size="sm" variant={instruction === file.path ? "secondary" : "outline"} onClick={() => setInstruction(file.path)}>{file.path}</Button>)}</div>
        <div className="h-[28rem] overflow-hidden rounded-lg border"><AgentFileEditor key={instruction} scope={projectGroup.scope} path={instruction} /></div>
        <p className="text-xs text-muted-foreground">Account instructions also apply. <Link to="/settings/instructions" className="underline underline-offset-4">Edit account AGENTS.md</Link></p>
      </section>}
      <SkillGroups groups={groups} gridClassName="@xl:grid-cols-2" onOpen={open} />
    </>}
    {creating && <NewSkill groups={groups} onClose={() => setCreating(false)} onCreated={() => { setCreating(false); refresh(); }} />}
  </div>;
}
