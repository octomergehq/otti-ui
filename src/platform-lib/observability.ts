import * as Sentry from "@sentry/browser";
import { discoverTelemetry, sanitizeTelemetryEvent } from "@ricsam/r5d-api/telemetry-common";

/** The bundle's public build label, its Sentry release. */
declare const __R5D_BUILD_LABEL__: string;
let ready = false;
const earlyErrors: unknown[] = [];
/**
 * Monaco's cancellation, as its own `isCancellationError` knows it: an Error named and saying "Canceled". An editor or
 * diff that closes while its work is pending rejects that work's promises, which nothing awaits. That is no failure, so
 * it is not reported.
 */
function isMonacoCancellation(error: unknown): boolean {
  return error instanceof Error && error.name === "Canceled" && error.message === "Canceled";
}
export function captureFrontendError(error: unknown) {
  if (isMonacoCancellation(error)) return;
  if (!ready) { if (earlyErrors.length < 10) earlyErrors.push(error); return; }
  try { Sentry.captureException(error); } catch { /* Reporting cannot trigger another browser error. */ }
}
window.addEventListener("error", event => captureFrontendError(event.error ?? new Error("frontend_error")));
window.addEventListener("unhandledrejection", event => captureFrontendError(event.reason));
void discoverTelemetry(window.location.origin).then(config => {
  if (!config?.dsn) { earlyErrors.length = 0; return; }
  Sentry.init({
    dsn: config.dsn, environment: config.environment, release: typeof __R5D_BUILD_LABEL__ === "string" ? __R5D_BUILD_LABEL__ : config.release,
    defaultIntegrations: false, sendDefaultPii: false, maxBreadcrumbs: 0,
    beforeSend: sanitizeTelemetryEvent,
    initialScope: { tags: { component: "frontend" } },
  });
  ready = true;
  for (const error of earlyErrors.splice(0)) captureFrontendError(error);
}).catch(() => { earlyErrors.length = 0; });
