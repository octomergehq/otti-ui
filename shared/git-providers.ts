import { z } from "zod";
import { gitHostKindItems, type HostItemDescriber } from "./git-host-kinds";

/**
 * Git host providers: the code behind a project's remote, compiled in and chosen by the server's edition
 * (`gitProviders`, for example `["ssh", "github", "https"]`, or `["ssh", "https"]` without GitHub). The core speaks
 * neutral words (remote, branch, primary branch, review); a provider supplies its noun, its label's form, its mark and
 * its pieces of the web app. Its server side, credentials included, is the server's; this file is what the web app, the
 * server and the CLI share of it: the ids, the descriptor `getSettings` sends, and the provider's Items (how it labels
 * an issue or review URL of its host).
 */
export const GIT_PROVIDER_IDS = ["ssh", "github", "https"] as const;
export type GitProviderId = (typeof GIT_PROVIDER_IDS)[number];
export const gitProviderIdSchema = z.enum(GIT_PROVIDER_IDS);

/** The web app's pieces a provider registers under its id (src/app/git-providers/): a source for a project's code
 * (the new-project page, a project's Add a remote, the setup checklist's Project step), a section of Settings → Git,
 * and a section of the setup checklist's Access step. */
export const GIT_PROVIDER_PIECES = ["source", "settings", "access"] as const;
export type GitProviderPiece = (typeof GIT_PROVIDER_PIECES)[number];

/**
 * A provider as `getSettings` sends it (`installation.gitProviders`, in the edition's order), and what the web app
 * renders from: its name and mark, the host its remotes live on, what it calls a review and the mark of its labels,
 * whether projects start from its list of repositories, whether an account connects to it, and its pieces.
 */
export const gitProviderDescriptorSchema = z.object({
  id: gitProviderIdSchema,
  /** How the UI names it: "GitHub", "SSH", "HTTPS". */
  name: z.string(),
  /** Its icon in the web app: a mark the web knows (`github`, `key`, `globe`). */
  mark: z.enum(["github", "key", "globe"]),
  /** What a remote of it is called: "GitHub repository", "SSH remote", "HTTPS remote". */
  remoteNoun: z.string(),
  /** The one host its remotes live on (`github.com`); null for a provider of any host (`ssh`, `https`). */
  host: z.string().nullable(),
  /** Its reviews: what it calls one ("pull request"), the mark before a label's number (`#`) and whether r5d can open
   * one (Create pull request); null for a provider without reviews, whose branches' reviews are links. */
  reviews: z.object({ noun: z.string(), mark: z.string(), creates: z.boolean() }).nullable(),
  /** Whether projects start from the account's list of its repositories, and a new repository can be made there. */
  repositories: z.boolean(),
  /** Whether an account connects to it first (GitHub's repository grant): `connectedGitProviders` lists those that did. */
  connects: z.boolean(),
  /** The environment variables its Agent access gives agents' processes once connected (`GH_TOKEN`), by name. */
  agentEnvironment: z.array(z.string()),
  /** The pieces of the web app it shows. */
  pieces: z.array(z.enum(GIT_PROVIDER_PIECES)),
});
export type GitProviderDescriptor = z.infer<typeof gitProviderDescriptorSchema>;

/** Every provider's descriptor. The edition chooses which of them an installation offers. */
export const GIT_PROVIDER_DESCRIPTORS: Readonly<Record<GitProviderId, GitProviderDescriptor>> = Object.freeze({
  ssh: {
    id: "ssh",
    name: "SSH",
    mark: "key",
    remoteNoun: "SSH remote",
    host: null,
    reviews: null,
    repositories: false,
    connects: false,
    agentEnvironment: [],
    pieces: ["source", "settings", "access"],
  },
  github: {
    id: "github",
    name: "GitHub",
    mark: "github",
    remoteNoun: "GitHub repository",
    host: "github.com",
    reviews: { noun: "pull request", mark: "#", creates: true },
    repositories: true,
    connects: true,
    agentEnvironment: ["GH_TOKEN"],
    pieces: ["source", "settings", "access"],
  },
  https: {
    id: "https",
    name: "HTTPS",
    mark: "globe",
    remoteNoun: "HTTPS remote",
    host: null,
    reviews: null,
    repositories: false,
    connects: false,
    agentEnvironment: [],
    pieces: ["source", "settings"],
  },
});

/** A noun of a descriptor in the plural, as sentences use it: "SSH remotes", "GitHub repositories", "pull requests". */
export function pluralNoun(noun: string): string {
  return /[^aeiou]y$/i.test(noun) ? `${noun.slice(0, -1)}ies` : `${noun}s`;
}

/** The descriptors of `ids`, in that order; an id r5d doesn't have is left out. */
export function gitProviderDescriptors(ids: readonly string[]): GitProviderDescriptor[] {
  return ids.flatMap((id) => (GIT_PROVIDER_IDS as readonly string[]).includes(id) ? [GIT_PROVIDER_DESCRIPTORS[id as GitProviderId]] : []);
}

/** The providers' Items (7.3): how each labels an issue or review URL of its own host, before host rules. GitHub's
 * are github.com's GitHub URLs; `ssh` and `https` have none of their own (their links are labelled by host rules). */
export const GIT_PROVIDER_ITEMS: Readonly<Partial<Record<GitProviderId, HostItemDescriber>>> = Object.freeze({
  github: gitHostKindItems("github", "github.com"),
});
