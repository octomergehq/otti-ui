/**
 * The installation's Terms and Privacy pages from inside the iPhone app, opened in the phone's browser: they are the
 * public site's pages, which the app doesn't show. Nothing where the installation has no such pages.
 */
import { phone } from "./bridge";

/** Set when the app is built: whether the installation serves its legal pages. */
declare const __R5D_LEGAL_PAGES__: boolean | undefined;

const PAGES = { terms: ["Terms", "/terms"], privacy: ["Privacy Policy", "/privacy"] } as const;

export function LegalLinks({ pages = ["terms", "privacy"] }: { pages?: ReadonlyArray<keyof typeof PAGES> }) {
  if (typeof __R5D_LEGAL_PAGES__ !== "boolean" || !__R5D_LEGAL_PAGES__) return null;
  return (
    <div className="flex justify-center gap-4 text-sm text-muted-foreground">
      {pages.map((page) => {
        const [label, path] = PAGES[page];
        return (
          <button
            key={page}
            type="button"
            className="underline-offset-4 hover:underline"
            onClick={() => void phone?.openExternal(new URL(path, window.location.origin).href)}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}
