import { PRODUCT_NAME, PRODUCT_WORDMARK } from "@/app/product-name";
import { cn } from "@/lib/utils";

/** The accent's colour: the landing page's cyan, #0891b2 on light and #06b6d4 on dark. */
const ACCENT = "text-[#0891b2] dark:text-[#06b6d4]";
const WORD = "font-semibold tracking-[-0.01em]";

/** A wordmark as the landing page draws it: the base in the text's colour and the
 * accent in cyan, semibold. */
export function Wordmark({ base, accent, className }: { base: string; accent: string; className?: string }) {
  return (
    <span className={cn(WORD, className)}>
      {base}
      {accent ? <span className={ACCENT}>{accent}</span> : null}
    </span>
  );
}

/** The product's wordmark, as the server's edition sets it: "octo" and "merge" for Octomerge; a wordmark without an
 * accent is the name alone. Screen readers read the name. */
export function ProductWordmark({ className }: { className?: string }) {
  return (
    <span className={cn(WORD, className)}>
      <span aria-hidden="true">
        {PRODUCT_WORDMARK.base}
        {PRODUCT_WORDMARK.accent ? <span className={ACCENT}>{PRODUCT_WORDMARK.accent}</span> : null}
      </span>
      <span className="sr-only">{PRODUCT_NAME}</span>
    </span>
  );
}
