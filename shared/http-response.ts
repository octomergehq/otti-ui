const transientGatewayStatuses = new Set([502, 503, 504]);

export function httpFailureMessage(response: Pick<Response, "status" | "statusText">, fallback = "Request failed"): string {
  if (transientGatewayStatuses.has(response.status)) {
    return `Service temporarily unavailable (${response.status}). Please retry.`;
  }
  const status = response.status ? ` (${response.status})` : "";
  return `${fallback}${status}`;
}

/**
 * Read an application JSON response without leaking a JSON parser exception to
 * the UI when a proxy or draining deployment returns a plain-text error page.
 */
export async function readJsonResponse<T>(response: Response, fallback = "Request failed"): Promise<T> {
  const text = await response.text();
  if (text.trim()) {
    try {
      return JSON.parse(text) as T;
    } catch {
      // The status-aware error below is actionable; JSON.parse's position is not.
    }
  }
  if (!response.ok) throw new Error(httpFailureMessage(response, fallback));
  throw new Error("The server returned an invalid response. Please retry.");
}

/** A failure this application did not produce: an ingress, a proxy or a
 * generation that is going away answered instead. Whatever status it chose, the
 * only actionable fact is that the service did not handle the request. */
export function unavailableServiceMessage(response: Pick<Response, "status">): string {
  return `Service temporarily unavailable (${response.status}). Please retry.`;
}

/** Richie RPC parses JSON after onResponse, then validates it against the
 * contract. Fence every failure the application did not write, so neither the
 * library's raw JSON.parse exception nor a schema complaint about the proxy's
 * error page reaches the UI.
 *
 * A non-ok body that is not JSON at all is the important case and used to be
 * skipped here: an edge answering `404 page not found` as `text/plain` reached
 * the contract validator, which reported "expected object, received string"
 * where the user needed to read that the service was unreachable. Such a body
 * can never satisfy an error schema, so it is turned into a service error
 * without inspecting it further. */
export async function rejectMalformedJsonErrorResponse(response: Response): Promise<void> {
  if (response.ok || response.status === 204) return;
  if (!response.headers.get("content-type")?.toLowerCase().includes("json")) throw new Error(unavailableServiceMessage(response));
  const text = await response.clone().text();
  if (!text.trim()) throw new Error(httpFailureMessage(response));
  try {
    JSON.parse(text);
  } catch {
    throw new Error(httpFailureMessage(response));
  }
}
