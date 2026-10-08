import { mkdir, writeFile, readFile } from "node:fs/promises";
import { securityHeaders } from "../packages/web/src/api/lib/headers";
import { build as bundle, type BuildOptions } from "esbuild";

/** Build only the React web package; never select the Electron workspace. */
const build = Bun.spawn(["bun", "run", "build"], { cwd: "packages/web", stdout: "inherit", stderr: "inherit" });
if (await build.exited !== 0) process.exit(1);
const dist = "packages/web/dist";
await mkdir(dist, { recursive: true });
const headers = securityHeaders();
headers["Strict-Transport-Security"] = "max-age=31536000";
await writeFile(`${dist}/_headers`, `/*\n${Object.entries(headers).map(([k, v]) => `  ${k}: ${v}`).join("\n")}\n`);
const html = await readFile(`${dist}/index.html`, "utf8");
if (!html.includes("/assets/")) throw new Error("Web entry missing");
const shared: BuildOptions = {
  bundle: true,
  platform: "node",
  target: "node22",
  format: "esm",
  // Remote Turso only: no native SQLite binary is needed on Lambda.
  alias: { "@libsql/client": "@libsql/client/web" },
  nodePaths: ["packages/web/node_modules", "node_modules"],
  banner: { js: 'import { createRequire as createNodeRequire } from "node:module"; const require = createNodeRequire(import.meta.url);' },
};
await bundle({ ...shared, entryPoints: ["netlify/functions/api.mts"], outfile: "netlify/generated/api.mjs" });
// Scheduled cleanup of expired Firestore controls (no paid TTL required).
await bundle({ ...shared, entryPoints: ["netlify/functions/firestore-cleanup.mts"], outfile: "netlify/generated/firestore-cleanup.mjs" });
console.log("Netlify frontend and self-contained Node API ready.");