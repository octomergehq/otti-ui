/**
 * Add project for an SSH or HTTPS remote (createProject) that a lost answer never leaves stuck: New project,
 * the setup checklist's Project step and a launch link's dialog. The request records the project before it checks
 * access and imports, so an attempt whose answer was lost (a network error, the edge's time limit, a 5xx that doesn't
 * say nothing was recorded) may have made it. The account's project of that name with that remote is then looked for,
 * at once and again before the next attempt, and the setup goes on with it. Until it is found, or another attempt is
 * answered, the attempt is held (`held`): its name stays the name field's and doesn't read as a taken one, since the
 * project list may already hold the project it made.
 */
import { useState } from "react";
import { client, queryClient } from "@/api/client";
import { ofAccount, useAccount, type Account } from "@/app/account-scope";
import { apiErrorCode, apiErrorMessage } from "@/api/api-error";
import { lostAnswerReason, requestOutcomeUnknown } from "@/api/request-outcome";
import { remoteLocationOf } from "../../../shared/git-remote-identity";
import { PRODUCT_NAME } from "@/app/product-name";
import { refreshProjectFolders } from "@/app/folders/folders";

export type AddedProject = { id: string; slug: string };
type RemoteInput = { type: "ssh"; url: string; key: "deploy" | "account" } | { type: "https"; url: string; username?: string; token?: string };
type Attempt = { slug: string; url: string };

/** What replacing a remote being set up took out with it (connectProjectRepository's `replaced`). */
export type ReplacedRemote = { url: string; deployKey: { fingerprint: string } | null; httpsCredential: boolean };

/** What a remote that replaced one being set up says: what went with the old one, to remove or revoke on its host
 * too, then `next`, what is left to do. */
export function replacedRemoteNotice(replaced: ReplacedRemote | undefined, next: string): string {
  if (!replaced) return next;
  const location = remoteLocationOf(replaced.url);
  const host = location ? (location.port === (location.transport === "ssh" ? 22 : 443) ? location.host : `${location.host}:${location.port}`) : "the host";
  return [
    `It replaced ${replaced.url}.`,
    replaced.deployKey ? `${PRODUCT_NAME} deleted the old remote's deploy key (${replaced.deployKey.fingerprint}): if you added it to the repository, remove it on ${host} too.` : null,
    replaced.httpsCredential ? `${PRODUCT_NAME} deleted the access token it kept for the old remote: revoke it on ${host} if nothing else uses it.` : null,
    next,
  ].filter(Boolean).join(" ");
}

/** Refusals that say the name, or the repository, is one of the account's projects already: an earlier attempt's. */
const EXISTS: ReadonlySet<string> = new Set(["project_slug_taken", "repository_already_added"]);

/** Whether two remote URLs name one repository: the same transport, host, port and path, in any case. */
export function sameRemote(left: string, right: string): boolean {
  const a = remoteLocationOf(left), b = remoteLocationOf(right);
  return !!a && !!b && a.transport === b.transport && a.host === b.host && a.port === b.port && a.path.toLowerCase() === b.path.toLowerCase();
}

const sameAttempt = (left: Attempt, right: Attempt) => left.slug.toLowerCase() === right.slug.toLowerCase() && sameRemote(left.url, right.url);

/** The account's project named `slug` (in any case) whose remote is `url`, or null. */
async function findAddedProject({ slug, url }: Attempt, account: Account): Promise<AddedProject | null> {
  const project = (await client.getProjects({})).payload.find((entry) => ofAccount(entry, account.team) && entry.slug.toLowerCase() === slug.toLowerCase());
  if (!project) return null;
  const { connection } = (await client.getProjectRepoConnection({ params: { projectId: project.id } })).payload;
  return connection && sameRemote(connection.url, url) ? { id: project.id, slug: project.slug } : null;
}

export function useAddRemoteProject(onAdded: (project: AddedProject) => void) {
  const account = useAccount();
  const [pending, setPending] = useState<Attempt | null>(null);
  const [lost, setLost] = useState<Attempt | null>(null);
  const [error, setError] = useState<string | null>(null);
  const added = (project: AddedProject) => {
    setLost(null);
    void queryClient.invalidateQueries({ queryKey: ["getProjects"] });
    void refreshProjectFolders();
    onAdded({ id: project.id, slug: project.slug });
  };
  const add = async (slug: string, remote: RemoteInput) => {
    if (pending) return;
    const attempt = { slug: slug.trim(), url: remote.url.trim() };
    // A repeat of an attempt whose answer was lost looks for the project that attempt made first.
    const repeat = !!lost && sameAttempt(lost, attempt);
    setPending(attempt);
    setError(null);
    try {
      const found = repeat ? await findAddedProject(attempt, account) : null;
      added(found ?? (await account.client.createProject({ body: { slug: attempt.slug, remote: { ...remote, url: attempt.url } } })).payload);
    } catch (cause) {
      const unknown = requestOutcomeUnknown(cause);
      const found = unknown || EXISTS.has(apiErrorCode(cause) ?? "") ? await findAddedProject(attempt, account).catch(() => null) : null;
      if (found) return added(found);
      // Only a lost answer may have made a project; any other answer says what happened.
      setLost(unknown ? attempt : null);
      const reason = unknown ? lostAnswerReason(cause) : null;
      setError(
        unknown
          ? `The project may have been added, but no answer came back${reason && reason !== "no answer" ? ` (${reason})` : ""}. Add it again: that continues with it if it was.`
          : apiErrorMessage(cause, "Could not add the project."),
      );
    } finally {
      setPending(null);
    }
  };
  /** The attempt with the remote `url` that runs now, or whose answer was lost: its name is the name field's, and not a
   * taken name. */
  const held = (url: string): Attempt | null => [pending, lost].find((attempt): attempt is Attempt => !!attempt && sameRemote(attempt.url, url)) ?? null;
  const reset = () => {
    setLost(null);
    setError(null);
  };
  return { add, busy: pending !== null, error, held, reset };
}
