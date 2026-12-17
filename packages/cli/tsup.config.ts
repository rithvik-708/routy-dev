import { readFileSync, writeFileSync } from "node:fs";
import { defineConfig } from "tsup";

const { version } = JSON.parse(readFileSync("package.json", "utf8")) as { version: string };
const env = (...names: string[]) => names.map((n) => process.env[n]).find(Boolean) ?? "";
const appOrigin = env("ROUTY_APP_ORIGIN", "NEXT_PUBLIC_APP_ORIGIN");
const apiOrigin = env("ROUTY_API_ORIGIN", "NEXT_PUBLIC_API_ORIGIN");

// One ESM file, no runtime dependencies (2.12.1). The origins are baked in from the build's env.
export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  target: "node18",
  platform: "node",
  clean: true,
  banner: { js: "#!/usr/bin/env node" },
  define: {
    __VERSION__: JSON.stringify(version),
    __APP_ORIGIN__: JSON.stringify(appOrigin),
    __API_ORIGIN__: JSON.stringify(apiOrigin),
  },
  // Read by scripts/check-publish.mjs, which refuses to publish a build without real origins.
  async onSuccess() {
    writeFileSync("dist/build-info.json", `${JSON.stringify({ version, app_origin: appOrigin, api_origin: apiOrigin }, null, 2)}\n`);
  },
});
