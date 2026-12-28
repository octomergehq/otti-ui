#!/usr/bin/env bun
/**
 * Builds otti-ui into dist/: the route tree (scripts/generate-app-routes.ts), then the diff workers
 * (src/app/pierre/workers), then the app, src/index.html, with Tailwind CSS and the workers' addresses. dist/ is a static
 * site: serve index.html for every path without a file extension, and pass /api/ and /preview-api/ to the server the
 * app talks to. A build from source of the desktop app shows it as its local UI (README.md).
 *
 *   bun run build [--outdir DIR]
 *
 * The product's name and links come from the environment, with Octomerge's by default:
 *
 *   OTTI_UI_PRODUCT_NAME    the name the window title and the app use (Octomerge)
 *   OTTI_UI_WORDMARK        the header's wordmark, BASE/ACCENT (octo/merge; with another name, the name)
 *   OTTI_UI_PRODUCT_URL     the address the document's link previews name (https://octomerge.dev; empty: none)
 *   OTTI_UI_DOCS_ORIGIN     the manual Settings links to (https://docs.octomerge.dev)
 *   OTTI_UI_ISSUES_URL      where "Report a problem" goes (Octomerge's issues; empty: no such item)
 *   OTTI_UI_COMMUNITY_PATH  the community link's path on the server (/discord; empty: none)
 *   OTTI_UI_LEGAL_PAGES     whether the server has legal pages to link, true or false (true)
 *   OTTI_UI_BUILT_IN        where the product is built, which the signed-out footer names after the copyright
 *                           (Stockholm; with another product name, none; empty: none)
 *   OTTI_UI_LANDING_PAGE    whether the sign-in card shows the product's selling points, one line at a time, in the
 *                           server's landing page's words, true or false (true; false: the card's tagline alone)
 *
 * The build compiles no release label, so the app never reloads itself to follow the server's own web app.
 */
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import tailwind from "bun-plugin-tailwind";
import { version as monacoVersion } from "monaco-editor/package.json";
import { buildDiffWorkers } from "@/app/pierre/workers/build";

const ROOT = import.meta.dir;
const { values } = parseArgs({ args: Bun.argv.slice(2), options: { outdir: { type: "string" } }, allowPositionals: false });
const outdir = path.resolve(values.outdir ?? path.join(ROOT, "dist"));

/** A setting from the environment: unset gives the default; empty gives null where the setting allows none. */
const setting = (name: string, fallback: string) => process.env[name] ?? fallback;
const optional = (name: string, fallback: string | null) => {
  const value = process.env[name];
  return value === undefined ? fallback : value.trim() || null;
};

const productName = setting("OTTI_UI_PRODUCT_NAME", "Octomerge");
const [wordmarkBase = productName, wordmarkAccent = ""] = setting("OTTI_UI_WORDMARK", process.env.OTTI_UI_PRODUCT_NAME ? productName : "octo/merge").split("/");
const productUrl = optional("OTTI_UI_PRODUCT_URL", "https://octomerge.dev");
const docsOrigin = setting("OTTI_UI_DOCS_ORIGIN", "https://docs.octomerge.dev");
const issuesUrl = optional("OTTI_UI_ISSUES_URL", "https://github.com/octomergehq/octomerge/issues/new/choose");
const communityPath = optional("OTTI_UI_COMMUNITY_PATH", "/discord");
const legalPages = setting("OTTI_UI_LEGAL_PAGES", "true") !== "false";
// Octomerge's place by default, as the wordmark is Octomerge's: a build with another product name names none unless
// it sets one.
const builtIn = optional("OTTI_UI_BUILT_IN", process.env.OTTI_UI_PRODUCT_NAME ? null : "Stockholm");
const landingPage = setting("OTTI_UI_LANDING_PAGE", "true") !== "false";

/** Runs a command in the tree, failing the build when it fails. */
function run(argv: string[]) {
  const result = Bun.spawnSync(argv, { cwd: ROOT, stdout: "inherit", stderr: "inherit" });
  if (result.exitCode !== 0) throw new Error(`${argv.join(" ")} failed (exit ${result.exitCode})`);
}

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

/** The document's title and descriptions name the product "r5d", the code's name for it: the build names the product
 * there, in the title and five descriptions. */
const NAMED_HEAD = /(<title>|<meta (?:name|property)="(?:description|og:title|og:description|twitter:title|twitter:description)" content=")r5d(?= )/g;
function nameDocument(html: string): string {
  let named = 0;
  const result = html.replace(NAMED_HEAD, (_tag, before: string) => {
    named += 1;
    return `${before}${escapeHtml(productName)}`;
  });
  if (named !== 6) throw new Error(`src/index.html names the product in ${named} of its title and descriptions, not 6: update build.ts`);
  return result;
}

/** The link previews' address (`og:url`, `og:logo`): octomerge.dev's in the source, another one or none here. */
const SOURCE_URL = "https://octomerge.dev";
const PREVIEW_ADDRESS = /<meta property="og:(?:url|logo)" content="https:\/\/octomerge\.dev(?:\/[^"]*)?" \/>[ \t]*\n?[ \t]*/g;
function addressDocument(html: string): string {
  if (productUrl === SOURCE_URL) return html;
  return html.replace(PREVIEW_ADDRESS, (tag) => (productUrl ? tag.replaceAll(SOURCE_URL, escapeHtml(productUrl)) : ""));
}

/** The color-mode script runs in the document's head before the first paint, from a file of its own (the page's
 * policy allows no inline script). */
async function themeScript(): Promise<{ name: string; bytes: Uint8Array }> {
  const result = await Bun.build({ entrypoints: [path.join(ROOT, "src/platform-lib/theme-init.ts")], target: "browser", format: "iife", minify: true });
  const [script] = result.outputs;
  if (!result.success || !script || result.outputs.length !== 1) {
    console.error(result.logs.map((log) => log.message).join("\n"));
    throw new Error("The color-mode script failed to build");
  }
  const bytes = new Uint8Array(await script.arrayBuffer());
  return { name: `theme-init-${new Bun.CryptoHasher("sha256").update(bytes).digest("hex").slice(0, 12)}.js`, bytes };
}

function injectThemeScript(html: string, name: string): string {
  const tag = `<script src="/${name}"></script>`;
  if (html.includes('<link rel="stylesheet"')) return html.replace('<link rel="stylesheet"', `${tag}<link rel="stylesheet"`);
  if (!html.includes("</head>")) throw new Error("The app's document has no </head>: update build.ts");
  return html.replace("</head>", `${tag}</head>`);
}

/** Monaco's editor and its workers, where the app loads them: /monaco/<version>/vs/ and /monaco/<version>/workers/. */
function copyMonaco() {
  const source = path.join(path.dirname(Bun.resolveSync("monaco-editor/package.json", ROOT)), "min", "vs");
  const target = path.join(outdir, "monaco", monacoVersion);
  fs.cpSync(source, path.join(target, "vs"), { recursive: true });
  fs.mkdirSync(path.join(target, "workers"), { recursive: true });
  for (const kind of ["editor", "json", "css", "html", "ts"]) {
    const files = fs.readdirSync(path.join(source, "assets")).filter((name) => name.startsWith(`${kind}.worker-`) && name.endsWith(".js"));
    if (files.length !== 1) throw new Error(`monaco-editor has ${files.length} ${kind} workers, not one: update build.ts`);
    fs.copyFileSync(path.join(source, "assets", files[0]!), path.join(target, "workers", `${kind}.js`));
  }
}

run([process.execPath, "scripts/generate-app-routes.ts"]);
// The workers that compute and highlight large diffs off the page's main thread: the app is compiled with their
// addresses.
const diffWorkers = await buildDiffWorkers();
const result = await Bun.build({
  entrypoints: [path.join(ROOT, "src/index.html")],
  plugins: [tailwind],
  target: "browser",
  minify: true,
  publicPath: "/",
  naming: { entry: "[name]-[hash].[ext]", chunk: "[name]-[hash].[ext]", asset: "[name]-[hash].[ext]" },
  define: {
    "process.env.NODE_ENV": JSON.stringify("production"),
    __R5D_PRODUCT_NAME__: JSON.stringify(productName),
    __R5D_PRODUCT_WORDMARK__: JSON.stringify({ base: wordmarkBase, accent: wordmarkAccent }),
    __R5D_USER_DOCS_ORIGIN__: JSON.stringify(docsOrigin),
    __R5D_ISSUES_URL__: JSON.stringify(issuesUrl),
    __R5D_COMMUNITY_PATH__: JSON.stringify(communityPath),
    __R5D_LEGAL_PAGES__: JSON.stringify(legalPages),
    __R5D_BUILT_IN__: JSON.stringify(builtIn),
    __R5D_LANDING_PAGE__: JSON.stringify(landingPage),
    __R5D_DIFF_WORKERS__: JSON.stringify(diffWorkers.addresses),
  },
});
if (!result.success) {
  console.error(result.logs.map((log) => log.message).join("\n"));
  throw new Error("The app failed to build");
}
fs.rmSync(outdir, { recursive: true, force: true });
fs.mkdirSync(outdir, { recursive: true });
const theme = await themeScript();
fs.writeFileSync(path.join(outdir, theme.name), theme.bytes);
let documents = 0;
for (const output of result.outputs) {
  const name = path.basename(output.path);
  if (output.type.startsWith("text/html")) {
    const html = injectThemeScript(addressDocument(nameDocument(await output.text())), theme.name);
    fs.writeFileSync(path.join(outdir, "index.html"), html);
    documents += 1;
  } else fs.writeFileSync(path.join(outdir, name), new Uint8Array(await output.arrayBuffer()));
}
if (documents !== 1) throw new Error(`The build made ${documents} documents, not one: update build.ts`);
for (const file of diffWorkers.files) fs.writeFileSync(path.join(outdir, file.name), file.bytes);
copyMonaco();
console.log(
  `Built ${productName}'s web app into ${path.relative(process.cwd(), outdir) || "."} (${result.outputs.length + diffWorkers.files.length + 1} files, and Monaco ${monacoVersion})`,
);
