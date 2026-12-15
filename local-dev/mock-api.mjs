/**
 * Local demo API for Sepanta Room (no PostgreSQL / Clerk required).
 * Implements the same contract as lib/api-spec/openapi.yaml with in-memory
 * demo data, so the redesigned UI can be previewed end-to-end.
 *
 *   node local-dev/mock-api.mjs   # listens on :5000, vite proxies /api here
 */
import http from "node:http";
import crypto from "node:crypto";

const PORT = Number(process.env.MOCK_API_PORT ?? 5000);

const uuid = () => crypto.randomUUID();
const now = (minutesAgo = 0) => new Date(Date.now() - minutesAgo * 60_000).toISOString();
const TOKEN = crypto.randomBytes(24).toString("hex"); // 48 chars ≥ 40
const TRACK = crypto.randomBytes(24).toString("hex");

// ── demo data ────────────────────────────────────────────────────────────────
const categories = [
  { id: uuid(), name: { fa: "DEMO · صبحانه", en: "DEMO · Breakfast", ar: "DEMO · فطور" }, sortOrder: 1 },
  { id: uuid(), name: { fa: "DEMO · غذای اصلی", en: "DEMO · Main courses", ar: "DEMO · الأطباق الرئيسية" }, sortOrder: 2 },
  { id: uuid(), name: { fa: "DEMO · نوشیدنی", en: "DEMO · Drinks", ar: "DEMO · المشروبات" }, sortOrder: 3 },
  { id: uuid(), name: { fa: "DEMO · دسر", en: "DEMO · Dessert", ar: "DEMO · الحلويات" }, sortOrder: 4 },
];
const img = (f) => `/menu/${f}`;
const products = [
  { id: uuid(), categoryId: categories[0].id, name: { fa: "صبحانه ایرانی", en: "Persian breakfast", ar: "فطور إيراني" }, description: { fa: "نان تازه، پنیر، عسل، کره محلی و چای", en: "Fresh bread, cheese, honey, butter and tea", ar: "خبز طازج وجبن وعسل وشاي" }, priceCents: 285000, available: true, imageUrl: img("sepanta-breakfast.jpg") },
  { id: uuid(), categoryId: categories[0].id, name: { fa: "املت اسفناج", en: "Spinach omelette", ar: "أومليت بالسبانخ" }, description: { fa: "با سس گوجه خانگی و نان تست", en: "With homemade tomato sauce and toast", ar: "مع صلصال الطماطم وخبز محمص" }, priceCents: 195000, available: true, imageUrl: null },
  { id: uuid(), categoryId: categories[0].id, name: { fa: "پنکیک عسل و موز", en: "Honey banana pancakes", ar: "بان كيك بالعسل والموز" }, description: { fa: "سه لایه پنکیک با عسل طبیعی", en: "Three layers with natural honey", ar: "ثلاث طبقات مع عسل طبيعي" }, priceCents: 220000, available: false, imageUrl: null },
  { id: uuid(), categoryId: categories[1].id, name: { fa: "کباب برگ سپنتا", en: "Sepanta barg kebab", ar: "كباب برگ سبنتا" }, description: { fa: "راسته گوسفندی، زعفران، برنج ایرانی", en: "Lamb strip, saffron, Iranian rice", ar: "لحم الغنم وزعفران وأرز إيراني" }, priceCents: 890000, available: true, imageUrl: img("sepanta-kebab.jpg") },
  { id: uuid(), categoryId: categories[1].id, name: { fa: "قورمه سبزی", en: "Ghormeh sabzi", ar: "قورمة سبزي" }, description: { fa: "خورش سنتی با سبزی تازه و لیمو عمانی", en: "Traditional herb stew with dried lime", ar: "خوارق تقليدي بالأعشاب والليمون" }, priceCents: 640000, available: true, imageUrl: null },
  { id: uuid(), categoryId: categories[1].id, name: { fa: "مرغ سوخاری کرپی", en: "Crispy chicken", ar: "دجاج مقرمش" }, description: { fa: "سینه مرغ، سس مخصوص، سیب‌زمینی", en: "Chicken breast, special sauce, fries", ar: "صدر دجاج وصلصال خاص وبطاطس" }, priceCents: 520000, available: true, imageUrl: null },
  { id: uuid(), categoryId: categories[2].id, name: { fa: "دمنوش بهار نارنج", en: "Orange blossom tea", ar: "شاي زهر البرتقال" }, description: { fa: "دمنوش گیاهی آرام‌بخش", en: "Calming herbal infusion", ar: "منقوع أعشاب مهدئ" }, priceCents: 95000, available: true, imageUrl: null },
  { id: uuid(), categoryId: categories[2].id, name: { fa: "اسپرسو دولچه", en: "Dolce espresso", ar: "إسبريسو دولتشي" }, description: { fa: "قهوه ۱۰۰٪ عربیکا", en: "100% arabica coffee", ar: "قهوة أرابيكا ١٠٠٪" }, priceCents: 120000, available: true, imageUrl: null },
  { id: uuid(), categoryId: categories[3].id, name: { fa: "باقلوا زعفرانی", en: "Saffron baklava", ar: "بقلاوة بالزعفران" }, description: { fa: "با گردو و عسل، دست‌ساز", en: "Handmade with walnut and honey", ar: "مصنوع يدوياً بالجوز والعسل" }, priceCents: 180000, available: true, imageUrl: img("sepanta-dessert.jpg") },
  { id: uuid(), categoryId: categories[3].id, name: { fa: "شیرینی زبان گنجشکی", en: "Pastries with cream", ar: "حلوى بالكريمة" }, description: { fa: "با کرم وانیلی", en: "With vanilla cream", ar: "مع كريمة الفانيلا" }, priceCents: 145000, available: true, imageUrl: null },
];

const rooms = [
  { id: uuid(), label: "DEMO · Room 101", active: true },
  { id: uuid(), label: "DEMO · Room 102", active: true },
  { id: uuid(), label: "DEMO · Room 204", active: true },
  { id: uuid(), label: "DEMO · Suite 305", active: true },
  { id: uuid(), label: "DEMO · Room 407", active: false },
];

const orders = [
  { id: uuid(), roomLabel: "Room 101", status: "preparing", paymentStatus: "charged_to_room", totalCents: 1085000, createdAt: now(9), items: [{ name: { fa: "کباب برگ سپنتا", en: "Sepanta barg kebab", ar: "كباب برگ" }, quantity: 1, unitPriceCents: 890000, notes: null }, { name: { fa: "دمنوش بهار نارنج", en: "Orange blossom tea", ar: "شاي" }, quantity: 2, unitPriceCents: 95000, notes: null }] },
  { id: uuid(), roomLabel: "Room 204", status: "new", paymentStatus: "charged_to_room", totalCents: 560000, createdAt: now(4), items: [{ name: { fa: "مرغ سوخاری کرپی", en: "Crispy chicken", ar: "دجاج مقرمش" }, quantity: 1, unitPriceCents: 520000, notes: "بدون پیاز" }] },
  { id: uuid(), roomLabel: "Suite 305", status: "ready", paymentStatus: "charged_to_room", totalCents: 470000, createdAt: now(31), items: [{ name: { fa: "املت اسفناج", en: "Spinach omelette", ar: "أومليت" }, quantity: 2, unitPriceCents: 195000, notes: null }] },
  { id: uuid(), roomLabel: "Room 102", status: "delivered", paymentStatus: "charged_to_room", totalCents: 1010000, createdAt: now(95), items: [{ name: { fa: "صبحانه ایرانی", en: "Persian breakfast", ar: "فطور" }, quantity: 2, unitPriceCents: 285000, notes: null }, { name: { fa: "اسپرسو دولچه", en: "Dolce espresso", ar: "إسبريسو" }, quantity: 2, unitPriceCents: 120000, notes: null }, { name: { fa: "باقلوا زعفرانی", en: "Saffron baklava", ar: "بقلاوة" }, quantity: 2, unitPriceCents: 180000, notes: null }] },
  { id: uuid(), roomLabel: "Room 101", status: "delivered", paymentStatus: "charged_to_room", totalCents: 640000, createdAt: now(200), items: [{ name: { fa: "قورمه سبزی", en: "Ghormeh sabzi", ar: "قورمة" }, quantity: 1, unitPriceCents: 640000, notes: null }] },
  { id: uuid(), roomLabel: "Room 204", status: "cancelled", paymentStatus: "void", totalCents: 220000, createdAt: now(320), items: [{ name: { fa: "پنکیک عسل و موز", en: "Honey banana pancakes", ar: "بان كيك" }, quantity: 1, unitPriceCents: 220000, notes: null }] },
];

const requests = [
  { id: uuid(), roomLabel: "Room 101", type: "towels", details: "دو ست حوله تمیز لطفاً", status: "new", assignedTo: null, createdAt: now(6), history: [{ status: "new", assignedTo: null, changedBy: "guest", createdAt: now(6) }] },
  { id: uuid(), roomLabel: "Suite 305", type: "maintenance", details: "کولر اتاق صدای عجیب می‌دهد", status: "in_progress", assignedTo: "Karim", createdAt: now(55), history: [{ status: "new", assignedTo: null, changedBy: "guest", createdAt: now(55) }, { status: "in_progress", assignedTo: "Karim", changedBy: "owner", createdAt: now(40) }] },
  { id: uuid(), roomLabel: "Room 204", type: "housekeeping", details: null, status: "completed", assignedTo: "Sara", createdAt: now(150), history: [{ status: "new", assignedTo: null, changedBy: "guest", createdAt: now(150) }, { status: "completed", assignedTo: "Sara", changedBy: "owner", createdAt: now(90) }] },
  { id: uuid(), roomLabel: "Room 102", type: "pillows", details: "دو بالش اضافه", status: "assigned", assignedTo: "Sara", createdAt: now(20), history: [{ status: "new", assignedTo: null, changedBy: "guest", createdAt: now(20) }, { status: "assigned", assignedTo: "Sara", changedBy: "owner", createdAt: now(12) }] },
];

const feedback = [
  { id: uuid(), roomLabel: "Room 101", hotelRating: 5, restaurantRating: 5, cleanlinessRating: 4, staffRating: 5, comment: "همه‌چیز عالی بود، مخصوصاً کباب!", anonymous: false, createdAt: now(30) },
  { id: uuid(), roomLabel: "Room 204", hotelRating: 4, restaurantRating: 4, cleanlinessRating: 5, staffRating: 4, comment: null, anonymous: true, createdAt: now(140) },
  { id: uuid(), roomLabel: "Suite 305", hotelRating: 5, restaurantRating: 4, cleanlinessRating: 5, staffRating: 5, comment: "The suite was spotless, thank you!", anonymous: false, createdAt: now(400) },
];

// ── helpers ──────────────────────────────────────────────────────────────────
const avg = (key) => feedback.length ? Math.round((feedback.reduce((s, f) => s + f[key], 0) / feedback.length) * 10) / 10 : 0;
const json = (res, code, body) => {
  const data = JSON.stringify(body);
  res.writeHead(code, { "content-type": "application/json; charset=utf-8", "content-length": Buffer.byteLength(data), "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" });
  res.end(data);
};
const readBody = (req) => new Promise((resolve) => { let raw = ""; req.on("data", (c) => (raw += c)); req.on("end", () => { try { resolve(raw ? JSON.parse(raw) : {}); } catch { resolve({}); } }); });

const active = orders.filter((o) => !["delivered", "cancelled"].includes(o.status)).length;
const dashboard = () => ({
  activeOrders: active,
  pendingRequests: requests.filter((r) => r.status === "new").length,
  activeRooms: rooms.filter((r) => r.active).length,
  averageRating: avg("hotelRating"),
  todayOrders: orders.filter((o) => Date.now() - new Date(o.createdAt).getTime() < 12 * 3600_000).length,
  totalOrders: orders.length,
  newOrders: orders.filter((o) => o.status === "new").length,
  totalFeedback: feedback.length,
  recentOrders: orders.slice(0, 4),
});

// ── router ───────────────────────────────────────────────────────────────────
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const p = url.pathname.replace(/^\/api/, "") || "/";
  const m = req.method;
  const seg = p.split("/").filter(Boolean);

  if (m === "OPTIONS") return json(res, 204, {});
  console.log(`${new Date().toISOString()} ${m} ${p}`);

  // health
  if (p === "/healthz") return json(res, 200, { status: "ok" });

  // ── guest ──
  if (p === "/guest/room") {
    if (!url.searchParams.get("token") || url.searchParams.get("token").length < 40) return json(res, 404, { error: "Invalid room token" });
    return json(res, 200, { label: "Room 101" });
  }
  if (p === "/menu") return json(res, 200, { categories, products });
  if (p === "/orders" && m === "POST") {
    const body = await readBody(req);
    const total = (body.items || []).reduce((s, it) => s + it.quantity * (products.find((x) => x.id === it.productId)?.priceCents || 0), 0);
    const order = { id: uuid(), roomLabel: "Room 101", status: "new", paymentStatus: "charged_to_room", totalCents: total, createdAt: now(0), items: (body.items || []).map((it) => { const prod = products.find((x) => x.id === it.productId); return { name: prod?.name ?? { fa: "", en: "", ar: "" }, quantity: it.quantity, unitPriceCents: prod?.priceCents ?? 0, notes: it.notes ?? null }; }) };
    orders.unshift(order);
    return json(res, 201, { id: order.id, trackingToken: TRACK, totalCents: total, status: "new", paymentStatus: "charged_to_room" });
  }
  if (seg[0] === "guest" && seg[1] === "orders" && seg[2]) {
    const o = orders.find((x) => !["cancelled"].includes(x.status)) || orders[0];
    return json(res, 200, { status: o.status, paymentStatus: o.paymentStatus, totalCents: o.totalCents, createdAt: o.createdAt });
  }
  if (p === "/service-requests" && m === "POST") {
    const body = await readBody(req);
    const r = { id: uuid(), roomLabel: "Room 101", type: body.type || "housekeeping", details: body.details ?? null, status: "new", assignedTo: null, createdAt: now(0), history: [{ status: "new", assignedTo: null, changedBy: "guest", createdAt: now(0) }] };
    requests.unshift(r);
    return json(res, 201, r);
  }
  if (p === "/feedback" && m === "POST") {
    const body = await readBody(req);
    const f = { id: uuid(), roomLabel: "Room 101", hotelRating: body.hotelRating, restaurantRating: body.restaurantRating, cleanlinessRating: body.cleanlinessRating, staffRating: body.staffRating, comment: body.comment ?? null, anonymous: !!body.anonymous, createdAt: now(0) };
    feedback.unshift(f);
    return json(res, 201, f);
  }

  // ── admin ──
  if (p === "/admin/session") return json(res, 200, { userId: "demo-user", email: "demo@sepanta hotel.test".replace(" ", ""), role: "owner" });
  if (p === "/admin/bootstrap" && m === "POST") return json(res, 200, { userId: "demo-user", email: "demo@sepanta-hotel.test", role: "owner" });
  if (p === "/admin/dashboard") return json(res, 200, dashboard());
  if (p === "/admin/orders") {
    let list = [...orders];
    const status = url.searchParams.get("status"), search = url.searchParams.get("search")?.toLowerCase();
    if (status) list = list.filter((o) => o.status === status);
    if (search) list = list.filter((o) => o.roomLabel.toLowerCase().includes(search) || o.id.includes(search));
    return json(res, 200, list);
  }
  if (seg[0] === "admin" && seg[1] === "orders" && seg[2] && m === "PATCH") {
    const body = await readBody(req);
    const o = orders.find((x) => x.id === seg[2]);
    if (!o) return json(res, 404, { error: "Not found" });
    if (body.status) o.status = body.status;
    return json(res, 200, o);
  }
  if (p === "/admin/requests") {
    let list = [...requests];
    const status = url.searchParams.get("status"), search = url.searchParams.get("search")?.toLowerCase();
    if (status) list = list.filter((r) => r.status === status);
    if (search) list = list.filter((r) => r.roomLabel.toLowerCase().includes(search) || (r.details || "").includes(search));
    return json(res, 200, list);
  }
  if (seg[0] === "admin" && seg[1] === "requests" && seg[2] && m === "PATCH") {
    const body = await readBody(req);
    const r = requests.find((x) => x.id === seg[2]);
    if (!r) return json(res, 404, { error: "Not found" });
    if (body.status) { r.status = body.status; r.history.push({ status: body.status, assignedTo: body.assignedTo ?? r.assignedTo, changedBy: "owner", createdAt: now(0) }); }
    if (body.assignedTo !== undefined) r.assignedTo = body.assignedTo;
    return json(res, 200, r);
  }
  if (p === "/admin/feedback") {
    const rating = url.searchParams.get("rating");
    const items = rating ? feedback.filter((f) => f.hotelRating === Number(rating)) : feedback;
    return json(res, 200, { averageHotel: avg("hotelRating"), averageRestaurant: avg("restaurantRating"), averageCleanliness: avg("cleanlinessRating"), averageStaff: avg("staffRating"), items });
  }
  if (p === "/admin/categories" && m === "GET") return json(res, 200, categories);
  if (p === "/admin/categories" && m === "POST") {
    const body = await readBody(req);
    const c = { id: uuid(), name: body.name, sortOrder: body.sortOrder ?? categories.length + 1 };
    categories.push(c);
    return json(res, 201, c);
  }
  if (seg[0] === "admin" && seg[1] === "categories" && seg[2]) {
    const c = categories.find((x) => x.id === seg[2]);
    if (!c) return json(res, 404, { error: "Not found" });
    if (m === "PATCH") { const body = await readBody(req); if (body.name) c.name = body.name; if (body.sortOrder !== undefined) c.sortOrder = body.sortOrder; return json(res, 200, c); }
    if (m === "DELETE") { categories.splice(categories.indexOf(c), 1); return json(res, 204, {}); }
  }
  if (p === "/admin/products" && m === "GET") return json(res, 200, products);
  if (p === "/admin/products" && m === "POST") {
    const body = await readBody(req);
    const prod = { id: uuid(), categoryId: body.categoryId, name: body.name, description: body.description ?? { fa: "", en: "", ar: "" }, priceCents: body.priceCents ?? 0, available: body.available ?? true, imageUrl: body.imageUrl ?? null };
    products.push(prod);
    return json(res, 201, prod);
  }
  if (seg[0] === "admin" && seg[1] === "products" && seg[2]) {
    const prod = products.find((x) => x.id === seg[2]);
    if (!prod) return json(res, 404, { error: "Not found" });
    if (m === "PATCH") { const body = await readBody(req); Object.assign(prod, { ...body, id: prod.id }); return json(res, 200, prod); }
    if (m === "DELETE") { products.splice(products.indexOf(prod), 1); return json(res, 204, {}); }
  }
  if (p === "/admin/rooms" && m === "GET") return json(res, 200, rooms);
  if (p === "/admin/rooms" && m === "POST") {
    const body = await readBody(req);
    const room = { id: uuid(), label: body.label || "Room", active: body.active ?? true };
    rooms.push(room);
    return json(res, 201, { room, qrUrl: `/?roomToken=${TOKEN}` });
  }
  if (seg[0] === "admin" && seg[1] === "rooms" && seg[2]) {
    const room = rooms.find((x) => x.id === seg[2]);
    if (!room) return json(res, 404, { error: "Not found" });
    if (seg[3] === "regenerate-qr" && m === "POST") return json(res, 200, { room, qrUrl: `/?roomToken=${crypto.randomBytes(24).toString("hex")}` });
    if (m === "PATCH") { const body = await readBody(req); if (body.label !== undefined) room.label = body.label; if (body.active !== undefined) room.active = body.active; return json(res, 200, room); }
    if (m === "DELETE") { rooms.splice(rooms.indexOf(room), 1); return json(res, 204, {}); }
  }
  if (p === "/storage/uploads/request-url" && m === "POST") {
    return json(res, 200, { uploadURL: "http://127.0.0.1:5000/api/mock-upload", objectPath: `/objects/uploads/${uuid()}.jpg` });
  }

  return json(res, 404, { error: `No mock for ${m} ${p}` });
});

server.listen(PORT, "127.0.0.1", () => console.log(`Mock API ready on http://127.0.0.1:${PORT} (demo roomToken: ${TOKEN})`));
