export const DEVICE_AUTHORIZATION_CODE_STORAGE_KEY = "r5d.device-authorization.user-code";
/** The code of the page's second sign-in, after the first one's: `ABCDEFGH IJKLMNOP`. */
const AGENTS_CODE_STORAGE_KEY = "r5d.device-authorization.agents-code";

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** The code's letters: what the server takes and the approval page shows in slots. */
export const DEVICE_AUTHORIZATION_CODE_LENGTH = 8;

/**
 * The longest entry the approval page's field takes: the code as r5dctl prints
 * it, XXXX-XXXX. The browser cuts an insertion to the field's limit before the
 * page sees it, so a limit of 8 would drop the last letter of a hyphenated code
 * that is dropped, autofilled or inserted by a keyboard rather than pasted.
 */
export const DEVICE_AUTHORIZATION_CODE_ENTRY_LENGTH = DEVICE_AUTHORIZATION_CODE_LENGTH + 1;

export function normalizeDeviceAuthorizationCode(value: string): string {
  return value
    .toUpperCase()
    .replace(/[^A-Z]/g, "")
    .slice(0, DEVICE_AUTHORIZATION_CODE_LENGTH);
}

export function captureDeviceAuthorizationCode(input: { search: string; storage: StorageLike }): string {
  const queryCode = new URLSearchParams(input.search).get("code");
  if (queryCode !== null) {
    const normalized = normalizeDeviceAuthorizationCode(queryCode);
    if (normalized) input.storage.setItem(DEVICE_AUTHORIZATION_CODE_STORAGE_KEY, normalized);
    else input.storage.removeItem(DEVICE_AUTHORIZATION_CODE_STORAGE_KEY);
    return normalized;
  }

  return normalizeDeviceAuthorizationCode(input.storage.getItem(DEVICE_AUTHORIZATION_CODE_STORAGE_KEY) ?? "");
}

/**
 * The code of a second sign-in, which the desktop app asks for with its own: its coding agents' (`agents` in the page's
 * address). It counts only beside the code it came with, so another code typed later never brings it along.
 */
export type AgentsCode = { code: string; agents: string };
export function captureAgentsCode(input: { search: string; storage: StorageLike }): AgentsCode | null {
  const query = new URLSearchParams(input.search);
  if (query.get("code") !== null) {
    const code = normalizeDeviceAuthorizationCode(query.get("code") ?? "");
    const agents = normalizeDeviceAuthorizationCode(query.get("agents") ?? "");
    if (code.length === DEVICE_AUTHORIZATION_CODE_LENGTH && agents.length === DEVICE_AUTHORIZATION_CODE_LENGTH) input.storage.setItem(AGENTS_CODE_STORAGE_KEY, `${code} ${agents}`);
    else input.storage.removeItem(AGENTS_CODE_STORAGE_KEY);
  }
  const [code, agents] = (input.storage.getItem(AGENTS_CODE_STORAGE_KEY) ?? "").split(" ");
  return code && agents ? { code, agents } : null;
}

export function stripDeviceAuthorizationCodeFromUrl(url: URL): string {
  url.searchParams.delete("code");
  url.searchParams.delete("agents");
  return `${url.pathname}${url.search}${url.hash}`;
}

export function persistDeviceAuthorizationCode(storage: StorageLike, value: string): string {
  const normalized = normalizeDeviceAuthorizationCode(value);
  if (normalized) storage.setItem(DEVICE_AUTHORIZATION_CODE_STORAGE_KEY, normalized);
  else storage.removeItem(DEVICE_AUTHORIZATION_CODE_STORAGE_KEY);
  return normalized;
}

export function clearDeviceAuthorizationCode(storage: StorageLike): void {
  storage.removeItem(DEVICE_AUTHORIZATION_CODE_STORAGE_KEY);
  storage.removeItem(AGENTS_CODE_STORAGE_KEY);
}

/** The page's address with its code. `agents`: the second sign-in's. `fromApp`: the desktop app opened it, and gets the
 * person back afterwards. */
export function deviceAuthorizationPath(userCode: string, { agents = null, fromApp = false }: { agents?: AgentsCode | null; fromApp?: boolean } = {}): string {
  const query = new URLSearchParams();
  const code = normalizeDeviceAuthorizationCode(userCode);
  if (code) query.set("code", code);
  if (code && agents?.code === code) query.set("agents", agents.agents);
  if (fromApp) query.set("from", "app");
  return query.size ? `/auth?${query}` : "/auth";
}

/** Whether the desktop app opened the page. It changes words and the way back, never what is approved. */
export const openedFromApp = (search: string) => new URLSearchParams(search).get("from") === "app";
