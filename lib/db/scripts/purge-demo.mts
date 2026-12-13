/**
 * Removes everything the demo seed (`artifacts/api-server/src/seed-demo.ts`)
 * created — demo rooms, demo categories and demo products — together with any
 * guest data (orders, requests, feedback) attached to the demo rooms.
 *
 * Real hotel data (rooms/products not flagged `is_demo`) is never touched.
 *
 * Run:
 *   pnpm --filter @workspace/db exec tsx ./scripts/purge-demo.mts          # dry run
 *   pnpm --filter @workspace/db exec tsx ./scripts/purge-demo.mts --apply  # delete
 */
import pg from "pg";
const { Client } = pg;

const apply = process.argv.includes("--apply");
const client = new Client({ connectionString: process.env.DATABASE_URL });

await client.connect();

try {
  await client.query("begin");

  const rooms = await client.query<{ id: string; label: string }>(
    "select id, label from hotel_rooms where is_demo = true",
  );
  const roomIds = rooms.rows.map((row) => row.id);

  const demoProducts = await client.query<{ count: string }>(
    "select count(*) from menu_products where is_demo = true",
  );
  const demoCategories = await client.query<{ count: string }>(
    "select count(*) from menu_categories where is_demo = true and id not in (select distinct category_id from menu_products where is_demo = false)",
  );

  let orders = 0;
  let requests = 0;
  let feedback = 0;
  if (roomIds.length > 0) {
    const o = await client.query<{ count: string }>(
      "select count(*) from guest_orders where room_id = any($1::uuid[])",
      [roomIds],
    );
    const r = await client.query<{ count: string }>(
      "select count(*) from service_requests where room_id = any($1::uuid[])",
      [roomIds],
    );
    const f = await client.query<{ count: string }>(
      "select count(*) from guest_feedback where room_id = any($1::uuid[])",
      [roomIds],
    );
    orders = Number(o.rows[0].count);
    requests = Number(r.rows[0].count);
    feedback = Number(f.rows[0].count);
  }

  console.log(`Mode: ${apply ? "APPLY (deleting)" : "DRY RUN (no changes)"}`);
  console.log(`  demo rooms:      ${rooms.rows.length} ${rooms.rows.map((r) => `"${r.label}"`).join(", ")}`);
  console.log(`  demo categories: ${demoCategories.rows[0]?.count ?? 0}`);
  console.log(`  demo products:   ${demoProducts.rows[0]?.count ?? 0}`);
  console.log(`  attached orders: ${orders}`);
  console.log(`  attached requests: ${requests}`);
  console.log(`  attached feedback: ${feedback}`);

  if (apply) {
    if (roomIds.length > 0) {
      await client.query("delete from guest_feedback where room_id = any($1::uuid[])", [roomIds]);
      await client.query("delete from service_requests where room_id = any($1::uuid[])", [roomIds]);
      await client.query("delete from guest_orders where room_id = any($1::uuid[])", [roomIds]);
    }
    await client.query(
      "delete from menu_products where is_demo = true and id not in (select product_id from guest_order_items where product_id is not null)",
    );
    // Products referenced by historical (non-demo) orders are only hidden, never deleted.
    await client.query(
      "delete from menu_categories where is_demo = true and id not in (select distinct category_id from menu_products)",
    );
    if (roomIds.length > 0) {
      await client.query("delete from hotel_rooms where id = any($1::uuid[])", [roomIds]);
    }
    await client.query("commit");
    console.log("Demo data removed.");
  } else {
    await client.query("rollback");
    console.log("Dry run complete — re-run with --apply to delete.");
  }
} catch (error) {
  await client.query("rollback");
  throw error;
} finally {
  await client.end();
}
