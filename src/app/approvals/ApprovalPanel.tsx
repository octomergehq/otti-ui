/**
 * One request that waits for the account's owner: what is asked, by whom, after whose message and who else can prompt
 * there, then Approve, which confirms it's them, or Deny. Approving counts for this request alone.
 */
import { useState, type ReactNode } from "react";
import { Check, CircleSlash, Clock, Loader2, ShieldCheck } from "lucide-react";
import { apiErrorMessage } from "@/api/api-error";
import { askForRecentSignIn, useResumeAfterRecentSignIn } from "@/app/recent-sign-in";
import { AppLink, PersonAvatar } from "@/app/teams/team-ui";
import { desktop } from "@/app/desktop/bridge";
import { openInBrowser } from "@/app/desktop/browser-only";
import { formatDateTime } from "@/app/settings/settings-ui";
import { Button } from "@/components/ui/button";
import { promptAccessUntil } from "../../../shared/prompt-access";
import { approvalPath, type ApprovalView } from "../../../shared/approvals";
import { ConfirmCode } from "./confirm-code";
import { approveRequest, denyRequest, sendApprovalCode } from "./approvals";

const time = (value: string) => {
  const at = new Date(value);
  const today = at.toDateString() === new Date().toDateString();
  return today ? at.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }) : at.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
};

/** `own`: the person at this window asked it themselves, just now (Otti Desktop), so nobody needs to be named. */
export function ApprovalPanel({ approval, own = false, onDecided }: { approval: ApprovalView; own?: boolean; onDecided?: (approved: boolean) => void }) {
  const [step, setStep] = useState<"ask" | "code">("ask");
  const [busy, setBusy] = useState<"approve" | "deny" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const method = approval.confirm.methods[0];
  const run = async (which: "approve" | "deny", act: () => Promise<unknown>) => {
    setBusy(which);
    setError(null);
    try {
      await act();
      onDecided?.(which === "approve");
    } catch (cause) {
      setError(apiErrorMessage(cause, which === "approve" ? "It couldn't be approved. Try again." : "It couldn't be denied. Try again."));
    }
    setBusy(null);
  };
  // Back from signing in again, which confirms it where the installation asks for that: approved by itself.
  useResumeAfterRecentSignIn(approval.status === "pending" && method === "sign_in" ? `approval:${approval.id}` : null, () => void run("approve", () => approveRequest(approval.id, {})));
  const submitCode = async (code: string) => {
    await approveRequest(approval.id, { code });
    onDecided?.(true);
  };
  const approve = () => {
    if (method === "code") return setStep("code");
    if (approval.confirm.signedIn) return void run("approve", () => approveRequest(approval.id, {}));
    if (desktop) return void openInBrowser(approvalPath(approval.id));
    askForRecentSignIn({ what: approval.what, resume: `approval:${approval.id}` });
  };

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold tracking-tight">{approval.title}</h1>
      <dl className="divide-y divide-border rounded-lg border border-border text-sm">
        {approval.rows.map((row) => (
          <div key={`${row.name}:${row.value}`} className="flex items-baseline justify-between gap-4 px-4 py-2.5">
            <dt className="shrink-0 text-muted-foreground">{row.name}</dt>
            <dd className="min-w-0 text-right font-medium [overflow-wrap:anywhere]">
              {row.path ? (
                <AppLink href={row.path} className="underline underline-offset-4">
                  {row.value}
                </AppLink>
              ) : (
                row.value
              )}
            </dd>
          </div>
        ))}
      </dl>
      {own ? null : <Asked approval={approval} />}
      {approval.status !== "pending" ? (
        <Outcome approval={approval} />
      ) : step === "code" ? (
        <div className="space-y-4">
          <ConfirmCode send={() => sendApprovalCode(approval.id)} submit={submitCode} />
          <Button type="button" variant="outline" className="h-11 w-full" onClick={() => setStep("ask")}>
            Back
          </Button>
        </div>
      ) : (
        <div className="space-y-2.5">
          {method ? null : <p className="text-sm text-muted-foreground">Approving isn't possible right now. Try again in a few minutes.</p>}
          <Button type="button" className="h-11 w-full" disabled={busy !== null || !method} onClick={approve}>
            {busy === "approve" ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <ShieldCheck aria-hidden className="size-4" />}
            {method === "sign_in" && desktop ? "Approve in your browser" : "Approve"}
          </Button>
          <Button type="button" variant="outline" className="h-11 w-full" disabled={busy !== null} onClick={() => void run("deny", () => denyRequest(approval.id))}>
            {busy === "deny" ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
            Deny
          </Button>
        </div>
      )}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Who asked, after whose message, and who else can prompt there. */
function Asked({ approval }: { approval: ApprovalView }) {
  return (
    <div className="space-y-3 text-sm">
      <p className="[overflow-wrap:anywhere]">
        {approval.chat ? (
          <>
            Asked by the agent in{" "}
            <AppLink href={approval.chat.path} className="font-medium underline underline-offset-4">
              {approval.chat.name ?? "Untitled chat"}
            </AppLink>
            {approval.computer ? ` on ${approval.computer}` : ""}, {time(approval.createdAt)}
            {approval.message ? ", after this message:" : "."}
          </>
        ) : (
          `${approval.asker} asked, ${time(approval.createdAt)}.`
        )}
      </p>
      {approval.message ? (
        <blockquote className="space-y-1.5 rounded-lg bg-muted px-4 py-3">
          <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <PersonAvatar person={approval.message.author} />
            <span className="font-medium">{approval.message.author.you ? "You" : approval.message.author.name}</span>
            <span className="text-xs text-muted-foreground" title={formatDateTime(approval.message.sentAt)}>
              {time(approval.message.sentAt)}
              {approval.message.chat ? ` in ${approval.message.chat.name ?? "another chat"}` : ""}
            </span>
          </p>
          <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{approval.message.text || "A message without text"}</p>
        </blockquote>
      ) : null}
      {approval.prompters.map((prompter) => (
        <p key={prompter.name} className="text-muted-foreground">
          {prompter.name} can prompt this chat {promptAccessUntil(prompter.until)}.
        </p>
      ))}
    </div>
  );
}

/** What became of it. */
function Outcome({ approval }: { approval: ApprovalView }) {
  const said = (icon: ReactNode, text: string) => (
    <p role="status" className="flex items-center gap-2 text-sm font-medium">
      {icon}
      {text}
    </p>
  );
  if (approval.status === "denied") return said(<CircleSlash aria-hidden className="size-4 text-destructive" />, "You denied this.");
  if (approval.status === "expired") return said(<Clock aria-hidden className="size-4 text-muted-foreground" />, approval.unused ? "You approved this, but it wasn't used within an hour." : "This request ended before it was approved.");
  return said(<Check aria-hidden className="size-4 text-emerald-600 dark:text-emerald-400" />, "You approved this.");
}
