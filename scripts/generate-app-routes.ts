import path from "node:path";
import { generateRouteTree } from "@richie-router/tooling";

async function main() {
  const srcDir = path.join(process.cwd(), "src");

  await generateRouteTree({
    routesDir: path.join(srcDir, "routes"),
    routerSchema: path.join(srcDir, "shared", "router-schema.ts"),
    output: path.join(srcDir, "route-tree.gen.ts"),
    manifestOutput: path.join(srcDir, "route-manifest.gen.ts"),
    jsonOutput: path.join(srcDir, "spa-routes.gen.json"),
    quoteStyle: "double",
    semicolons: true,
  });
}

main().catch((error) => {
  console.error("[generate-app-routes] Failed to generate routes:", error);
  process.exit(1);
});
