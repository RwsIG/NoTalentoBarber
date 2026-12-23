import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { stripVTControlCharacters } from "node:util";

const [tool, ...args] = process.argv.slice(2);
if (tool !== "drizzle-kit" && tool !== "pm2" && tool !== "install") {
  console.error("Ferramenta auxiliar desconhecida.");
  process.exit(1);
}

const modules = join(import.meta.dir, "node_modules");
const entries = {
  pm2: join(modules, "pm2", "bin", "pm2"),
  "drizzle-kit": join(modules, "drizzle-kit", "bin.cjs"),
};
const stamp = join(modules, ".notalento-tools-lock");
const lockHash = createHash("sha256").update(readFileSync(join(import.meta.dir, "package-lock.json"))).digest("hex");
const ready = Object.values(entries).every((path) => existsSync(path)) &&
  existsSync(stamp) && readFileSync(stamp, "utf8") === lockHash;

if (!ready) {
  const npm = Bun.which(process.platform === "win32" ? "npm.cmd" : "npm");
  if (!npm || !Bun.which("node")) {
    console.error("A instalação automática das ferramentas auxiliares requer Node.js e npm no PATH.");
    process.exit(1);
  }

  console.log("Instalando as ferramentas auxiliares a partir do lockfile…");
  const install = Bun.spawnSync([npm, "ci"], {
    cwd: import.meta.dir,
    stdin: "inherit",
    stdout: "inherit",
    stderr: "inherit",
  });
  if (!install.success) process.exit(install.exitCode || 1);
  writeFileSync(stamp, lockHash);
}
if (tool === "install") process.exit(0);

const stopping = tool === "pm2" && args.length === 2 && args[0] === "delete" && args[1] === "web-app";
const runner = tool === "pm2" ? ["node"] : [process.execPath, `--env-file=${join(import.meta.dir, "..", "..", ".env")}`];
const result = Bun.spawnSync([...runner, entries[tool], ...args], {
  stdin: "inherit",
  stdout: "inherit",
  stderr: stopping ? "pipe" : "inherit",
});

if (stopping) {
  const error = result.stderr?.toString() ?? "";
  const missingApp = stripVTControlCharacters(error).trim() === "[PM2][ERROR] Process or Namespace web-app not found";
  if (result.exitCode !== 0 && missingApp) {
    process.exit(0);
  }
  if (error) process.stderr.write(error);
}
process.exit(result.exitCode);