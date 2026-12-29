import { z } from "zod";
import { isLifetimeDateTime, lifetimeRuleOf, ttlProblem } from "@ricsam/r5d-api/env-lifetime";

/** An account entry's name: an environment variable name of at most 128 characters that the platform doesn't reserve
 * (`OTTI_…`, with the underscore: `OTTIBOT_…` is an ordinary name). */
export const environmentNameSchema = z
  .string()
  .regex(/^[A-Za-z_][A-Za-z0-9_]*$/, "An environment variable name: letters, digits and underscores, not starting with a digit")
  .max(128)
  .refine((name) => !/^OTTI_/i.test(name), "Names starting with OTTI_ are reserved for the platform");
const environmentName = environmentNameSchema;
export const ENVIRONMENT_DESCRIPTION_MAX_LENGTH = 2000;
/** What agents read of an entry, trimmed. */
export const environmentDescriptionSchema = z.string().trim().min(1).max(ENVIRONMENT_DESCRIPTION_MAX_LENGTH);
/** An entry's value, or a secret file's contents, without NUL. The save itself refuses one over the limit of
 * `@ricsam/r5d-api/environment-limits`, and names the entry. */
export const environmentValueSchema = z.string().refine((value) => !value.includes("\0"), "Values cannot contain NUL characters");

const lifetimeDateTime = z.string().refine(isLifetimeDateTime, "an ISO 8601 date-time with its offset, such as 2026-12-01T18:00:00Z");
/**
 * An entry's lifetime in a write: naming none of the
 * three keeps it, naming any sets it to the one named (at most one non-null),
 * null for all three removes it. When a deletion date or a ttl is checked
 * against the time is the server's business (`lifetimeTimeProblem`).
 */
export const envLifetimeUpdateFields = {
  expiresAt: lifetimeDateTime.nullable().optional(),
  deleteAfter: lifetimeDateTime.nullable().optional(),
  ttl: z
    .string()
    .refine((value) => ttlProblem(value) === null, "a duration from 1m to 366d, such as 10m")
    .nullable()
    .optional(),
};
export const oneLifetime = (value: { expiresAt?: string | null; deleteAfter?: string | null; ttl?: string | null }) => {
  const rule = lifetimeRuleOf(value);
  return !(rule && "problem" in rule);
};
export const ONE_LIFETIME = { message: "Give one of expiresAt, deleteAfter and ttl" };
/** An entry's lifetime as reads give it: null when unset; with a ttl, `deleteAfter` is when the current value goes. */
export const envLifetimeStateFields = {
  expiresAt: z.string().nullable(),
  deleteAfter: z.string().nullable(),
  ttl: z.string().nullable(),
  /** expiresAt has passed. */
  expired: z.boolean(),
};

/** Who entered an entry's current value, and when: a description or a lifetime saved since doesn't change it. Null for the
 * account's own person, for an entry without a value and where nobody is known; in a team's account, the member. */
export const environmentEnteredFields = {
  enteredBy: z.object({ id: z.string(), name: z.string(), handle: z.string() }).nullable(),
  enteredAt: z.string().nullable(),
};

export const accountEnvironmentUpdateSchema = z
  .object({
    id: z.string().optional(),
    name: environmentName,
    description: environmentDescriptionSchema,
    kind: z.enum(["env", "file"]),
    /** Whether the value is secret (hidden in Settings/CLI and masked in shell output & search). Defaults to true for new entries; omitted preserves existing setting on update. */
    secret: z.boolean().optional(),
    /** Omitted preserves the encrypted value; null revokes it. */
    value: environmentValueSchema.nullable().optional(),
    ...envLifetimeUpdateFields,
  })
  .refine(oneLifetime, ONE_LIFETIME);

export const accountEnvironmentMetadataSchema = z.object({
  id: z.string(),
  name: environmentName,
  description: z.string(),
  kind: z.enum(["env", "file"]),
  /** True for secrets (hidden & masked); false for plain environment variables (visible). */
  secret: z.boolean(),
  configured: z.boolean(),
  /** Included only for non-secret (`secret: false`), non-administrator entries. Never present for secrets. */
  value: z.string().nullable().optional(),
  updatedAt: z.string(),
  ...envLifetimeStateFields,
  ...environmentEnteredFields,
  /** An administrator set it: its person sees it read-only,
   * without its value, and only an administrator replaces or deletes it. */
  setByAdministrator: z.boolean(),
});

export const accountWorkspaceSettingsSchema = z.object({
  entries: z.array(accountEnvironmentMetadataSchema),
});

export type AccountEnvironmentUpdate = z.infer<typeof accountEnvironmentUpdateSchema>;
export type AccountEnvironmentMetadata = z.infer<typeof accountEnvironmentMetadataSchema>;
export type AccountWorkspaceSettings = z.infer<typeof accountWorkspaceSettingsSchema>;

/** The code of every refusal to change an entry an administrator set (`setByAdministrator`), 409. */
export const ADMIN_MANAGED_ENTRY = "admin_managed_entry";

/**
 * Why its person can't do `action` to an entry an administrator set: Settings, otti and a
 * chat's reply alike. Only an administrator replaces or deletes such an entry; Settings shows it read-only, without its
 * value.
 */
export function adminManagedEntryRefusal(name: string, action: "save" | "revoke" | "delete" | "reveal" | "reply"): string {
  const set = `${name} was set by an administrator`;
  switch (action) {
    case "save":
      return `${set}, so you can't change it here: ask an administrator to change or remove it, or use another name.`;
    case "revoke":
      return `${set}, so you can't revoke its value: ask an administrator to change or remove it.`;
    case "delete":
      return `${set}, so you can't delete it: ask an administrator to remove it.`;
    case "reveal":
      return `${set}, so its value stays hidden in Settings: ask an administrator if you need it.`;
    case "reply":
      return `${set}, so a reply can't replace it: ask an administrator to change it, or use another name.`;
  }
}
