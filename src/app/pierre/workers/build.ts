/**
 * Builds the diff workers (parse-worker.ts and highlight-worker.ts) for the app's builds, which serve their files beside
 * the app's and compile their addresses into it as `__R5D_DIFF_WORKERS__` (diff-workers.ts): Bun's bundler leaves
 * `new Worker(url)` alone, so each worker is an entry of a build of its own. The files are named by their content.
 *
 * `__DIFFS_WORKER__` tells Pierre's code it runs in a worker, where it never resolves a theme or a grammar (the page
 * resolves them and sends them): Pierre's theme and grammar catalogs stay out of the build, and so do its highlighting
 * backends that need WebAssembly, which the app's content security policy refuses. The workers never load them.
 */
export type DiffWorkerFile = { name: string; type: string; bytes: Uint8Array<ArrayBuffer> };
export type DiffWorkerAddresses = { parse: string; highlight: string };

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
    define: { "process.env.NODE_ENV": JSON.stringify("production"), __DIFFS_WORKER__: "true" },
    external: ["shiki/langs", "shiki/themes", "shiki/wasm", "shiki/engine/oniguruma", "@pierre/highlights", "@pierre/theming/themes"],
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
  const address = (entry: string) => {
    const stem = entry.slice(entry.lastIndexOf("/") + 1, -".ts".length);
    const file = files.find((file) => file.name.startsWith(`${stem}-`) && file.name.endsWith(".js"));
    if (!file) throw new Error(`The diff worker ${stem} is missing from its build`);
    return `/${file.name}`;
  };
  return { files, addresses: { parse: address(ENTRIES.parse), highlight: address(ENTRIES.highlight) } };
}
