import { formatTtl, isLifetimeDateTime, lifetimeRuleOf, ttlProblem } from "@ricsam/r5d-api/env-lifetime";

/** A variable an agent asks for, with the lifetime and secret flag it suggests: at most one of the three lifetime fields. */
export type RequestedEnvVariable = {
  name: string;
  description: string;
  secret?: boolean;
  expiresAt?: string;
  deleteAfter?: string;
  ttl?: string;
};

export type EnvRequestInput = {
  envs?: unknown;
};

/** The lifetime a requested variable suggests, normalized (UTC times, a ttl in its largest whole unit); throws for an invalid one. */
function suggestedLifetime(name: string, record: Record<string, unknown>): Pick<RequestedEnvVariable, "expiresAt" | "deleteAfter" | "ttl"> {
  const fields = {
    expiresAt: typeof record.expiresAt === "string" ? record.expiresAt : undefined,
    deleteAfter: typeof record.deleteAfter === "string" ? record.deleteAfter : undefined,
    ttl: typeof record.ttl === "string" ? record.ttl : undefined,
  };
  const rule = lifetimeRuleOf(fields);
  if (!rule) return {};
  if ("problem" in rule) throw new Error(`Environment variable "${name}": ${rule.problem}`);
  return rule.kind === "ttl" ? { ttl: formatTtl(rule.seconds) } : rule.kind === "delete" ? { deleteAfter: rule.at } : { expiresAt: rule.at };
}

export function parseRequestedEnvVariables(input: EnvRequestInput): RequestedEnvVariable[] {
  if (!Array.isArray(input.envs)) return [];
  const seen = new Set<string>();
  return input.envs.map((raw, index) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      throw new Error(`Invalid environment request at index ${index}`);
    }
    const record = raw as Record<string, unknown>;
    const name = typeof record.name === "string" ? record.name.trim() : "";
    const description = typeof record.description === "string" ? record.description.trim() : "";
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
      throw new Error(`Invalid environment variable name "${name}"`);
    }
    if (!description) {
      throw new Error(`Environment variable "${name}" is missing a description`);
    }
    if (seen.has(name)) {
      throw new Error(`Duplicate environment variable request "${name}"`);
    }
    seen.add(name);
    const secret = typeof record.secret === "boolean" ? record.secret : undefined;
    return { name, description, ...(secret !== undefined ? { secret } : {}), ...suggestedLifetime(name, record) };
  });
}

/** The lifetime a reply gave one value, as the agent reads it and the chat shows it; null: none. */
export type ReplyLifetime = { ttl: string } | { deleteAfter: string } | { expiresAt: string } | null;

function replyLifetimeOf(value: unknown): ReplyLifetime | undefined {
  if (value === null) return null;
  if (!value || typeof value !== "object") return undefined;
  const record = value as Record<string, unknown>;
  if (typeof record.ttl === "string" && ttlProblem(record.ttl) === null) return { ttl: record.ttl };
  if (typeof record.deleteAfter === "string" && isLifetimeDateTime(record.deleteAfter)) return { deleteAfter: record.deleteAfter };
  if (typeof record.expiresAt === "string" && isLifetimeDateTime(record.expiresAt)) return { expiresAt: record.expiresAt };
  return undefined;
}

/**
 * The lifetimes a reply's recorded values carry, by name: those that name
 * one (a value naming none of the keys took no decision). Persisted reply
 * payloads are untrusted display data: what doesn't read as a lifetime is
 * left out, and nothing at all is undefined.
 */
export function replyLifetimes(values: unknown): Record<string, ReplyLifetime> | undefined {
  if (!Array.isArray(values)) return undefined;
  const lifetimes: Record<string, ReplyLifetime> = {};
  for (const value of values) {
    if (!value || typeof value !== "object" || typeof (value as { name?: unknown }).name !== "string") continue;
    const record = value as Record<string, unknown>;
    if (!["ttl", "deleteAfter", "expiresAt"].some((key) => key in record)) continue;
    const lifetime = replyLifetimeOf({ ttl: record.ttl, deleteAfter: record.deleteAfter, expiresAt: record.expiresAt });
    lifetimes[record.name as string] = lifetime === undefined ? null : lifetime;
  }
  return Object.keys(lifetimes).length ? lifetimes : undefined;
}

/** A recorded result's `lifetimes` (persisted display data): the entries that read as one. */
export function readReplyLifetimes(value: unknown): Record<string, ReplyLifetime> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const lifetimes: Record<string, ReplyLifetime> = {};
  for (const [name, lifetime] of Object.entries(value as Record<string, unknown>)) {
    const read = replyLifetimeOf(lifetime);
    if (read !== undefined) lifetimes[name] = read;
  }
  return lifetimes;
}
