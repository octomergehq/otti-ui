/**
 * Change access: take away some of what a device sign-in or an API key
 * allows. Settings only narrows: a sign-in gains access through auth login on
 * the machine that holds it, and an API key never gains any (create another).
 * Before saving, the sheet says what the change takes away, which browsers,
 * workers and remotes registered with it disconnect, and which remotes stay
 * connected with less of your secrets.
 */
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { describeCredentialScopes, type CredentialScope } from "@ricsam/r5d-api/credential-scopes";
import { LOSS_TEXT, narrowingEffects, type CredentialUse } from "@ricsam/r5d-api/credential-uses";
import { client } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { accessSelection, CredentialAccessChoices, resolveAccess, sameAccess, useGrantableScopes, type AccessSelection } from "@/app/components/CredentialAccessChoices";
import { ResponsiveSheet, TOUCH_BUTTON } from "../settings-ui";
import { listUses, nameOfUse } from "./credential-access";

/** The credential Change access is open for. */
export type AccessTarget = { id: string; name: string; type: "device" | "api_key"; scopes: readonly string[]; usedBy: readonly CredentialUse[] };

/** The access a change takes away and what it disconnects or restricts: Change access and the machine settings dialog.
 * `nameOf`: what to call a client ("browser Sam's MacBook"); `kind label` by default. */
export function NarrowingEffects({
  current,
  next,
  usedBy,
  nameOf = nameOfUse,
}: {
  current: readonly string[];
  next: readonly CredentialScope[];
  usedBy: readonly CredentialUse[];
  nameOf?: (use: CredentialUse) => string;
}) {
  const { losses, disconnects, restricts, keepSecrets } = narrowingEffects(current, next, usedBy);
  if (!losses.length) return <p className="text-sm text-muted-foreground">Clear a choice to take that access away.</p>;
  return (
    <div role="status" className="min-w-0 space-y-3 rounded-lg border bg-muted/30 p-3 text-sm">
      <div className="space-y-1">
        <p className="font-medium">What changes</p>
        <ul className="list-disc space-y-0.5 pl-5 text-muted-foreground">
          {losses.map((scope) => (
            <li key={scope}>{LOSS_TEXT[scope]}</li>
          ))}
        </ul>
      </div>
      {disconnects.length ? (
        <div className="space-y-1">
          <p className="font-medium text-destructive">Disconnects</p>
          <ul className="list-disc space-y-0.5 pl-5 text-muted-foreground [overflow-wrap:anywhere]">
            {disconnects.map((use) => (
              <li key={`${use.kind}:${use.label}`}>
                <span className="font-medium text-foreground">{nameOf(use)}</span>
                {use.live ? ": connected now, it disconnects at once." : ": it can't connect again."}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {restricts.length ? (
        <div className="space-y-1">
          <p className="font-medium">Becomes restricted</p>
          <ul className="list-disc space-y-0.5 pl-5 text-muted-foreground [overflow-wrap:anywhere]">
            {restricts.map((use) => (
              <li key={`${use.kind}:${use.label}`}>
                <span className="font-medium text-foreground">{nameOf(use)}</span>: commands started from now on run without any of your secrets and git
                access. Commands already running keep the environment they started with.
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {keepSecrets.length ? (
        <div className="space-y-1">
          <p className="font-medium">Keeps your secrets</p>
          <ul className="list-disc space-y-0.5 pl-5 text-muted-foreground [overflow-wrap:anywhere]">
            {keepSecrets.map((use) => (
              <li key={`${use.kind}:${use.label}`}>
                <span className="font-medium text-foreground">{nameOf(use)}</span>: commands started from now on keep your secrets and git access, but
                not your account: otti no longer works in them.
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

export function ChangeAccessSheet({
  target,
  onClose,
  onSaved,
}: {
  target: AccessTarget | null;
  onClose: () => void;
  /** Refetches the list the credential belongs to. */
  onSaved: (target: AccessTarget) => Promise<unknown>;
}) {
  const [shownTarget, setShownTarget] = useState(target);
  const [selection, setSelection] = useState<AccessSelection>(() => accessSelection(target?.scopes, { expandFull: true }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // What this server grants: Remote with secrets only once its database takes it.
  const offered = useGrantableScopes();
  // Opened for another entry: start from everything that one allows.
  if (target !== shownTarget) {
    setShownTarget(target);
    if (target) {
      setSelection(accessSelection(target.scopes, { expandFull: true }));
      setError(null);
    }
  }

  const current = target?.scopes ?? [];
  const next = resolveAccess(selection, { ceiling: current, offered }).scopes;
  const changed = !!target && next.length > 0 && !sameAccess(next, current);
  const disconnects = target && changed ? narrowingEffects(current, next, target.usedBy).disconnects : [];
  const noun = target?.type === "api_key" ? "key" : "sign-in";

  const save = async () => {
    if (!target || !changed || busy) return;
    setBusy(true);
    setError(null);
    try {
      await client.r5dctlAuthCredentialUpdate({ params: { id: target.id }, body: { scopes: next } });
      toast(`Changed access for ${target.name}`, { description: `It allows ${describeCredentialScopes(next)}.` });
      await onSaved(target).catch(() => undefined);
      onClose();
    } catch (cause) {
      setError(apiErrorMessage(cause, "Could not change its access."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ResponsiveSheet
      open={target !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={target ? `Change access for ${target.name}` : "Change access"}
      description={
        target?.type === "api_key"
          ? "Take away what this key doesn't need. To add access, create another key."
          : "Take away what this sign-in doesn't need. To add access, run auth login on the machine and choose it there."
      }
      dismissible={!busy}
      footer={
        <>
          <Button type="button" variant="ghost" className={TOUCH_BUTTON} disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="change-access-form" variant={disconnects.length ? "destructive" : "default"} className={TOUCH_BUTTON} disabled={!changed || busy}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : null}
            {disconnects.length ? "Save and disconnect" : "Save"}
          </Button>
          {/* Beside Save, so a phone shows it even when the details are scrolled away. */}
          {disconnects.length ? (
            <p className="text-xs text-destructive [overflow-wrap:anywhere] sm:order-first sm:mr-auto sm:self-center">Disconnects {listUses(disconnects)}.</p>
          ) : null}
        </>
      }
    >
      {target ? (
        <form
          id="change-access-form"
          className="min-w-0 space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <p className="text-sm text-muted-foreground">
            It allows <span className="font-medium text-foreground">{describeCredentialScopes(current)}</span> now. Keep only what it needs.
          </p>
          <CredentialAccessChoices
            legend={`Access for ${target.name}`}
            selection={selection}
            onChange={setSelection}
            ceiling={current}
            offered={offered}
            disabled={busy}
            fullWarning={`Whoever holds this ${noun} can do everything you can. Only a new key, sign-in or person waits for your approval.`}
          />
          {next.length ? (
            <NarrowingEffects current={current} next={next} usedBy={target.usedBy} />
          ) : (
            <p role="status" className="text-sm text-muted-foreground">
              Choose at least one. To take all access away, revoke the {noun} instead.
            </p>
          )}
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
        </form>
      ) : null}
    </ResponsiveSheet>
  );
}
