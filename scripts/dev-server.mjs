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

function readEnvFile() {
  const file = path.join(root, "artifacts/api-server/.env");
  if (!existsSync(file)) return {};
  const out = {};
  for (const raw of readFileSync(file, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    out[line.slice(0, eq).trim()] = line
      .slice(eq + 1)
      .trim()
      .replace(/^["']|["']$/g, "");
  }
  return out;
}

const envFile = readEnvFile();

function databaseUrlFromEnvFile() {
  const value = envFile.DATABASE_URL;
  return value && value.startsWith("postgres") ? value : null;
}

/**
 * Postgres needs a password for most local installs. Rather than asking people
 * to percent-encode it into a URL by hand, accept a plain DB_PASSWORD (env or
 * .env) or the standard PGPASSWORD and splice it in safely.
 */
function withPassword(url, password) {
  if (!password) return url;
  try {
    const parsed = new URL(url);
    if (parsed.password) return url; // already embedded
    parsed.password = password; // URL sets this percent-encoded
    return parsed.toString();
  } catch {
    return url;
  }
}

const password =
  flag("password", null) ||
  process.env.DB_PASSWORD ||
  process.env.PGPASSWORD ||
  envFile.DB_PASSWORD ||
  envFile.PGPASSWORD ||
  "";

const rawUrl =
  flag("db", null) ||
  process.env.DATABASE_URL ||
  databaseUrlFromEnvFile() ||
  "postgresql://postgres@127.0.0.1:5432/sepanta";

const databaseUrl = withPassword(rawUrl, password);

const entry = path.join(root, "artifacts/api-server/dist/index.mjs");
if (!existsSync(entry)) {
  console.error(
    `\n✖ ${path.relative(root, entry)} is missing.\n  Build it once:  cd artifacts/api-server && node ./build.mjs\n`,
  );
  process.exit(1);
}

const shown = databaseUrl.replace(/:\/\/([^:@/]+):[^@/]+@/, "://$1:***@");
const hasPassword = /:\/\/[^:@/]+:[^@/]+@/.test(databaseUrl);
console.log(`Sepanta API — local demo`);
console.log(`  database : ${shown}`);
console.log(`  password : ${hasPassword ? "set" : "none (Postgres will refuse if it requires one)"}`);
console.log(`  port     : ${flag("port", process.env.PORT || "5000")}`);
console.log(`  mode     : LOCAL_ADMIN_DEMO=1 (localhost only, no Clerk)\n`);
if (!hasPassword) {
  console.log(
    `Hint: if /api/menu answers "client password must be a string", set the password once:\n` +
      `  notepad artifacts\\api-server\\.env   →   DB_PASSWORD=your-password\n` +
      `or pass it here:  node scripts/dev-server.mjs --password "your-password"\n`,
  );
}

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
