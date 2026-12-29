/**
 * The files of a conversation: the files a finished message links, an
 * attachment carries, a browser transfer saved and a browser upload sent from
 * the conversation's artifacts folder, each recorded with its size and SHA-256
 * when it happens, in every conversation. Of a file that is one of the
 * conversation's own (`scope`), the server keeps a copy of those bytes as long
 * as the conversation (`FILE_COPY_DECISIONS`): its owner opens it while the
 * worker that holds the file is off or gone, and a teammate who reads the
 * conversation opens exactly the recorded bytes, from the copy or streamed
 * from the owner's worker through the server, when its owner shares it.
 *
 * Pure data and helpers for the web app, the server and otti: no imports.
 */

/**
 * The choices for sharing a conversation's files, and for files shared on
 * their own, each in this one place.
 */
export const SHARED_FILE_DECISIONS = Object.freeze({
  /** Session memory notes (`$OTTI_ROOT/memory/<session>/…`) are in scope. */
  memoryNotesInScope: true,
  /** Team API keys read a shared session's files, as they read its transcript. */
  teamApiKeysReadFiles: true,
  /** Browsers keep a file response under its hash, as they keep the stored images. */
  browserCacheControl: "private, max-age=31536000, immutable",
  /** A file outside the conversation's own files is shared by hand as a copy in its artifacts folder, of up to 1 GB. */
  shareByHandMaxBytes: 1_000_000_000,
  /** The files of account workspace conversations, which can't be shared with a team themselves, may be shared on their own: their owner shares only the file they chose. */
  workspaceFilesShareable: true,
});

/**
 * The choices for the copies the server keeps of conversations' files, each in
 * this one place.
 */
export const FILE_COPY_DECISIONS = Object.freeze({
  /** Every recorded file of up to 25 MB that is one of its conversation's own files is copied when it is recorded, in every conversation, and the copy is kept as long as the conversation. */
  maxBytes: 25_000_000,
  /** A larger one, of up to 1 GB, is copied once a teammate opened it, */
  onReadMaxBytes: 1_000_000_000,
  /** and that copy goes after 30 days without being opened. */
  largeUnreadMs: 30 * 24 * 60 * 60 * 1000,
  /** Above 5 GB per account the larger ones go first, then the ones unopened longest. The copies never count as the account's storage. */
  accountBytes: 5_000_000_000,
});

/** How a file came into the conversation: a message's link or image, a message's attachment, a browser download's or a page export's saved file, or a file of the conversation's artifacts folder a browser upload sent to a website. `share` is no record of the conversation: it is a version its owner shared with a team on its own (`file_shares`), as a team's reads and its Files tab name it. */
export const CONVERSATION_FILE_KINDS = ["link", "image", "attachment", "download", "export", "upload", "share"] as const;
export type ConversationFileKind = (typeof CONVERSATION_FILE_KINDS)[number];
/** The kinds of a conversation's own records (`runtime_conversation_files.kind`). */
export type RecordedFileKind = Exclude<ConversationFileKind, "share">;

/**
 * The conversation's own files, which teammates may open: the artifacts
 * folder of a session the team reads (the conversation or one of its
 * subagents), the files of the conversation's checkout that the workspace
 * synchronizes, plans (`$OTTI_ROOT/plans/`) and session memory notes. A file
 * anywhere else (`/tmp`, home, other projects) has no scope: "Not shared".
 */
export const CONVERSATION_FILE_SCOPES = ["artifacts", "checkout", "plans", "memory"] as const;
export type ConversationFileScope = (typeof CONVERSATION_FILE_SCOPES)[number];

/** What recording found at the path: a file, with its size and SHA-256; nothing; a folder; a file it couldn't read (a worker that didn't answer, a file too large to hash); or a file outside the scope, which is never hashed. */
export const CONVERSATION_FILE_STATES = ["recorded", "missing", "folder", "unreadable", "outside"] as const;
export type ConversationFileState = (typeof CONVERSATION_FILE_STATES)[number];

/** The owner's choice for one file: the rule (shared when it is in scope), withdrawn (Stop sharing), or shared by hand (Share file). */
export const CONVERSATION_FILE_SHARING = ["rule", "withdrawn", "shared"] as const;
export type ConversationFileSharing = (typeof CONVERSATION_FILE_SHARING)[number];

/** A recorded file as the owner and the conversation's readers list it. */
export type ConversationFile = {
  id: string;
  /** The message or result it belongs to: a link's model response, an attachment's message, a transfer's call (its model response). */
  nodeId: string | null;
  kind: ConversationFileKind;
  /** The path as the chat names it: rooted (`$OTTI_ROOT/…`, `/…`, `~/…`), as the message's link resolves. */
  path: string;
  name: string;
  size: number | null;
  sha256: string | null;
  recordedAt: string;
  state: ConversationFileState;
  scope: ConversationFileScope | null;
  sharing: ConversationFileSharing;
  /** Whether the conversation's teammates may open it: recorded, one of the conversation's own files (a file shared by hand is its copy in the artifacts folder), and not withdrawn. */
  shared: boolean;
  /** Whether the server has a copy of its bytes now. */
  cached: boolean;
};

export type ConversationFilesPage = { files: ConversationFile[]; nextCursor: string | null };

/**
 * Why a reader can't open a recorded file: the content routes' `code`.
 * - `not_recorded`: no record names the link (a message from before files were recorded, or a link that is no file);
 * - `not_shared`: outside the conversation's own files;
 * - `withdrawn`: the owner stopped sharing it;
 * - `folder`: the link names a folder;
 * - `unreadable`: nothing could be recorded when it was linked;
 * - `deleted`: the file is gone (or wasn't there when it was linked);
 * - `changed`: its bytes are no longer the ones linked, and nothing kept those;
 * - `owner_offline`: only the owner's worker has it, and that worker is offline;
 * - `not_synchronized`: a checkout file, plan or memory note the synchronized workspace doesn't hold (ignored, or deleted);
 * - `holds_key`: a key of the owner's stands in it, such as an API key, which works for whoever reads it.
 */
export const CONVERSATION_FILE_UNAVAILABLE = ["not_recorded", "not_shared", "withdrawn", "folder", "unreadable", "deleted", "changed", "owner_offline", "not_synchronized", "holds_key"] as const;
export type ConversationFileUnavailable = (typeof CONVERSATION_FILE_UNAVAILABLE)[number];

/** What a reader sees for a file nothing can serve. `owner` is the conversation owner's name, never a worker's; null for the owner. */
export function conversationFileUnavailableText(code: ConversationFileUnavailable, owner: string | null): string {
  switch (code) {
    case "not_recorded":
      return "Not shared: this link wasn't recorded as one of the chat's files.";
    case "not_shared":
      return "Not shared: this file is outside the chat's own files.";
    case "withdrawn":
      return owner === null ? "Not shared: you stopped sharing this file." : `Not shared: ${owner} stopped sharing this file.`;
    case "folder":
      return "Not shared: this link names a folder, not a file.";
    case "unreadable":
      return "Not shared: the file couldn't be read when it was linked.";
    case "deleted":
      return "Deleted: the file no longer exists.";
    case "changed":
      return "Changed since it was linked.";
    case "owner_offline":
      return owner === null ? "Available when your worker is online." : `Available when ${owner}'s worker is online.`;
    case "not_synchronized":
      return "Not shared: the workspace doesn't synchronize this file, or it was deleted.";
    case "holds_key":
      return "Not shared: this file holds an access key.";
  }
}

/**
 * Why the owner's chat can't read a file where it is, so that the file opens
 * as the chat recorded it (`x-r5d-file-recorded-because`):
 * - `disconnected`: the worker that holds it is disconnected;
 * - `unanswered`: that worker is connected, but didn't answer the read;
 * - `replaced`: another worker has that worker's name now (it was installed again, for example);
 * - `removed`: that worker is no longer one of the owner's;
 * - `archived`: the chat's branch is archived, so nothing on a worker is read in its name;
 * - `deleted`: the worker is connected, and the file is no longer there;
 * - `fork`: the file is in the chat this one was forked from;
 * - `chat_deleted`: the chat whose folder held the file was deleted.
 */
export const RECORDED_VERSION_REASONS = ["disconnected", "unanswered", "replaced", "removed", "archived", "deleted", "fork", "chat_deleted"] as const;
export type RecordedVersionReason = (typeof RECORDED_VERSION_REASONS)[number];

/** That reason as a clause its reader understands, naming the owner's worker where one is known: only the owner reads it. */
export function recordedVersionReasonText(reason: RecordedVersionReason, worker: string | null): string {
  const holder = worker || "the worker that held it";
  switch (reason) {
    case "disconnected":
      return `${holder} is disconnected`;
    case "unanswered":
      return `${holder} doesn't answer`;
    case "replaced":
      return `${holder} was set up again`;
    case "removed":
      return `${holder} was removed`;
    case "archived":
      return "the chat's branch is archived";
    case "deleted":
      return "the file was deleted";
    case "fork":
      return "the file is in the chat this one was forked from";
    case "chat_deleted":
      return "the chat that held it was deleted";
  }
}

/** What the owner sees for a file that can't be read where it is and that nothing kept: one sentence, with why. */
export function noFileCopyText(reason: RecordedVersionReason, worker: string | null): string {
  if (reason === "deleted") return "This file was deleted, and there is no copy of it.";
  const why = recordedVersionReasonText(reason, worker);
  return `${worker ? why : why.charAt(0).toUpperCase() + why.slice(1)}, and there is no copy of this file.`;
}

/**
 * Where the bytes of a served file came from (`x-r5d-file-source` of the
 * content routes). The last two only once the conversation whose folder held
 * the file is deleted, from what this conversation's own model received of it:
 * - `stored`: the file itself (a PDF or text attachment, a picture the model got as it is);
 * - `picture`: a picture fitted and encoded for the model, which is not the file: only a preview gets it.
 */
export const CONVERSATION_FILE_SOURCES = ["cache", "synchronized", "worker", "stored", "picture"] as const;
export type ConversationFileSource = (typeof CONVERSATION_FILE_SOURCES)[number];

/**
 * A recorded file, by its record, or by the link that names it: its path and
 * a node of the message that shows it (its response, the model request its
 * results name, an attachment's message), with a transfer's SHA-256 when its
 * result shows one. Without a node, the newest record of the path.
 */
export type ConversationFileTarget = { path: string; nodeId?: string | null; sha256?: string | null } | { id: string };

function contentQuery(target: ConversationFileTarget, options: { preview?: boolean; version?: string | null }) {
  const query = new URLSearchParams("id" in target ? { id: target.id } : { path: target.path });
  if (!("id" in target) && target.nodeId) query.set("node", target.nodeId);
  if (!("id" in target) && target.sha256) query.set("sha256", target.sha256);
  if (options.preview) query.set("preview", "1");
  if (options.version) query.set("version", options.version);
  return query;
}

/**
 * The address of a recorded file of a session shared with a team (the team's
 * content route): its whole file to download; with `preview`, what a preview
 * reads and a player streams; with `version`, pinned to an earlier answer's.
 */
export function teamConversationFileUrl(team: string, sessionId: string, target: ConversationFileTarget, options: { preview?: boolean; version?: string | null } = {}): string {
  return `/api/teams/${encodeURIComponent(team)}/sessions/${encodeURIComponent(sessionId)}/file?${contentQuery(target, options)}`;
}

/** The same for a conversation published to the web: its public content route, anyone's. */
export function publicConversationFileUrl(sessionId: string, target: ConversationFileTarget, options: { preview?: boolean; version?: string | null } = {}): string {
  return `/api/public/sessions/${encodeURIComponent(sessionId)}/file?${contentQuery(target, options)}`;
}

/** The same for one of the caller's own conversations: its recorded files as they were linked (a fork's, an agent's fetch). */
export function ownConversationFileUrl(sessionId: string, target: ConversationFileTarget, options: { preview?: boolean; version?: string | null } = {}): string {
  return `/api/sessions/${encodeURIComponent(sessionId)}/file?${contentQuery(target, options)}`;
}

/** The kind of a file as a person reads it, on the Files view's rows. */
export const CONVERSATION_FILE_KIND_LABELS: Readonly<Record<ConversationFileKind, string>> = Object.freeze({
  link: "Linked",
  image: "Image",
  attachment: "Attached",
  download: "Downloaded",
  export: "Exported",
  upload: "Uploaded",
  share: "Shared on its own",
});

// ---------------------------------------------------------------------------
// Files shared on their own

/**
 * A file of the owner's conversation as the file viewer's Share names it: a
 * message's link (its path and the node whose worker reads it), a file of the
 * artifacts folder (its name, and the worker holding it when an attachment
 * names one), one of the conversation's records (the Files view), or a file of
 * the conversation's checkout as the Code panel beside the chat shows it (its
 * path in the checkout, `src/app.ts`).
 */
export type SharedFileRef =
  | { kind: "link"; path: string; nodeId: string }
  | { kind: "artifact"; filename: string; workerId?: string | null }
  | { kind: "recorded"; fileId: string }
  | { kind: "checkout"; path: string };

/** A file's path as the conversation's file shares and team links name it: `$OTTI_SESSION_ID` is the conversation's ID. */
export function canonicalConversationPath(path: string, sessionId: string): string {
  return path.replaceAll("$OTTI_SESSION_ID", sessionId);
}

/** One version of a file: its size and SHA-256, and when it was recorded (a message linked it) or shared. */
export type FileVersion = { size: number; sha256: string; at: string };

/** How a team reads a version: through the conversation it reads (a message recorded it) or the file shared on its own. */
export type FileVersionVia = "conversation" | "share";
