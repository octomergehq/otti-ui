/**
 * Settings → Passkeys: what confirms it's the person before a new key, computer or person gets into the account. Once
 * there is one, only a passkey does; lost ones are removed a day after an emailed code asked for it. A passkey is made in
 * a browser: the desktop app's window and the iPhone app's web view open this page there.
 */
import { useState } from "react";
import { browserSupportsWebAuthn } from "@simplewebauthn/browser";
import { ExternalLink, Fingerprint, Loader2, Plus, Trash2 } from "lucide-react";
import { addPasskey, askNewPasskey, PASSKEY_TOASTS, removePasskey, usePasskeys } from "@/app/confirmation/confirmation";
import { LostPasskeyDialog } from "@/app/confirmation/LostPasskey";
import { answerLost, makePasskey, passkeyErrorText } from "@/app/confirmation/passkey-answer";
import { desktop } from "@/app/desktop/bridge";
import { openInBrowser } from "@/app/desktop/browser-only";
import { phone } from "@/app/phone/bridge";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { PASSKEYS_PATH, type Passkey } from "../../../../shared/confirmation";
import { EmptyState, ErrorState, formatRelativeTime, ListRow, LoadingState, SettingsPage, SettingsSection, StatusBadge, TOUCH_BUTTON, TOUCH_ICON_BUTTON, useConfirm } from "../settings-ui";

export function PasskeysPage() {
  const query = usePasskeys();
  const { confirm, dialog } = useConfirm();
  const [busy, setBusy] = useState<string | null>(null);
  const [lost, setLost] = useState(false);
  const view = query.data?.status === 200 ? query.data.payload : null;
  const elsewhere = desktop || phone;

  // A lost answer leaves open what became of it. The list, read again, shows it.
  const failed = (error: unknown, title: string, change: "added" | "removed") =>
    answerLost(error)
      ? toast.error("The connection was lost", `Look in the list whether the passkey was ${change}.`, PASSKEY_TOASTS)
      : toast.error(title, passkeyErrorText(error, "Try again."), PASSKEY_TOASTS);
  const add = async () => {
    setBusy("add");
    try {
      await addPasskey(await makePasskey(await askNewPasskey()));
      toast("Passkey added", { tone: "success", description: "From now on only a passkey confirms it's you.", topic: PASSKEY_TOASTS });
    } catch (error) {
      failed(error, "No passkey was added", "added");
    }
    setBusy(null);
  };
  const remove = async (passkey: Passkey) => {
    const last = view?.passkeys.length === 1;
    if (!(await confirm({ title: `Remove ${passkey.name}?`, description: last ? "Without a passkey, a code by email confirms it's you." : "Your other passkeys stay.", confirmLabel: "Remove passkey", destructive: true }))) return;
    setBusy(passkey.id);
    try {
      await removePasskey(passkey.id);
    } catch (error) {
      failed(error, "The passkey wasn't removed", "removed");
    }
    setBusy(null);
  };

  return (
    <SettingsPage
      title="Passkeys"
      description="A passkey confirms it's you before a new key, computer or person gets into your account."
      docs={{ page: "get-started/sign-in", anchor: "passkeys" }}
    >
      <SettingsSection title="Your passkeys" description={view && !view.passkeys.length && view.email ? `Until you add one, a code sent to ${view.email} confirms it's you.` : undefined}>
        {query.isError ? (
          <ErrorState message="Could not load your passkeys." onRetry={() => void query.refetch()} />
        ) : !view ? (
          <LoadingState label="Loading your passkeys…" />
        ) : (
          <div className="space-y-3">
            {view.passkeys.length ? (
              <ul aria-label="Passkeys" className="divide-y overflow-hidden rounded-lg border bg-card">
                {view.passkeys.map((passkey) => (
                  <li key={passkey.id}>
                    <ListRow
                      leading={
                        <span aria-hidden className="flex size-9 items-center justify-center rounded-lg border bg-background">
                          <Fingerprint className="size-4" />
                        </span>
                      }
                      title={passkey.name}
                      badges={
                        passkey.synced ? null : (
                          <StatusBadge tone="muted" title="Add a second passkey in case you lose this device.">
                            On one device
                          </StatusBadge>
                        )
                      }
                      subtitle={passkey.lastUsedAt ? `Last used ${formatRelativeTime(passkey.lastUsedAt)}` : `Added ${formatRelativeTime(passkey.createdAt)}`}
                      trailing={
                        elsewhere ? null : (
                          <Button type="button" variant="ghost" size="icon" className={TOUCH_ICON_BUTTON} disabled={busy !== null} aria-label={`Remove ${passkey.name}`} title="Remove" onClick={() => void remove(passkey)}>
                            {busy === passkey.id ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <Trash2 aria-hidden className="size-4" />}
                          </Button>
                        )
                      }
                    />
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="flex flex-wrap items-center justify-between gap-3">
              {elsewhere ? (
                <Button type="button" variant="outline" className={TOUCH_BUTTON} onClick={() => void (phone ? phone.openExternal(new URL(PASSKEYS_PATH, window.location.origin).toString()) : openInBrowser(PASSKEYS_PATH))}>
                  <ExternalLink aria-hidden className="size-4" />
                  Change passkeys in your browser
                </Button>
              ) : browserSupportsWebAuthn() ? (
                <Button type="button" variant={view.passkeys.length ? "outline" : "default"} className={TOUCH_BUTTON} disabled={busy !== null} onClick={() => void add()}>
                  {busy === "add" ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <Plus aria-hidden className="size-4" />}
                  Add a passkey
                </Button>
              ) : (
                <EmptyState>This browser can't use passkeys.</EmptyState>
              )}
              {view.passkeys.length && view.email && !view.reset && !desktop ? (
                <Button type="button" variant="link" size="sm" className="h-auto px-0 text-muted-foreground" onClick={() => setLost(true)}>
                  I lost my passkey
                </Button>
              ) : null}
            </div>
          </div>
        )}
      </SettingsSection>
      <LostPasskeyDialog open={lost} onClose={() => setLost(false)} />
      {dialog}
    </SettingsPage>
  );
}
