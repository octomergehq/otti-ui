import { marked } from "marked";
import { linkPreviewTags } from "../landing/link-preview";

/**
 * Octomerge's legal pages (/terms, /privacy, /cookies): each page's
 * Markdown in this folder, rendered into one document branded with the
 * edition's product name: its wordmark in the header and the footer, its
 * name in the title and the copyright line. Only the edition that serves
 * octomerge.dev has them (`publicSite`), so their text names that service
 * itself: Octomerge at octomerge.dev and its sign-in service
 * auth.octomerge.dev, which it says were called r5d.dev until 19 November
 * 2026, and its operator without naming them. The server serves them under
 * the CSP `default-src 'none'; style-src 'unsafe-inline'`,
 * so the document has no scripts, images, fonts or stylesheets of its own:
 * inline styles and inline SVG only: Otti, the mark of the landing page's
 * footer, in its small cut, beside the wordmark.
 */
const CONTACT = "contact@octomerge.dev";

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

type LegalPage = keyof typeof PAGES;

/** The product's name and wordmark, as the server's edition names them. */
export type LegalBrand = { name: string; wordmark: { base: string; accent: string } };

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

const MARK = `<svg class="brand__mark" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><path d="M27.5 31A55.11 55.11 0 0 1 22 55M21.5 30A14.54 14.54 0 0 1 8 44.5M36.5 31A55.11 55.11 0 0 0 42 55M42.5 30A14.54 14.54 0 0 0 56 44.5" fill="none" stroke="#8b5cf6" stroke-width="5.6" stroke-linecap="round"/><path d="M16.8 55a5.2 5.2 0 1 0 10.4 0a5.2 5.2 0 1 0 -10.4 0ZM2.8 44.5a5.2 5.2 0 1 0 10.4 0a5.2 5.2 0 1 0 -10.4 0ZM36.8 55a5.2 5.2 0 1 0 10.4 0a5.2 5.2 0 1 0 -10.4 0ZM50.8 44.5a5.2 5.2 0 1 0 10.4 0a5.2 5.2 0 1 0 -10.4 0ZM16 20a16 16 0 1 0 32 0a16 16 0 1 0 -32 0ZM23.8 17.9a2.2 2.2 0 0 1 4.4 0v4.2a2.2 2.2 0 0 1 -4.4 0ZM35.8 17.9a2.2 2.2 0 0 1 4.4 0v4.2a2.2 2.2 0 0 1 -4.4 0Z" fill="#06b6d4" fill-rule="evenodd"/></svg>`;

/** The home link: Otti and the wordmark, its accent in cyan. */
const brand = (product: LegalBrand, variant: string) => {
  const { base, accent } = product.wordmark;
  const word = `${escapeHtml(base)}${accent ? `<span>${escapeHtml(accent)}</span>` : ""}`;
  return `<a class="brand${variant}" href="/" aria-label="${escapeHtml(product.name)} home">${MARK}<span class="brand__word">${word}</span></a>`;
};

const STYLES = `
    :root {
      color-scheme: light dark;
      --bg: #ffffff;
      --fg: oklch(0.1371 0.036 258.5258);
      --fg-2: #475569;
      --fg-3: #64748b;
      --line: #e2e8f0;
      --link: #0e7490;
      --brand-accent: #0891b2;
      --code-bg: #f1f5f9;
      --sans: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      --mono: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: oklch(0.1296 0.0274 261.6924);
        --fg: oklch(0.985 0.003 248);
        --fg-2: oklch(0.84 0.018 252);
        --fg-3: oklch(0.7391 0.0231 250.2845);
        --line: oklch(0.2885 0.0422 261.2323);
        --link: oklch(0.82 0.13 209);
        --brand-accent: #06b6d4;
        --code-bg: oklch(0.2 0.033 262);
      }
    }
    *, *::before, *::after { box-sizing: border-box; }
    html { -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      background: var(--bg);
      color: var(--fg-2);
      font-family: var(--sans);
      font-size: 16px;
      line-height: 1.65;
      -webkit-font-smoothing: antialiased;
      overflow-wrap: break-word;
    }
    .wrap { width: 100%; max-width: 46rem; margin: 0 auto; padding: 0 20px; }
    a { color: var(--link); text-underline-offset: 2px; }
    a:hover { text-decoration-thickness: 2px; }
    a:focus-visible { outline: 2px solid var(--link); outline-offset: 2px; border-radius: 4px; }

    .brand { display: inline-flex; align-items: center; gap: 8px; color: var(--fg); text-decoration: none; }
    .brand__mark { width: 28px; height: 28px; flex: none; }
    .brand__word { font-weight: 600; font-size: 16px; letter-spacing: -0.01em; }
    .brand__word span { color: var(--brand-accent); }

    .top { border-bottom: 1px solid var(--line); }
    .top .wrap { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 24px; padding-block: 14px; }
    .top nav { display: flex; flex-wrap: wrap; gap: 4px 20px; font-size: 14.5px; }
    .top nav a { color: var(--fg-3); text-decoration: none; }
    .top nav a:hover { color: var(--fg); text-decoration: underline; }
    .top nav a[aria-current="page"] { color: var(--fg); font-weight: 600; }

    main { flex: 1; padding-block: 40px 56px; }
    h1, h2, h3 { color: var(--fg); line-height: 1.25; letter-spacing: -0.01em; }
    h1 { font-size: 2rem; margin: 0 0 6px; }
    h1 + p { margin-top: 0; color: var(--fg-3); font-size: 14.5px; }
    h2 { font-size: 1.3rem; margin: 2.25em 0 0.6em; padding-top: 1.25em; border-top: 1px solid var(--line); }
    h3 { font-size: 1.05rem; margin: 1.75em 0 0.5em; }
    p { margin: 0 0 1em; }
    ul, ol { margin: 0 0 1em; padding-left: 1.3em; }
    li { margin-bottom: 0.45em; }
    li::marker { color: var(--fg-3); }
    strong { color: var(--fg); font-weight: 600; }
    code {
      font-family: var(--mono);
      font-size: 0.875em;
      background: var(--code-bg);
      color: var(--fg);
      padding: 0.1em 0.35em;
      border-radius: 5px;
      overflow-wrap: anywhere;
    }

    .foot { border-top: 1px solid var(--line); font-size: 13.5px; }
    .foot .wrap { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 28px; padding-block: 28px; }
    .brand--foot .brand__mark { width: 22px; height: 22px; }
    .brand--foot .brand__word { font-size: 14px; }
    .foot nav { display: flex; flex-wrap: wrap; gap: 4px 20px; }
    .foot nav a { color: var(--fg-3); text-decoration: none; }
    .foot nav a:hover { color: var(--fg); text-decoration: underline; }
    .foot__copy { margin: 0 0 0 auto; color: var(--fg-3); }

    @media (max-width: 40rem) {
      main { padding-block: 28px 40px; }
      h1 { font-size: 1.6rem; }
      h2 { font-size: 1.2rem; }
      .foot__copy { margin-left: 0; width: 100%; }
    }`;

function getHtmlTemplate(page: LegalPage, content: string, product: LegalBrand, linkPreview: string | null, builtIn: string | null): string {
  const { title, description } = PAGES[page];
  // Link previews show the page's title and description, with the landing page's picture where web serves it.
  const preview = [
    `<meta property="og:title" content="${title} · ${escapeHtml(product.name)}">`,
    `<meta property="og:description" content="${description}">`,
    ...(linkPreview ? linkPreviewTags(linkPreview) : []),
  ].join("\n  ");
  const nav = (Object.keys(PAGES) as LegalPage[])
    .map((key) => `<a href="/${key}"${key === page ? ' aria-current="page"' : ""}>${PAGES[key].label}</a>`)
    .join("\n        ");
  const footerLinks = [
    `<a href="/">Home</a>`,
    ...(Object.keys(PAGES) as LegalPage[]).filter((key) => key !== page).map((key) => `<a href="/${key}">${PAGES[key].title}</a>`),
    `<a href="mailto:${CONTACT}">${CONTACT}</a>`,
  ].join("\n        ");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title} · ${escapeHtml(product.name)}</title>
  <meta name="description" content="${description}">
  ${preview}
  <meta name="color-scheme" content="light dark">
  <meta name="theme-color" media="(prefers-color-scheme: light)" content="#ffffff">
  <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#060b18">
  <style>${STYLES}
  </style>
</head>
<body>
  <header class="top">
    <div class="wrap">
      ${brand(product, "")}
      <nav aria-label="Legal">
        ${nav}
      </nav>
    </div>
  </header>

  <main>
    <article class="wrap">
${content}
    </article>
  </main>

  <footer class="foot">
    <div class="wrap">
      ${brand(product, " brand--foot")}
      <nav aria-label="Footer">
        ${footerLinks}
      </nav>
      <p class="foot__copy">© ${new Date().getFullYear()} ${escapeHtml(product.name)}${builtIn ? ` · Built in ${escapeHtml(builtIn)}` : ""}</p>
    </div>
  </footer>
</body>
</html>`;
}

/**
 * The page's text for this installation: the Markdown keeps what applies only with billing on between
 * `<!-- if billing -->` and `<!-- end if -->`, and what applies only without it between `<!-- if no billing -->` and
 * `<!-- end if -->`, so an installation's pages change only when its billing turns on. Blocks don't nest.
 */
export function legalVariant(markdown: string, billing: boolean): string {
  const keep = (negated: string | undefined) => (negated ? !billing : billing);
  return markdown
    // A block of whole lines goes with its lines, so a list keeps no blank line where a block was.
    .replace(/^<!-- if (no )?billing -->\n([\s\S]*?)\n<!-- end if -->\n/gm, (_block, negated: string | undefined, content: string) => (keep(negated) ? `${content}\n` : ""))
    // Within a line.
    .replace(/<!-- if (no )?billing -->([\s\S]*?)<!-- end if -->/g, (_block, negated: string | undefined, content: string) => (keep(negated) ? content : ""))
    .replace(/\n[ \t]*(?:\n[ \t]*)+\n/g, "\n\n");
}

/** A legal page, branded with `product`: the edition's name and wordmark. `linkPreview` is the landing page's link
 * preview picture at its absolute address (src/landing/link-preview.ts), or null for none. `builtIn` is where the
 * product is built, which the footer names after the copyright, or null for no place. */
export async function serveLegalPage(
  page: LegalPage,
  options: { billing: boolean; product: LegalBrand; linkPreview: string | null; builtIn: string | null },
): Promise<Response> {
  const pageInfo = PAGES[page];
  if (!pageInfo) {
    return new Response("Not found", { status: 404 });
  }

  try {
    const mdPath = new URL(pageInfo.file, import.meta.url).pathname;
    const mdContent = legalVariant(await Bun.file(mdPath).text(), options.billing);
    const htmlContent = await marked(mdContent);
    const fullHtml = getHtmlTemplate(page, htmlContent, options.product, options.linkPreview, options.builtIn);

    return new Response(fullHtml, {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        // no-transform: Cloudflare's email address obfuscation would otherwise
        // replace the contact address with "[email protected]" and add a decoding
        // script, which the pages' CSP refuses, so the address never showed. It
        // keeps Cloudflare from compressing the page too, so the server compresses it.
        "Cache-Control": "public, max-age=3600, no-transform",
      },
    });
  } catch (error) {
    console.error(`Error serving legal page ${page}:`, error);
    return new Response("Internal server error", { status: 500 });
  }
}
