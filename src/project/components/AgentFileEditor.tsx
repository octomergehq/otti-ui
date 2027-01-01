import Editor from "@monaco-editor/react";
import { useEffect, useRef, useState } from "react";
import { AlertCircle, Loader2, Pencil, RefreshCw, Save } from "lucide-react";
import { client } from "@/api/client";
import { useSidebarLayout } from "@/app/components/use-sidebar-layout";
import { Button } from "@/components/ui/button";
import { configureMonacoWorkers } from "@/platform-lib/monaco-workers";
import { useMonacoTheme } from "@/platform-hooks/use-monaco-theme";
import { useReloadHold } from "@/platform-hooks/use-frontend-release";
import { guardDrafts } from "@/platform-lib/unsaved-drafts";
import { AGENT_FILE_WRITE_BYTES, type AgentFile, type AgentFileScope } from "../../../shared/agent-files";
import { PRIVATE_INSTRUCTIONS_BYTES, projectInstructionsDirectory } from "../../../shared/project-instructions";
import { TextFilePreview, type MarkdownRenderOptions } from "./TextFilePreview";
import { getLanguageForFile, keepCursorInView } from "./monaco/monaco-utils";
import { agentScopeKey, scopeQuery } from "./agent-file-source";
import { hasPendingAgentMutation, pendingAgentWrite, runAgentFileMutation, useAgentFileUser, agentMutationKey, agentFileConflict, type AgentFileConflict } from "./agent-file-operation";
import { apiErrorMessage } from "@/api/api-error";

type Draft = { draft: string; file: AgentFile | null };
/** The unsaved drafts, by file, for as long as the tab lives: a file left for another, and its editor closed and opened again,
 * find theirs. */
const drafts = new Map<string, Draft>();
const guardPage = guardDrafts(drafts);
function keepDraft(key: string, draft: Draft | null) {
  if (draft) drafts.set(key, draft); else drafts.delete(key);
  guardPage();
}

/** The same checked, canonical file editor serves settings, branch instructions, skills and a project's private AGENTS.md.
 * `markdown` overrides how its preview renders Markdown, for example quieter headings. */
type AgentFileEditorProps = { scope: AgentFileScope; path: string; onSaved?: () => void; markdown?: MarkdownRenderOptions };
export function AgentFileEditor(props: AgentFileEditorProps) {
  const userId = useAgentFileUser();
  const mutationKey = agentMutationKey(userId, `${agentScopeKey(props.scope)}:${props.path}`);
  // Reset the component before effects run for a different account/scope/path.
  // Otherwise the draft effect can save the previous file under the new key
  // while its canonical read is still pending.
  return <ScopedAgentFileEditor key={mutationKey} {...props} userId={userId} mutationKey={mutationKey} />;
}

function ScopedAgentFileEditor({ scope, path, onSaved, markdown, userId, mutationKey: key }: AgentFileEditorProps & { userId: string | null; mutationKey: string }) {
  const [file, setFile] = useState<AgentFile | null>(null);
  const [draft, setDraft] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A save refused because the file changed since it was loaded: the draft is
  // kept, to reload the current version or save over it.
  const [conflict, setConflict] = useState<AgentFileConflict | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const theme = useMonacoTheme();
  const phone = useRef(false);
  phone.current = useSidebarLayout() === "phone";
  const language = getLanguageForFile(path);
  useEffect(() => {
    if (!userId) return;
    let active = true;
    setLoaded(false); setEditing(false); setError(null); setConflict(null); setNotice(null);
    void client.readAgentFile({ query: { ...scopeQuery(scope), path } }).then(({ payload }) => {
      if (!active) return;
      const previous = drafts.get(key);
      // A save whose answer was lost (also before a reload) keeps its draft:
      // Retry save repeats exactly that save.
      const unanswered = previous ? null : pendingAgentWrite(key, path);
      setFile(previous ? previous.file : payload.file);
      setDraft(previous ? previous.draft : unanswered ?? payload.file?.content ?? "");
      setEditing(!!previous || unanswered !== null);
      setLoaded(true);
    }).catch(cause => { if (active) setError(apiErrorMessage(cause, "File operation failed")); });
    return () => { active = false; };
    // key includes user, scope and path; equivalent scope objects must not reset drafts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, version]);
  const draftBytes = new TextEncoder().encode(draft).length;
  const dirty = loaded && draft !== (file?.content ?? "");
  const pending = hasPendingAgentMutation(key);
  useEffect(() => {
    if (!loaded) return;
    keepDraft(key, dirty ? { draft, file } : null);
  }, [key, draft, file, loaded, dirty]);
  // During a save, too, leaving the page asks first and a new release waits.
  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => { if (busy) { event.preventDefault(); event.returnValue = ""; } };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [busy]);
  useReloadHold(busy && "unsaved");
  const reload = () => {
    if (dirty && !window.confirm("Discard your unsaved draft and reload the current file?")) return;
    keepDraft(key, null);
    setVersion(value => value + 1);
  };
  /** Saves the draft over the version `basis` (the loaded one by default):
   * the request answers the outcome. A lost answer keeps the save, and the
   * next save repeats it with the same identity (runAgentFileMutation). */
  async function save(basis?: string) {
    setBusy(true); setError(null); setConflict(null); setNotice(null);
    let saved: string | null | undefined;
    try {
      const { mutation } = await runAgentFileMutation(key, userId, { kind: "write", scope, files: [{ path, expectedSha256: basis ?? file?.sha256 ?? "absent", content: draft }] });
      saved = mutation.kind === "write" ? mutation.files.find(entry => entry.path === path)?.content : undefined;
    } catch (cause) {
      const changed = agentFileConflict(cause);
      if (changed) setConflict(changed); else setError(apiErrorMessage(cause, "File operation failed"));
      setBusy(false);
      return;
    }
    keepDraft(key, null);
    try {
      // The saved file's new version is the conflict token of the next save.
      const { payload } = await client.readAgentFile({ query: { ...scopeQuery(scope), path } });
      setFile(payload.file); setDraft(payload.file?.content ?? ""); setEditing(false);
      setNotice(payload.file?.content === saved
        ? "Saved to the canonical workspace. Agents receive this on their next request."
        : "Saved. Another edit has since changed this file; showing its current version.");
    } catch {
      setEditing(false);
      setNotice("Saved to the canonical workspace. Reload to see its current version before editing it again.");
    } finally { setBusy(false); }
    onSaved?.();
  }
  /** Saves the draft over the version the conflict named, or over the one
   * there now when the server could not read it. */
  async function overwrite() {
    if (conflict?.currentSha256) return save(conflict.currentSha256);
    try {
      const { payload } = await client.readAgentFile({ query: { ...scopeQuery(scope), path } });
      await save(payload.file?.sha256 ?? "absent");
    } catch (cause) { setError(apiErrorMessage(cause, "File operation failed")); }
  }
  const privateInstructions = scope.type === "project-private";
  const tooLarge = draftBytes > AGENT_FILE_WRITE_BYTES || (scope.type === "account" && path === "AGENTS.md" && draft.length > 100000) || (privateInstructions && draftBytes > PRIVATE_INSTRUCTIONS_BYTES);
  return <section className="flex h-full min-h-0 flex-col" aria-label={`${path} editor`}>
    <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2">
      <div className="min-w-0 text-xs text-muted-foreground">
        <span className="font-mono">{scope.type === "account" ? "$OTTI_ROOT/" : scope.type === "project-private" ? `$OTTI_ROOT/${projectInstructionsDirectory(scope.projectId)}/` : ""}{path}</span>
        {loaded && (file ? file.updatedAt ? <p>Updated {new Date(file.updatedAt).toLocaleString()}</p> : null : <p>Not created yet</p>)}
      </div>
      <div className="flex gap-1">
        <Button size="sm" variant="ghost" disabled={busy || pending} onClick={reload}><RefreshCw className="h-3.5 w-3.5" />Reload</Button>
        {pending && <Button size="sm" disabled={busy} onClick={() => void save()}>{busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}Retry save</Button>}
        {!editing ? <Button size="sm" variant="outline" disabled={!loaded || busy || pending} onClick={() => setEditing(true)}><Pencil className="h-3.5 w-3.5" />{file ? "Edit" : "Create file"}</Button> : <>
          <Button size="sm" variant="ghost" disabled={busy || pending} onClick={() => { if (!dirty || window.confirm("Discard your unsaved changes?")) { setDraft(file?.content ?? ""); setEditing(false); setConflict(null); } }}>Cancel</Button>
          <Button size="sm" disabled={busy || pending || !!conflict || tooLarge || (!dirty && !!file)} onClick={() => void save()}>{busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}{busy ? "Saving…" : "Save"}</Button>
        </>}
      </div>
    </div>
    {conflict && <div role="alert" className="border-b border-amber-500/40 bg-amber-500/5 px-4 py-3 text-sm">
      <p className="flex items-start gap-2 text-amber-700 dark:text-amber-400"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{conflict.currentSha256 === "absent" ? "This file was deleted after you loaded it." : "This file changed after you loaded it, by another save or an agent."} Nothing was saved; your draft is kept.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button size="sm" variant="outline" disabled={busy} onClick={reload}><RefreshCw className="h-3.5 w-3.5" />Reload the current version</Button>
        <Button size="sm" disabled={busy || tooLarge} onClick={() => void overwrite()}>{busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}{conflict.currentSha256 === "absent" ? "Create it from my draft" : "Save my draft over it"}</Button>
      </div>
    </div>}
    {error && <div role="alert" className="border-b border-destructive/30 bg-destructive/5 px-4 py-3 text-sm"><p className="flex items-start gap-2 text-destructive"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</p><p className="mt-1 text-muted-foreground">{pending ? "The answer did not arrive, so the save may have happened. Retry save asks for the same save again; it is never applied twice." : "Your draft is kept, including when switching files."}</p></div>}
    {pending && !error && !busy && <p role="status" className="border-b px-4 py-2 text-xs text-muted-foreground">An earlier save of this file has no answer yet. Retry save asks for it again; it is never applied twice.</p>}
    {notice && <p role="status" className="border-b px-4 py-2 text-xs text-emerald-600 dark:text-emerald-400">{notice}</p>}
    {!loaded && !error && <p role="status" className="p-6 text-sm text-muted-foreground">Loading canonical file…</p>}
    {loaded && <div className="min-h-0 flex-1 overflow-hidden">
      {editing ? <Editor beforeMount={configureMonacoWorkers} onMount={(editor, monaco) => keepCursorInView(editor, monaco, () => phone.current)} path={`agent-file:${key}`} language={language} theme={theme} value={draft} onChange={value => setDraft(value ?? "")} height="100%" loading={<textarea aria-label={`Edit ${path}`} value={draft} disabled={busy || pending} onChange={event => setDraft(event.target.value)} className="h-full w-full resize-none bg-background p-4 font-mono text-sm outline-none" />} options={{ readOnly: busy || pending, ariaLabel: `Edit ${path}`, minimap: { enabled: false }, automaticLayout: true, scrollBeyondLastLine: false, wordWrap: "on", fontSize: 13, padding: { top: 12 } }} /> : <TextFilePreview path={path} modelPath={`agent-preview:${key}`} content={file?.content ?? ""} markdown={markdown} markdownContent={path.endsWith("/SKILL.md") ? (file?.content ?? "").replace(/^\uFEFF?---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/, "") : undefined} language={language} />}
    </div>}
    {editing && !privateInstructions && <p className={`border-t px-4 py-1 text-xs ${draftBytes > AGENT_FILE_WRITE_BYTES ? "text-destructive" : "text-muted-foreground in-data-cramped:hidden"}`}>{Math.ceil(draftBytes / 1024)} / 512 KiB UTF-8 write limit{draftBytes > AGENT_FILE_WRITE_BYTES ? " — reduce this file before saving." : ""}</p>}
    {privateInstructions && editing && <p className={`border-t px-4 py-1 text-xs ${draftBytes > PRIVATE_INSTRUCTIONS_BYTES ? "text-destructive" : "text-muted-foreground in-data-cramped:hidden"}`}>{draftBytes.toLocaleString()} / {PRIVATE_INSTRUCTIONS_BYTES.toLocaleString()} bytes (32 KiB of UTF-8){draftBytes > PRIVATE_INSTRUCTIONS_BYTES ? " — shorten it before saving" : ""} · Never include secrets; use credential names.</p>}
    {scope.type === "account" && path === "AGENTS.md" && editing && <p className={`border-t px-4 py-1 text-xs ${draft.length > 100000 ? "text-destructive" : "text-muted-foreground in-data-cramped:hidden"}`}>{draft.length.toLocaleString()} / 100,000 characters · Never include secrets; use credential names.</p>}
  </section>;
}
