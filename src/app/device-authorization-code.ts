export const DEVICE_AUTHORIZATION_CODE_STORAGE_KEY = "r5d.device-authorization.user-code";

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

export function stripDeviceAuthorizationCodeFromUrl(url: URL): string {
  url.searchParams.delete("code");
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
}

export function buildDeviceAuthorizationLoginCallback(userCode: string): string {
  const normalized = normalizeDeviceAuthorizationCode(userCode);
  return normalized ? `/auth?code=${encodeURIComponent(normalized)}` : "/auth";
}
