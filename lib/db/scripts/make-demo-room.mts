/**
 * Creates (or re-creates) a demo room with a KNOWN token so you can open the
 * guest app locally without scanning a QR code.
 *
 * Run from the repo root:
 *   pnpm --filter @workspace/db exec tsx ./scripts/make-demo-room.mts "DEMO · Room 101"
 *
 * Prints the guest URL on success. The DB stores only a SHA-256 hash of the
 * token (that is how the app verifies QR codes), so the token cannot be
 * recovered later — re-run this script whenever you need a fresh link.
 */
import { createHash, randomBytes } from "node:crypto";
import pg from "pg";
const { Client } = pg;

const label = process.argv[2] ?? "DEMO · Room 101";
const appBase = process.env.GUEST_APP_URL ?? "http://localhost:3000";

const token = randomBytes(32).toString("base64url");
const tokenHash = createHash("sha256").update(token).digest("hex");

const client = new Client({
  connectionString: process.env.DATABASE_URL,
});
await client.connect();

const existing = await client.query(
  "select id from hotel_rooms where label = $1 limit 1",
  [label],
);

if (existing.rows.length > 0) {
  await client.query(
    "update hotel_rooms set token_hash = $1, active = true where id = $2",
    [tokenHash, existing.rows[0].id],
  );
} else {
  await client.query(
    "insert into hotel_rooms (label, token_hash, active, is_demo) values ($1, $2, true, true)",
    [label, tokenHash],
  );
}

await client.end();

console.log(`Room "${label}" is ready. Guest link:\n`);
console.log(`  ${appBase}/?roomToken=${encodeURIComponent(token)}\n`);
