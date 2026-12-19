/**
 * Builds the diff workers (parse-worker.ts and highlight-worker.ts) for the app's builds, which serve their files beside
 * the app's and compile their addresses into it as `__R5D_DIFF_WORKERS__` (diff-workers.ts): Bun's bundler leaves
 * `new Worker(url)` alone, so each worker is an entry of a build of its own. The files are named by their content.
 *
 * The workers run WebAssembly, which the app's pages may not: `@pierre/patches` computes a change, Highlights (Pierre's
 * `highlights` backend) colors it. A server serves the workers' files with a policy of their own,
 * `DIFF_WORKER_POLICY`, which allows WebAssembly and nothing else beyond the workers' own scripts: a dedicated worker
 * takes its policy from its script's response, not from the page that starts it. Every file carries the policy in a
 * comment at its top, so that a file's name, which its content gives, changes when its policy does: the files are
 * cached as immutable, headers included. Served with the page's policy instead, the workers can't run WebAssembly:
 * diffs are computed with jsdiff and colored by the page itself, slower.
 *
 * `__DIFFS_WORKER__` tells Pierre's code it runs in a worker, where it never resolves a theme or a grammar (the page
 * resolves them and sends them): Pierre's theme and grammar catalogs stay out of the build, and so does Shiki's
 * WebAssembly engine, which the workers don't use.
 */
export type DiffWorkerFile = { name: string; type: string; bytes: Uint8Array<ArrayBuffer> };
export type DiffWorkerAddresses = { parse: string; highlight: string };

/** The policy of the diff workers' files: their own scripts, and WebAssembly. */
export const DIFF_WORKER_POLICY = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'";

/** Whether `name` (a file name, without folders) is one of the diff workers' files. */
export const isDiffWorkerFile = (name: string) => /^(?:parse-worker|highlight-worker|diff-worker)-[0-9a-z]+\.js$/.test(name);

const ENTRIES: Readonly<Record<keyof DiffWorkerAddresses, string>> = {
  parse: `${import.meta.dir}/parse-worker.ts`,
  highlight: `${import.meta.dir}/highlight-worker.ts`,
};

/** The workers' files, and the address of each worker's entry, for an app served at `/`. */
export async function buildDiffWorkers(): Promise<{ files: DiffWorkerFile[]; addresses: DiffWorkerAddresses }> {
  const build = await Bun.build({
    entrypoints: Object.values(ENTRIES),
    target: "browser",
    format: "esm",
    minify: true,
    splitting: true,
    publicPath: "/",
    naming: { entry: "[name]-[hash].[ext]", chunk: "diff-worker-[hash].[ext]", asset: "diff-worker-[hash].[ext]" },
    banner: `// Content-Security-Policy: ${DIFF_WORKER_POLICY}`,
    define: { "process.env.NODE_ENV": JSON.stringify("production"), __DIFFS_WORKER__: "true" },
    external: [
      "shiki/langs",
      "shiki/themes",
      "shiki/wasm",
      "shiki/engine/oniguruma",
      "@pierre/theming/themes",
      "@pierre/highlights/themes",
      "@pierre/highlights/themes/*",
    ],
  });
  if (!build.success) {
    console.error(build.logs.map((log) => log.message).join("\n"));
    throw new Error("The diff workers failed to build");
  }
  const files = await Promise.all(
    build.outputs.map(async (output) => ({
      name: output.path.slice(output.path.lastIndexOf("/") + 1),
      type: output.type,
      bytes: new Uint8Array(await output.arrayBuffer()),
    })),
  );
  for (const file of files) if (!isDiffWorkerFile(file.name)) throw new Error(`The diff workers' build made ${file.name}, which isDiffWorkerFile doesn't name`);
  const address = (entry: string) => {
    const stem = entry.slice(entry.lastIndexOf("/") + 1, -".ts".length);
    const file = files.find((file) => file.name.startsWith(`${stem}-`) && file.name.endsWith(".js"));
    if (!file) throw new Error(`The diff worker ${stem} is missing from its build`);
    return `/${file.name}`;
  };
  return { files, addresses: { parse: address(ENTRIES.parse), highlight: address(ENTRIES.highlight) } };
}
