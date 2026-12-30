/**
 * Each git provider's own pieces of the web app, registered under
 * its id, as the descriptor's `pieces` say it shows them. The surfaces render
 * from the descriptors `getSettings` sends (git-providers.ts) and take a
 * provider's pieces from here; a provider whose descriptor has a list of
 * repositories gets the repository pickers of repositories.tsx, with its own
 * `Connect`. Nothing outside a provider's pieces asks which provider it is.
 */
import type { ComponentType } from "react";
import { Github, Globe, KeyRound } from "lucide-react";
import { GitHostsSettings } from "@/app/components/GitHostsSettings";
import { SshHostAliasesSettings } from "@/app/components/SshHostAliasesSettings";
import { SshHostKeysSettings } from "@/app/components/SshHostKeysSettings";
import { SshRemoteSetup } from "@/app/components/SshRemoteSetup";
import { HttpsRemoteSetup } from "@/app/components/HttpsRemoteSetup";
import { HttpsHostsSettings } from "@/app/components/HttpsHostsSettings";
import type { GitProviderDescriptor, GitProviderId } from "../../../shared/git-providers";
import type { AddedProject } from "./add-remote-project";
import { GitHubConnect } from "./github/GitHubConnect";
import { GitHubSettingsSection } from "./github/GitHubSettingsSection";
import { SshNewProjectSource } from "./ssh/SshNewProjectSource";
import { SshAddRemote } from "./ssh/SshAddRemote";
import { SshOnboardingSource } from "./ssh/SshOnboardingSource";
import { HttpsNewProjectSource } from "./https/HttpsNewProjectSource";
import { HttpsAddRemote } from "./https/HttpsAddRemote";
import { HttpsOnboardingSource } from "./https/HttpsOnboardingSource";
import { PRODUCT_NAME } from "@/app/product-name";

/** What the new-project page gives a source. */
export type SourceProps = { takenSlugs: readonly string[]; slugProblem: (slug: string) => string | null; disabled: boolean };
/** What a project's Add a remote gives a provider's way to add one. `onConnected`: the remote was added; the remote's
 * setup, which takes the form's place, shows its access check and connection, so `notice` says only what it can't (what
 * a replaced remote took with it). `replace`: the remote replaces the project's remote being set up (Use another remote
 * instead, ReplaceRemote.tsx), whose URL made over this transport is `initialUrl`. */
export type AddRemoteProps = {
  projectId: string;
  onConnected: (notice?: string) => void;
  onError: (message: string) => void;
  initialUrl?: string;
  replace?: boolean;
};
/** What the setup checklist's Project step gives a provider's own source. `onCreated`: it added the project, whose remote's
 * setup then takes the form's place. */
export type OnboardingSourceProps = {
  takenSlugs: readonly string[];
  slugProblem: (slug: string) => string | null;
  busy: boolean;
  onCreated: (project: AddedProject) => void;
};

export type GitProviderPieces = {
  /** Its source's words on the new-project page and in the setup checklist. `teamBody`: for a project of a team's own,
   * where no person's GitHub connection is offered, so that github.com is one of its hosts. */
  source: { title: string; body: string; teamBody?: string; short: string };
  /** Connects the account to it (GitHub's repository grant): a form that leaves for the provider and comes back. */
  Connect?: ComponentType<{ returnTo?: string; again?: boolean; quiet?: boolean }>;
  /** Its section of Settings → Git. */
  SettingsSection?: ComponentType<{ connected: boolean }>;
  /** Its own new-project source (SSH's URL and key); a provider with repositories gets the repository list instead. */
  NewProjectSource?: ComponentType<SourceProps>;
  /** Its own way to add a remote to a project without one (SSH's form); a provider with repositories gets the list. */
  AddRemote?: ComponentType<AddRemoteProps>;
  /** A project's remote of it in project settings, in every state (SSH's keys, host key and Check access); without
   * it, the remote panel shows the connection and, for a refused import, the repository list again. */
  RemoteSetup?: ComponentType<{ projectId: string }>;
  /** Its own source in the setup checklist's Project step (SSH's); a provider with repositories gets the list. */
  OnboardingSource?: ComponentType<OnboardingSourceProps>;
};

const PIECES: Readonly<Record<GitProviderId, GitProviderPieces>> = {
  ssh: {
    source: {
      title: "SSH remote (any git host)",
      body: `GitLab, Gitea, Forgejo or any other git host, with a key ${PRODUCT_NAME} generates.`,
      teamBody: `GitHub, GitLab or any other git host, with a key ${PRODUCT_NAME} generates.`,
      short: "SSH remote",
    },
    SettingsSection: () => (
      <>
        <GitHostsSettings />
        <SshHostAliasesSettings />
        <SshHostKeysSettings />
      </>
    ),
    NewProjectSource: SshNewProjectSource,
    AddRemote: SshAddRemote,
    RemoteSetup: SshRemoteSetup,
    OnboardingSource: SshOnboardingSource,
  },
  github: {
    source: {
      title: "GitHub repository",
      body: "An existing or new repository on github.com, through your GitHub connection.",
      short: "GitHub repository",
    },
    Connect: GitHubConnect,
    SettingsSection: GitHubSettingsSection,
  },
  https: {
    source: {
      title: "HTTPS remote (any git host)",
      body: "GitLab, Gitea, Forgejo, Bitbucket or any other git host over HTTPS, with an access token you enter.",
      teamBody: "GitHub, GitLab or any other git host over HTTPS, with an access token you enter.",
      short: "HTTPS remote",
    },
    SettingsSection: () => <HttpsHostsSettings />,
    NewProjectSource: HttpsNewProjectSource,
    AddRemote: HttpsAddRemote,
    RemoteSetup: HttpsRemoteSetup,
    OnboardingSource: HttpsOnboardingSource,
  },
};

/** The pieces of provider `id`. */
export function gitProviderPieces(id: GitProviderId): GitProviderPieces {
  return PIECES[id];
}

/** Whether the provider shows the piece (its descriptor says so). */
export const showsPiece = (provider: GitProviderDescriptor, piece: GitProviderDescriptor["pieces"][number]) => provider.pieces.includes(piece);

/** The icons of the descriptors' marks. */
const MARKS: Readonly<Record<GitProviderDescriptor["mark"], ComponentType<{ className?: string; "aria-hidden"?: boolean }>>> = { github: Github, key: KeyRound, globe: Globe };

/** A provider's mark, from its descriptor. */
export function ProviderMark({ provider, className }: { provider: Pick<GitProviderDescriptor, "mark">; className?: string }) {
  const Mark = MARKS[provider.mark];
  return <Mark aria-hidden className={className} />;
}

/** The order the surfaces list providers in: those with a list of repositories first (the shortest way to a
 * project), then the others, each in the edition's order. */
export function surfaceOrder<T extends Pick<GitProviderDescriptor, "repositories">>(providers: readonly T[]): T[] {
  return [...providers.filter((provider) => provider.repositories), ...providers.filter((provider) => !provider.repositories)];
}
