import { createContext } from "react";
import { OWNER_FILE_SOURCE, type ChatFileSource } from "@/lib/worker-file-cache";
import type { WorkerFileLink, WorkerFileOrigin } from "../../../shared/worker-file-reference";

/** Scoped to a chat so other Markdown keeps its ordinary link behavior. */
export const WorkerFileLinkContext = createContext<((link: WorkerFileLink, origin: WorkerFileOrigin | null) => void) | null>(null);
/**
 * The address of a file link's own page, where Cmd/Ctrl-click, the
 * middle button or the browser's menu open the file in a tab of its own. Null
 * for a link that names no readable file.
 */
export const WorkerFileHrefContext = createContext<((link: WorkerFileLink, origin: WorkerFileOrigin | null) => string | null) | null>(null);
/** The owning conversation, used for authenticated inline worker-image reads. */
export const WorkerFileSessionContext = createContext<string | null>(null);
/** A message's recorded source and working directory; absent provenance must never use today's worker or directory. */
export const WorkerFileOriginContext = createContext<WorkerFileOrigin | null>(null);
/** The previewed worker file whose document-relative links resolve against its directory. */
export const WorkerFileBaseContext = createContext<string | null>(null);
/**
 * Where the chat's files are read: its owner's live reads, or, on a
 * shared session's page, the files its messages recorded, through the team.
 * The chat's file viewer sets it for everything that opens or shows a file
 * (links, inline images, attachment chips, transfers' files, the viewer).
 */
export const ChatFileSourceContext = createContext<ChatFileSource>(OWNER_FILE_SOURCE);
