// Runs before `npm publish`: refuses a build whose baked origins are missing or local.
import { readFileSync } from "node:fs";

let info;
try {
  info = JSON.parse(readFileSync(new URL("../dist/build-info.json", import.meta.url), "utf8"));
} catch {
  console.error("routy-cli: no dist/build-info.json. Run `pnpm --filter routy-cli build` first.");
  process.exit(1);
}
const bad = (o) => !o || !o.startsWith("https://") || /localhost|127\.0\.0\.1/.test(o);
if (bad(info.app_origin) || bad(info.api_origin)) {
  console.error(
    `routy-cli: refusing to publish a build with origins app=${info.app_origin || "(unset)"} api=${info.api_origin || "(unset)"}.\n` +
      "Build with the production origins, e.g. ROUTY_APP_ORIGIN=https://<app domain> ROUTY_API_ORIGIN=https://<api domain> pnpm --filter routy-cli build",
  );
  process.exit(1);
}
const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
if (info.version !== version) {
  console.error(`routy-cli: dist was built for ${info.version}, package.json says ${version}. Rebuild.`);
  process.exit(1);
}
console.log(`routy-cli ${version}: app ${info.app_origin}, api ${info.api_origin}`);
