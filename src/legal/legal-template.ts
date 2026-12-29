import { marked } from "marked";
import { billingVariant } from "../site/billing-variant";

/**
 * Octomerge's legal pages (/terms, /privacy, /cookies): each page's
 * Markdown in this folder, which the server puts into the public site's page
 * (its top bar, footer and look, src/site/chrome.ts). Only the edition that
 * serves octomerge.dev has them (`publicSite`), so their text names that
 * service itself: Octomerge at octomerge.dev and its sign-in service
 * auth.octomerge.dev, which it says were called r5d.dev until 19 November
 * 2026, and its operator without naming them.
 */
const PAGES = {
  terms: {
    title: "Terms of Service",
    label: "Terms",
    file: "terms.md",
    description: "The terms for using Octomerge, the agent workspace, and its sign-in service auth.octomerge.dev.",
  },
  privacy: {
    title: "Privacy Policy",
    label: "Privacy",
    file: "privacy.md",
    description:
      "How Octomerge and its sign-in service auth.octomerge.dev collect, use, store and share personal data, including what signing in with GitHub, Google or Apple gives them.",
  },
  cookies: {
    title: "Cookie Policy",
    label: "Cookies",
    file: "cookies.md",
    description: "The cookies and browser storage Octomerge and its sign-in service auth.octomerge.dev use.",
  },
} as const;

export type LegalPage = keyof typeof PAGES;
export const isLegalPage = (name: string): name is LegalPage => Object.hasOwn(PAGES, name);

/** A legal page: what its head says, and its text as HTML, which starts with its title. */
export async function legalPage(page: LegalPage, billing: boolean): Promise<{ title: string; description: string; html: string }> {
  const { title, description, file } = PAGES[page];
  const markdown = billingVariant(await Bun.file(new URL(file, import.meta.url)).text(), billing);
  return { title, description, html: await marked(markdown) };
}
