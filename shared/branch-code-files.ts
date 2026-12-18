import { z } from "zod";

/**
 * The code editor's saves: one text file of a live branch's checkout, saved
 * in the request into the account's workspace snapshot as one checked write,
 * the way the AGENTS.md and skill editor saves (writeBranchCodeFile).
 */

/** The most one save writes, in UTF-8 bytes: one checked `workspace.writeFiles`
 * of storage (STORAGE_LIMITS.workspace.writeFilesBytes). A larger file is
 * read-only in the editor (the code preview's `editable`). */
export const BRANCH_CODE_FILE_WRITE_BYTES = 512 * 1024;

const sha256Schema = z.string().regex(/^[a-f0-9]{64}$/);
/** A version of a file: the SHA-256 (hex) of its bytes as stored, or `absent`
 * when no file is there. */
export const branchCodeFileVersionSchema = z.union([z.literal("absent"), sha256Schema]);

/** Whether `path` names a file of a checkout as the code viewer does: below
 * the checkout, with a leading slash ("/src/app.ts"), in canonical form (no
 * empty, `.`, `..` or `.git` segment, no backslash or control character, at
 * most 4,096 characters after the slash): Git's tree path rule, as storage's
 * `safeTreePath` applies it. */
export function isBranchCodeFilePath(path: string): boolean {
  if (!path.startsWith("/") || path.length < 2 || path.length > 4097 || path.includes("\\")) return false;
  for (let index = 0; index < path.length; index++) {
    const unit = path.charCodeAt(index);
    if (unit < 32 || unit === 127) return false;
  }
  return path.slice(1).split("/").every((part) => part !== "" && part !== "." && part !== ".." && part.toLowerCase() !== ".git");
}
export const branchCodeFilePathSchema = z.string().refine(isBranchCodeFilePath, "Expected a file path below the checkout with a leading slash, such as /src/app.ts");

/** The UTF-8 length of a well-formed string, without encoding it. */
function utf8Bytes(value: string): number {
  let bytes = 0;
  for (let index = 0; index < value.length; index++) {
    const unit = value.charCodeAt(index);
    if (unit < 0x80) bytes += 1;
    else if (unit < 0x800) bytes += 2;
    else if (unit >= 0xd800 && unit <= 0xdbff) {
      bytes += 4;
      index++;
    } else bytes += 3;
  }
  return bytes;
}
/** Whether a string is well-formed UTF-16 (no lone surrogate), so that it
 * has one UTF-8 encoding. */
function wellFormed(value: string): boolean {
  for (let index = 0; index < value.length; index++) {
    const unit = value.charCodeAt(index);
    if (unit >= 0xd800 && unit <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return false;
      index++;
    } else if (unit >= 0xdc00 && unit <= 0xdfff) return false;
  }
  return true;
}
/** Control characters the code viewer does not show as text (all below
 * U+0020 but tab, line feed, form feed and carriage return): a save never
 * writes one, so every saved file opens in the editor again. */
// eslint-disable-next-line no-control-regex
const BINARY_CONTROL = /[\u0000-\u0008\u000B\u000E-\u001F]/;
const TOO_LARGE = "The file is larger than 512 KiB, the most one save writes";
const tooLong = (value: string) => value.length > BRANCH_CODE_FILE_WRITE_BYTES;

/** A file's new content: text, as its UTF-8 bytes, at most
 * BRANCH_CODE_FILE_WRITE_BYTES. Written exactly as given: no line endings or
 * byte order mark are changed. (A string has at most as many UTF-16 units as
 * UTF-8 bytes, so a longer one fails the length check, and the other checks
 * skip it.) */
export const branchCodeFileContentSchema = z
  .string()
  .max(BRANCH_CODE_FILE_WRITE_BYTES, TOO_LARGE)
  .refine((value) => tooLong(value) || wellFormed(value), "The content is not valid Unicode text")
  .refine((value) => tooLong(value) || utf8Bytes(value) <= BRANCH_CODE_FILE_WRITE_BYTES, TOO_LARGE)
  .refine((value) => tooLong(value) || !BINARY_CONTROL.test(value), "The content holds a control character that is not text (only tab, line feed, form feed and carriage return are)");

/** `PUT /api/projects/:projectId/branches/:branchName/code/file`: the save of
 * one file. `requestId` is the save's identity: a repeat of it (after a lost
 * answer or a 503) answers the same save's outcome and never writes twice.
 * `expectedSha256` is the version the editor loaded (the code preview's
 * `sha256`, or the last save's), `absent` for a new file. */
export const writeBranchCodeFileSchema = z
  .object({
    requestId: z.string().uuid(),
    path: branchCodeFilePathSchema,
    expectedSha256: branchCodeFileVersionSchema,
    content: branchCodeFileContentSchema,
  })
  .strict();
export type WriteBranchCodeFile = z.infer<typeof writeBranchCodeFileSchema>;

/** A save's outcome, final: `head` is the workspace snapshot the save made
 * (`snapshot:<sequence>`, opaque), `sha256` the saved content's version, which
 * the next save of the file expects. */
export const branchCodeFileSaveSchema = z.object({
  id: z.string(),
  status: z.literal("completed"),
  head: z.string().nullable(),
  sha256: sha256Schema,
});
export type BranchCodeFileSave = z.infer<typeof branchCodeFileSaveSchema>;

/** The refusal of a save whose file changed since the editor loaded it (409
 * `file_changed`): nothing was written. `currentSha256` is the file's version
 * now (`absent`: no regular file is there), read again for the answer, so the
 * editor can reload it or save its draft over that version; omitted when it
 * could not be read. */
export const branchCodeFileConflictSchema = z.object({
  error: z.string(),
  code: z.literal("file_changed"),
  path: branchCodeFilePathSchema,
  currentSha256: branchCodeFileVersionSchema.optional(),
});
export type BranchCodeFileConflict = z.infer<typeof branchCodeFileConflictSchema>;
