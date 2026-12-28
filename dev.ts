#!/usr/bin/env bun
/**
 * Serves otti-ui's build to the desktop app: builds the app into dist/ (build.ts), serves dist/ at
 * http://127.0.0.1:4300/ (index.html for every path without a file extension) and, with --watch, builds again when
 * src/, shared/, contract.ts or styles/ change; reload the window to see a new build.
 *
 *   bun run dev [--port 4300] [--watch]
 *
 * Set the UI source of a build from source of the desktop app to http://127.0.0.1:4300 (README.md): the desktop shows
 * these pages and passes their /api/ requests to its server with its sign-in. Opened in a browser, the page has no API.
 */
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { DIFF_WORKER_POLICY, isDiffWorkerFile } from "@/app/pierre/workers/build";

const ROOT = import.meta.dir;
const DIST = path.join(ROOT, "dist");
const { values } = parseArgs({
  args: Bun.argv.slice(2),
  options: { port: { type: "string", default: "4300" }, watch: { type: "boolean", default: false } },
  allowPositionals: false,
});
const port = Number(values.port);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`--port ${values.port} is no port`);

/** The policy the desktop gives a local UI's pages; this serves the same. The diff workers' scripts get theirs
 * (`DIFF_WORKER_POLICY`), which lets them run WebAssembly: a worker's policy is its script's. */
const POLICY =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://avatars.githubusercontent.com; media-src 'self' blob:; connect-src 'self'; worker-src 'self' blob:; frame-src https:; font-src 'self' data:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'";
/** What the route generator writes: a change to them is the build's own. */
const GENERATED = new Set(["route-tree.gen.ts", "route-manifest.gen.ts", "spa-routes.gen.json"]);

function build(): boolean {
  const result = Bun.spawnSync([process.execPath, "build.ts"], { cwd: ROOT, stdout: "inherit", stderr: "inherit" });
  return result.exitCode === 0;
}

if (!build()) process.exit(1);

Bun.serve({
  hostname: "127.0.0.1",
  port,
  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405 });
    if (/^\/(?:api|preview-api)\//.test(pathname))
      return new Response("This server only serves the web app's files; open it through the desktop app, which passes /api/ to its server.", { status: 404 });
    const relative = decodeURIComponent(pathname).replace(/^\/+/, "");
    const file = path.resolve(DIST, relative);
    if (file !== DIST && !file.startsWith(`${DIST}${path.sep}`)) return new Response("Not found", { status: 404 });
    // A path without a file extension is one of the app's pages, and so is a document request for a path that isn't
    // a file (a branch named like a version, `/b/<project>/release/2.4.0`).
    let html = !path.extname(relative) || relative === "index.html";
    if (!html && !(await Bun.file(file).exists()) && request.headers.get("accept")?.includes("text/html")) html = true;
    const served = Bun.file(html ? path.join(DIST, "index.html") : file);
    if (!(await served.exists())) return new Response("Not found", { status: 404 });
    return new Response(served, {
      headers: {
        "content-type": served.type,
        "cache-control": html ? "no-store" : "no-cache",
        "content-security-policy": !html && isDiffWorkerFile(path.basename(file)) ? DIFF_WORKER_POLICY : POLICY,
        "x-content-type-options": "nosniff",
      },
    });
  },
});
console.log(`Serving dist/ at http://127.0.0.1:${port}/${values.watch ? ", building again when the sources change" : ""}`);

if (values.watch) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const rebuild = (_event: string, name: string | null) => {
    if (name && GENERATED.has(path.basename(name))) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      console.log("Sources changed: building again");
      build();
    }, 300);
  };
  for (const watched of ["src", "shared", "styles", "contract.ts"]) fs.watch(path.join(ROOT, watched), { recursive: true }, rebuild);
}
