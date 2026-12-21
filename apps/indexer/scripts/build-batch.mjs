// Ponder injects these three virtual modules through Vite. Use the same schema,
// API and event handlers in the small production worker, without the dev server.
import { build } from "esbuild";

await build({
  entryPoints: ["batch/main.ts"],
  outfile: "dist/batch.mjs",
  bundle: true,
  platform: "node",
  target: "node24",
  format: "esm",
  // pg-native is pg's optional native driver. Use the portable JS driver on Railway.
  external: ["pg-native"],
  alias: {
    "ponder:schema": "./ponder.schema.ts",
    "ponder:registry": "./batch/handlers.ts",
    "ponder:api": "./batch/database.ts",
  },
  banner: { js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' },
  logLevel: "info",
});
