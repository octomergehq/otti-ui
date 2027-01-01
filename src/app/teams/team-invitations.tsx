import { useEffect, useRef, useState, type ReactNode } from "react";
import { AtSign, Loader2, Mail, Send, UserPlus, X } from "lucide-react";
import { client } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PRODUCT_NAME } from "@/app/product-name";
import { cn } from "@/lib/utils";
import { serverNow } from "@/platform-lib/server-clock";
import { parseTeamInvitee, TEAM_INVITATION_EMAIL_LIMITS, teamInvitationWait } from "../../../shared/teams";
import { emailDeliveryState, type EmailDelivery } from "./email-delivery";
import { PersonAvatar, relativeTime, type TeamPerson } from "./team-ui";

/** The Members page's Invitations: the invite field, which shows who
 * what is typed names as it is typed, and the pending invitations with the account each names, its email's state and
 * Send email or Resend. */

/** An invitation's invitee: an account (`invitee`, by handle), someone without an account by email, or a
 * GitHub username (an invitation made before handles). */
export type Invitation = {
  id: string;
  handle: string | null;
  email: string | null;
  githubUsername: string | null;
  role: "admin" | "member";
  createdAt: string;
  invitee: TeamPerson | null;
  /** Its latest email, as its admins read it. */
  emailDelivery: EmailDelivery | null;
};
type InviteePreview = {
  kind: "account" | "email" | "unknown_handle" | "invalid";
  person: TeamPerson | null;
  email: string | null;
  handle: string | null;
  member: boolean;
  invited: boolean;
  emails: boolean;
};
type PreviewState =
  | { state: "idle" }
  | { state: "checking" }
  | { state: "ready"; preview: InviteePreview }
  | { state: "unknown"; message: string };

/** What the invite field names, asked 300 ms after the last keystroke: only a whole handle or a whole address. The answer
 * also says whether they are in the team or invited already, so it is asked again when either changes (`people`: the IDs
 * of the team's members and invitations), and the answer on show stays until the new one comes. */
function useInviteePreview(team: string, people: string, value: string): PreviewState {
  const typed = parseTeamInvitee(value);
  const key = typed ? ("handle" in typed ? `@${typed.handle}` : typed.email) : "";
  const [state, setState] = useState<PreviewState>({ state: "idle" });
  // Whom the answer on show is about, in which team; null while there is none.
  const answered = useRef<string | null>(null);
  useEffect(() => {
    if (!key) {
      answered.current = null;
      setState({ state: "idle" });
      return;
    }
    const asked = `${team}:${key}`;
    if (answered.current !== asked) {
      answered.current = null;
      setState({ state: "checking" });
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      client
        .previewTeamInvitee({ params: { team }, query: { invitee: key }, abortSignal: controller.signal })
        .then((response) => {
          answered.current = asked;
          setState({ state: "ready", preview: response.payload as InviteePreview });
        })
        .catch((cause) => {
          if (controller.signal.aborted) return;
          answered.current = null;
          setState({ state: "unknown", message: apiErrorMessage(cause, "Couldn't look them up.") });
        });
    }, 300);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [team, people, key]);
  return state;
}

/** The server's time at this render, rendered again every half minute while `active`: Resend's wait ends while the page
 * is open. */
function useNow(active: boolean) {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => setTick((value) => value + 1), 30_000);
    return () => window.clearInterval(timer);
  }, [active]);
  return serverNow();
}

/** A round mark the size of an avatar, for an invitee who isn't an account. */
function MarkAvatar({ children, tone = "muted", className }: { children: ReactNode; tone?: "muted" | "warn"; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full",
        tone === "warn" ? "bg-amber-500/10 text-amber-700 dark:text-amber-400" : "bg-muted text-muted-foreground",
        className,
      )}
    >
      {children}
    </span>
  );
}

/** Who the invite field names, under it as Google's sharing dialogs show it: the account's picture, name and handle,
 * or the address without an account, and what inviting them does. */
function InviteePreviewRow({ state }: { state: PreviewState }) {
  if (state.state === "idle") return null;
  let avatar: ReactNode;
  let title: ReactNode;
  let detail: ReactNode;
  let tone: "info" | "warn" = "info";
  if (state.state === "checking") {
    avatar = <MarkAvatar className="size-8"><Loader2 className="h-4 w-4 animate-spin" /></MarkAvatar>;
    title = <span className="text-muted-foreground">Looking them up…</span>;
    detail = null;
  } else if (state.state === "unknown") {
    avatar = <MarkAvatar className="size-8"><AtSign className="h-4 w-4" /></MarkAvatar>;
    title = <span className="text-muted-foreground">{state.message}</span>;
    detail = null;
  } else {
    const { preview } = state;
    const already = preview.member ? "Already a member of the team." : preview.invited ? "Already invited." : null;
    if (preview.kind === "invalid") return null;
    if (preview.kind === "unknown_handle") {
      tone = "warn";
      avatar = <MarkAvatar tone="warn" className="size-8"><AtSign className="h-4 w-4" /></MarkAvatar>;
      title = <span className="font-medium">@{preview.handle}</span>;
      detail = `No ${PRODUCT_NAME} account has this handle. Invite them by email instead.`;
    } else if (preview.kind === "account" && preview.person) {
      avatar = <PersonAvatar person={preview.person} className="size-8 text-xs" />;
      title = (
        <>
          <span className="font-medium">{preview.person.name}</span> <span className="text-muted-foreground">@{preview.person.handle}</span>
        </>
      );
      detail = already ?? (preview.emails
        ? `Has an ${PRODUCT_NAME} account. They'll get an email and find the invitation on their Teams page.`
        : `Has an ${PRODUCT_NAME} account. They'll find the invitation on their Teams page.`);
      if (already) tone = "warn";
    } else {
      avatar = <MarkAvatar className="size-8"><Mail className="h-4 w-4" /></MarkAvatar>;
      title = <span className="font-medium">{preview.email}</span>;
      detail = already ?? (preview.emails
        ? `No ${PRODUCT_NAME} account yet. They'll get an email to sign up with this address and join.`
        : `No ${PRODUCT_NAME} account yet. They join by signing up with this address; this installation doesn't send email.`);
      if (already) tone = "warn";
    }
  }
  return (
    <div role="status" aria-live="polite" className={cn("flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm", tone === "warn" ? "bg-amber-500/10" : "bg-muted/50")}>
      {avatar}
      <span className="min-w-0 flex-1">
        <span className="block truncate">{title}</span>
        {detail ? <span className="block text-xs text-muted-foreground">{detail}</span> : null}
      </span>
    </div>
  );
}

function InvitationRow({ invitation, team, pending, run, now }: {
  invitation: Invitation;
  team: string;
  pending: string | null;
  run: (key: string, action: () => Promise<unknown>, after?: () => void) => Promise<void>;
  now: number;
}) {
  const person = invitation.invitee;
  const title = person ? person.name : invitation.email ?? (invitation.handle ? `@${invitation.handle}` : `@${invitation.githubUsername} on GitHub`);
  const subtitle = person ? `@${person.handle}` : invitation.email ? "by email" : invitation.handle ? null : "GitHub username";
  const email = emailDeliveryState(invitation.emailDelivery);
  // Resend waits after an email that may have reached them; one that didn't can be asked for again at once.
  const resendAt = invitation.emailDelivery && email.reached
    ? new Date(invitation.emailDelivery.requestedAt).getTime() + TEAM_INVITATION_EMAIL_LIMITS.resendIntervalMs
    : 0;
  const queued = invitation.emailDelivery?.status === "queued";
  const waiting = !queued && resendAt > now;
  const sendKey = `invitation-email:${invitation.id}`;
  const label = email.reached ? (waiting ? `Resend in ${teamInvitationWait(resendAt - now, true)}` : "Resend") : "Send email";
  return (
    // On a narrow screen the buttons go under the invitation, which keeps the row's width for its words.
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3 text-sm">
      <span className="flex min-w-0 flex-1 basis-60 items-center gap-3">
        {person ? <PersonAvatar person={person} className="size-8 text-xs" /> : <MarkAvatar className="size-8">{invitation.email ? <Mail className="h-4 w-4" /> : <AtSign className="h-4 w-4" />}</MarkAvatar>}
        <span className="min-w-0 flex-1">
          <span className="block font-medium [overflow-wrap:anywhere]">{title}</span>
          <span className="block text-xs text-muted-foreground [overflow-wrap:anywhere]">
            {subtitle ? `${subtitle} · ` : ""}
            {invitation.role} · invited {relativeTime(invitation.createdAt)}
          </span>
          <span className="mt-0.5 flex items-start gap-1 text-xs text-muted-foreground">
            <span className="mt-px">{email.icon}</span>
            <span>{email.text}</span>
          </span>
        </span>
      </span>
      <span className="ml-auto flex shrink-0 items-center gap-1">
        <Button
          variant="ghost"
          size="sm"
          disabled={pending !== null || queued || waiting}
          onClick={() => void run(sendKey, () => client.resendTeamInvitationEmail({ params: { team, invitationId: invitation.id } }))}
        >
          {pending === sendKey ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          {label}
        </Button>
        <Button variant="ghost" size="sm" disabled={pending !== null} onClick={() => void run(`invitation:${invitation.id}`, () => client.deleteTeamInvitation({ params: { team, invitationId: invitation.id } }))}>
          <X className="h-4 w-4" />
          Revoke
        </Button>
      </span>
    </li>
  );
}

export function Invitations({ team, members, invitations, pending, run, seatPrice, teamName }: {
  team: string;
  members: ReadonlyArray<{ id: string }>;
  invitations: Invitation[];
  pending: string | null;
  run: (key: string, action: () => Promise<unknown>, after?: () => void) => Promise<void>;
  /** The Team plan's price of a member, where the plan covers the team. */
  seatPrice: string | null;
  teamName: string;
}) {
  const [invitee, setInvitee] = useState("");
  const [role, setRole] = useState<"admin" | "member">("member");
  const field = useRef<HTMLInputElement>(null);
  const preview = useInviteePreview(team, [...members, ...invitations].map(({ id }) => id).join(","), invitee);
  // What the server would refuse: anything but a whole handle or address, such as one still being typed (`name@`), and what
  // the preview found: a handle nobody has, a member, someone invited already.
  const refused = !parseTeamInvitee(invitee) || (preview.state === "ready" && (preview.preview.kind === "unknown_handle" || preview.preview.member || preview.preview.invited));
  const now = useNow(invitations.some((invitation) => invitation.emailDelivery && invitation.emailDelivery.status !== "not_sent" && invitation.emailDelivery.status !== "failed"));
  // The team page's Invite leads here (`#invite`): the field takes the focus.
  useEffect(() => {
    const focus = () => window.location.hash === "#invite" && field.current?.focus();
    focus();
    window.addEventListener("popstate", focus);
    return () => window.removeEventListener("popstate", focus);
  }, []);
  return (
    <section id="invite" aria-labelledby="invitations-heading" className="scroll-mt-4 space-y-2">
      <h2 id="invitations-heading" className="text-sm font-medium">Invitations</h2>
      <form
        className="flex flex-wrap items-end gap-2 rounded-lg border p-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (refused) return;
          void run("invite", () => client.createTeamInvitation({ params: { team }, body: { invitee: invitee.trim(), role } }), () => setInvitee(""));
        }}
      >
        <label className="grid min-w-56 flex-1 gap-1.5 text-xs font-medium">
          Handle or email
          <Input ref={field} value={invitee} autoComplete="off" spellCheck={false} onChange={(event) => setInvitee(event.target.value)} placeholder="octocat or someone@example.com" />
        </label>
        <label className="grid gap-1.5 text-xs font-medium">
          Role
          <select value={role} onChange={(event) => setRole(event.target.value as "admin" | "member")} className="h-9 rounded-md border bg-background px-2 text-sm">
            <option value="member">Member</option>
            <option value="admin">Admin</option>
          </select>
        </label>
        <Button type="submit" disabled={pending !== null || refused}>
          {pending === "invite" ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
          Invite
        </Button>
        <InviteePreviewRow state={preview} />
        <p className="w-full text-xs text-muted-foreground">
          {/* True with mail on or off: the preview and each invitation's row say whether it is emailed. */}
          Invite people by their {PRODUCT_NAME} handle or their email address. They accept the invitation on their Teams page after signing in;
          an invitation by email also lets someone without an account sign up with that address.
          {seatPrice ? ` ${teamName} is on the Team plan: each member who accepts adds a seat (${seatPrice}) to its bill, prorated.` : ""}
        </p>
      </form>
      {invitations.length ? (
        <ul className="divide-y rounded-lg border">
          {invitations.map((invitation) => (
            <InvitationRow key={invitation.id} invitation={invitation} team={team} pending={pending} run={run} now={now} />
          ))}
        </ul>
      ) : null}
    </section>
  );
}
