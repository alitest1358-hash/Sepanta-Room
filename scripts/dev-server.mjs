#!/usr/bin/env node
/**
 * Local demo server launcher — no Clerk, no .env plumbing by hand.
 *
 *   node scripts/dev-server.mjs            # demo mode, port 5000
 *   node scripts/dev-server.mjs --port 5001
 *
 * DATABASE_URL resolution order (first hit wins):
 *   1. --db <url> CLI flag
 *   2. DATABASE_URL already in the environment
 *   3. artifacts/api-server/.env  (DATABASE_URL= line)
 *   4. postgresql://postgres@127.0.0.1:5432/sepanta
 *
 * LOCAL_ADMIN_DEMO defaults to 1 and NODE_ENV to development, so the admin
 * panel opens on localhost without any Clerk key. Nothing here is used in
 * production: the API itself refuses demo mode when NODE_ENV=production.
 */
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const argv = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i !== -1 && argv[i + 1] ? argv[i + 1] : fallback;
};

function databaseUrlFromEnvFile() {
  const file = path.join(root, "artifacts/api-server/.env");
  if (!existsSync(file)) return null;
  const line = readFileSync(file, "utf8")
    .split(/\r?\n/)
    .find((l) => l.trim().startsWith("DATABASE_URL="));
  if (!line) return null;
  // strip optional surrounding quotes, keep the rest verbatim
  const value = line.slice(line.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "");
  return value.startsWith("postgres") ? value : null;
}

const databaseUrl =
  flag("db", null) ||
  process.env.DATABASE_URL ||
  databaseUrlFromEnvFile() ||
  "postgresql://postgres@127.0.0.1:5432/sepanta";

const entry = path.join(root, "artifacts/api-server/dist/index.mjs");
if (!existsSync(entry)) {
  console.error(
    `\n✖ ${path.relative(root, entry)} is missing.\n  Build it once:  cd artifacts/api-server && node ./build.mjs\n`,
  );
  process.exit(1);
}

const shown = databaseUrl.replace(/:\/\/([^:@/]+):[^@/]+@/, "://$1:***@");
console.log(`Sepanta API — local demo`);
console.log(`  database : ${shown}`);
console.log(`  port     : ${flag("port", process.env.PORT || "5000")}`);
console.log(`  mode     : LOCAL_ADMIN_DEMO=1 (localhost only, no Clerk)\n`);

const child = spawn(process.execPath, ["--enable-source-maps", entry], {
  cwd: root,
  env: {
    ...process.env,
    PORT: flag("port", process.env.PORT || "5000"),
    NODE_ENV: "development",
    LOCAL_ADMIN_DEMO: "1",
    DATABASE_URL: databaseUrl,
  },
  stdio: "inherit",
});

child.on("exit", (code) => process.exit(code ?? 0));
process.on("SIGINT", () => child.kill("SIGINT"));
