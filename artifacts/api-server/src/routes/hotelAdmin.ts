import { createHash, randomBytes } from "node:crypto";
import { clerkClient } from "@clerk/express";
import {
  and,
  avg,
  count,
  desc,
  eq,
  gte,
  ilike,
  inArray,
} from "drizzle-orm";
import { Router, type IRouter, type Request } from "express";
import {
  BootstrapAdminResponse,
  CreateAdminCategoryBody,
  CreateAdminCategoryResponse,
  CreateAdminProductBody,
  CreateAdminProductResponse,
  CreateAdminRoomBody,
  CreateAdminRoomResponse,
  DeleteAdminCategoryParams,
  DeleteAdminProductParams,
  DeleteAdminRoomParams,
  GetAdminCategoriesResponse,
  GetAdminDashboardResponse,
  GetAdminFeedbackQueryParams,
  GetAdminFeedbackResponse,
  GetAdminOrdersQueryParams,
  GetAdminOrdersResponse,
  GetAdminProductsResponse,
  GetAdminRequestsQueryParams,
  GetAdminRequestsResponse,
  GetAdminRoomsResponse,
  GetAdminSessionResponse,
  RegenerateRoomQrParams,
  RegenerateRoomQrResponse,
  UpdateAdminCategoryBody,
  UpdateAdminCategoryParams,
  UpdateAdminCategoryResponse,
  UpdateAdminOrderBody,
  UpdateAdminOrderParams,
  UpdateAdminOrderResponse,
  UpdateAdminProductBody,
  UpdateAdminProductParams,
  UpdateAdminProductResponse,
  UpdateAdminRequestBody,
  UpdateAdminRequestParams,
  UpdateAdminRequestResponse,
  UpdateAdminRoomBody,
  UpdateAdminRoomParams,
  UpdateAdminRoomResponse,
} from "@workspace/api-zod";
import {
  db,
  guestFeedbackTable,
  guestOrderItemsTable,
  guestOrdersTable,
  hotelAdminsTable,
  hotelRoomsTable,
  menuCategoriesTable,
  menuProductsTable,
  serviceRequestHistoryTable,
  serviceRequestsTable,
} from "@workspace/db";
import { findHotelAdmin, getSignedInUserId, requireHotelAdmin } from "../middlewares/hotelAdmin";

const router: IRouter = Router();

function hashSecret(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function createRoomQrUrl(req: Request, token: string): string {
  const host = req.get("x-forwarded-host")?.split(",")[0]?.trim() || req.get("host");
  const protocol = req.get("x-forwarded-proto")?.split(",")[0]?.trim() || req.protocol;
  const baseUrl = `${protocol}://${host}`;
  return new URL(`/?roomToken=${encodeURIComponent(token)}`, baseUrl).toString();
}

// Keep same-host images relative so they survive a domain change.
function storedImageUrl(req: Request, value: string | null | undefined): string | null {
  if (!value) return null;
  const url = new URL(value);
  return url.host === req.get("host") ? url.pathname + url.search : value;
}

function absolutizeImageUrl(req: Request, imageUrl: string | null): string | null {
  if (!imageUrl) return null;
  try {
    return new URL(imageUrl, `${req.protocol}://${req.get("host")}`).toString();
  } catch {
    return null;
  }
}

async function createRoomToken() {
  const rawToken = randomBytes(32).toString("base64url");
  return { rawToken, tokenHash: hashSecret(rawToken) };
}

/**
 * Service requests: staff can move a request forward or reassign it freely,
 * but finished items stay finished (no accidental reopen of archived work)
 * and only an assigned request can be sent back to "new" (unassign).
 */
function requestStatusCanTransition(current: string, next: string): boolean {
  if (current === next) return true;
  if (current === "completed" || current === "cancelled") return false;
  if (next === "new") return current === "assigned";
  return true;
}

function orderStatusCanTransition(current: string, next: string): boolean {
  const transitions: Record<string, string[]> = {
    new: ["accepted", "cancelled"],
    accepted: ["preparing", "cancelled"],
    preparing: ["ready", "cancelled"],
    ready: ["delivered", "cancelled"],
    delivered: [],
    cancelled: [],
  };
  return current === next || transitions[current]?.includes(next) === true;
}

async function loadOrders(filter?: { status?: string; search?: string; id?: string }) {
  const status = filter?.status?.trim();
  const search = filter?.search?.trim();
  const where = and(
    filter?.id ? eq(guestOrdersTable.id, filter.id) : undefined,
    status && status !== "all" ? eq(guestOrdersTable.status, status) : undefined,
    search
      ? ilike(hotelRoomsTable.label, `%${search}%`)
      : undefined,
  );
  const rows = await db
    .select({
      id: guestOrdersTable.id,
      roomLabel: hotelRoomsTable.label,
      status: guestOrdersTable.status,
      paymentStatus: guestOrdersTable.paymentStatus,
      totalCents: guestOrdersTable.totalCents,
      createdAt: guestOrdersTable.createdAt,
    })
    .from(guestOrdersTable)
    .innerJoin(hotelRoomsTable, eq(guestOrdersTable.roomId, hotelRoomsTable.id))
    .where(where)
    .orderBy(desc(guestOrdersTable.createdAt))
    .limit(200);

  if (rows.length === 0) return [];
  const orderIds = rows.map((row) => row.id);
  const lineItems = await db
    .select({
      orderId: guestOrderItemsTable.orderId,
      name: guestOrderItemsTable.nameSnapshot,
      quantity: guestOrderItemsTable.quantity,
      unitPriceCents: guestOrderItemsTable.unitPriceCents,
      notes: guestOrderItemsTable.notes,
    })
    .from(guestOrderItemsTable)
    .where(inArray(guestOrderItemsTable.orderId, orderIds));
  const itemsByOrder = new Map<string, typeof lineItems>();
  for (const item of lineItems) {
    const group = itemsByOrder.get(item.orderId) ?? [];
    group.push(item);
    itemsByOrder.set(item.orderId, group);
  }
  return rows.map((row) => ({
    ...row,
    createdAt: row.createdAt.toISOString(),
    items: (itemsByOrder.get(row.id) ?? []).map(({ name, quantity, unitPriceCents, notes }) => ({
      name,
      quantity,
      unitPriceCents,
      notes,
    })),
  }));
}

async function loadRequests(filter?: { status?: string; search?: string }) {
  const status = filter?.status?.trim();
  const search = filter?.search?.trim();
  const where = and(
    status && status !== "all" ? eq(serviceRequestsTable.status, status) : undefined,
    search ? ilike(hotelRoomsTable.label, `%${search}%`) : undefined,
  );
  const rows = await db
    .select({
      id: serviceRequestsTable.id,
      roomId: serviceRequestsTable.roomId,
      roomLabel: hotelRoomsTable.label,
      type: serviceRequestsTable.type,
      details: serviceRequestsTable.details,
      status: serviceRequestsTable.status,
      assignedTo: serviceRequestsTable.assignedTo,
      createdAt: serviceRequestsTable.createdAt,
    })
    .from(serviceRequestsTable)
    .innerJoin(hotelRoomsTable, eq(serviceRequestsTable.roomId, hotelRoomsTable.id))
    .where(where)
    .orderBy(desc(serviceRequestsTable.createdAt))
    .limit(200);
  if (rows.length === 0) return [];

  const historyRows = await db
    .select({
      requestId: serviceRequestHistoryTable.requestId,
      status: serviceRequestHistoryTable.status,
      assignedTo: serviceRequestHistoryTable.assignedTo,
      changedBy: serviceRequestHistoryTable.changedBy,
      createdAt: serviceRequestHistoryTable.createdAt,
    })
    .from(serviceRequestHistoryTable)
    .where(inArray(serviceRequestHistoryTable.requestId, rows.map((row) => row.id)))
    .orderBy(desc(serviceRequestHistoryTable.createdAt));
  const historyByRequest = new Map<string, typeof historyRows>();
  for (const entry of historyRows) {
    const group = historyByRequest.get(entry.requestId) ?? [];
    group.push(entry);
    historyByRequest.set(entry.requestId, group);
  }
  return rows.map(({ roomId: _roomId, createdAt, ...row }) => ({
    ...row,
    createdAt: createdAt.toISOString(),
    history: (historyByRequest.get(row.id) ?? []).map((entry) => ({
      status: entry.status,
      assignedTo: entry.assignedTo,
      changedBy: entry.changedBy,
      createdAt: entry.createdAt.toISOString(),
    })),
  }));
}

router.post("/admin/bootstrap", async (req, res): Promise<void> => {
  const userId = await getSignedInUserId(req);
  if (!userId) {
    res.status(401).json({ error: "Sign in before setting up the admin account" });
    return;
  }

  const existing = await findHotelAdmin(userId);
  if (existing) {
    res.json(
      BootstrapAdminResponse.parse({
        userId,
        email: existing.email,
        role: existing.role,
      }),
    );
    return;
  }

  const allowedEmail = process.env.SEPANTA_ADMIN_EMAIL?.trim().toLowerCase();
  if (!allowedEmail) {
    res.status(503).json({
      error: "Admin setup is not configured. Add SEPANTA_ADMIN_EMAIL in Replit Secrets, then try again.",
    });
    return;
  }

  let email: string | undefined;
  if (userId === "local-demo") {
    email = process.env.SEPANTA_ADMIN_EMAIL?.trim().toLowerCase();
  } else {
    const user = await clerkClient.users.getUser(userId);
    email =
      user.emailAddresses.find((entry) => entry.id === user.primaryEmailAddressId)?.emailAddress ??
      user.emailAddresses[0]?.emailAddress;
  }
  if (!email || email.toLowerCase() !== allowedEmail) {
    res.status(403).json({ error: "This sign-in email is not approved for first-time admin setup" });
    return;
  }

  try {
    const [admin] = await db
      .insert(hotelAdminsTable)
      .values({ clerkUserId: userId, email, role: "owner" })
      .returning();
    res.json(
      BootstrapAdminResponse.parse({
        userId,
        email: admin.email,
        role: admin.role,
      }),
    );
  } catch (error) {
    req.log.warn({ err: error }, "Initial hotel administrator setup was already claimed");
    res.status(409).json({ error: "The first hotel administrator has already been set up" });
  }
});

router.get("/admin/session", async (req, res): Promise<void> => {
  const userId = await getSignedInUserId(req);
  if (!userId) {
    res.status(401).json({ error: "Sign in to continue" });
    return;
  }
  const admin = await findHotelAdmin(userId);
  if (!admin) {
    res.status(403).json({ error: "Hotel administrator access required" });
    return;
  }
  res.json(
    GetAdminSessionResponse.parse({
      userId: admin.clerkUserId,
      email: admin.email,
      role: admin.role,
    }),
  );
});

router.use("/admin", requireHotelAdmin);

router.get("/admin/dashboard", async (_req, res): Promise<void> => {
  const now = new Date();
  const midnight = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  const [
    activeOrderRows,
    pendingRequestRows,
    activeRoomRows,
    todayOrderRows,
    ratingRows,
    recentOrders,
  ] = await Promise.all([
    db
      .select({ value: count() })
      .from(guestOrdersTable)
      .where(inArray(guestOrdersTable.status, ["new", "accepted", "preparing", "ready"])),
    db
      .select({ value: count() })
      .from(serviceRequestsTable)
      .where(inArray(serviceRequestsTable.status, ["new", "assigned", "in_progress"])),
    db
      .select({ value: count() })
      .from(hotelRoomsTable)
      .where(eq(hotelRoomsTable.active, true)),
    db
      .select({ value: count() })
      .from(guestOrdersTable)
      .where(gte(guestOrdersTable.createdAt, midnight)),
    db
      .select({
        hotel: avg(guestFeedbackTable.hotelRating),
        restaurant: avg(guestFeedbackTable.restaurantRating),
        cleanliness: avg(guestFeedbackTable.cleanlinessRating),
        staff: avg(guestFeedbackTable.staffRating),
      })
      .from(guestFeedbackTable),
    loadOrders().then((orders) => orders.slice(0, 5)),
  ]);
  const [[allOrders], [newOrders], [allFeedback]] = await Promise.all([
    db.select({ value: count() }).from(guestOrdersTable),
    db.select({ value: count() }).from(guestOrdersTable).where(eq(guestOrdersTable.status, "new")),
    db.select({ value: count() }).from(guestFeedbackTable),
  ]);
  const ratingValues = ratingRows[0];
  const ratingNumbers = [
    ratingValues?.hotel,
    ratingValues?.restaurant,
    ratingValues?.cleanliness,
    ratingValues?.staff,
  ]
    .filter((value): value is string => value !== null && value !== undefined)
    .map(Number);
  const averageRating =
    ratingNumbers.length === 0
      ? 0
      : ratingNumbers.reduce((sum, value) => sum + value, 0) / ratingNumbers.length;

  res.json(
    GetAdminDashboardResponse.parse({
      activeOrders: Number(activeOrderRows[0]?.value ?? 0),
      pendingRequests: Number(pendingRequestRows[0]?.value ?? 0),
      activeRooms: Number(activeRoomRows[0]?.value ?? 0),
      averageRating: Number(averageRating.toFixed(1)),
      todayOrders: Number(todayOrderRows[0]?.value ?? 0),
      recentOrders,
      totalOrders: allOrders.value,
      newOrders: newOrders.value,
      totalFeedback: allFeedback.value,
    }),
  );
});

router.get("/admin/orders", async (req, res): Promise<void> => {
  const query = GetAdminOrdersQueryParams.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: "Order filters are invalid" });
    return;
  }
  const orders = await loadOrders(query.data);
  res.json(GetAdminOrdersResponse.parse(orders));
});

router.patch("/admin/orders/:id", async (req, res): Promise<void> => {
  const params = UpdateAdminOrderParams.safeParse(req.params);
  const body = UpdateAdminOrderBody.safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({ error: "Order update is invalid" });
    return;
  }
  const [current] = await db
    .select()
    .from(guestOrdersTable)
    .where(eq(guestOrdersTable.id, params.data.id))
    .limit(1);
  if (!current) {
    res.status(404).json({ error: "Order not found" });
    return;
  }
  if (!orderStatusCanTransition(current.status, body.data.status)) {
    res.status(409).json({ error: `Order cannot move from ${current.status} to ${body.data.status}` });
    return;
  }
  await db
    .update(guestOrdersTable)
    .set({ status: body.data.status, updatedAt: new Date() })
    .where(eq(guestOrdersTable.id, current.id));
  const [updated] = await loadOrders({ id: current.id });
  if (!updated) {
    res.status(404).json({ error: "Order not found" });
    return;
  }
  res.json(UpdateAdminOrderResponse.parse(updated));
});

router.get("/admin/requests", async (req, res): Promise<void> => {
  const query = GetAdminRequestsQueryParams.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: "Request filters are invalid" });
    return;
  }
  res.json(GetAdminRequestsResponse.parse(await loadRequests(query.data)));
});

router.patch("/admin/requests/:id", async (req, res): Promise<void> => {
  const params = UpdateAdminRequestParams.safeParse(req.params);
  const body = UpdateAdminRequestBody.safeParse(req.body);
  if (!params.success || !body.success || Object.keys(body.data).length === 0) {
    res.status(400).json({ error: "Request update is invalid" });
    return;
  }
  const [current] = await db
    .select()
    .from(serviceRequestsTable)
    .where(eq(serviceRequestsTable.id, params.data.id))
    .limit(1);
  if (!current) {
    res.status(404).json({ error: "Service request not found" });
    return;
  }
  const nextStatus = body.data.status ?? current.status;
  if (!requestStatusCanTransition(current.status, nextStatus)) {
    res.status(409).json({
      error: `Request cannot move from ${current.status} to ${nextStatus}`,
    });
    return;
  }
  const nextAssignee =
    "assignedTo" in body.data ? body.data.assignedTo?.trim() || null : current.assignedTo;
  const changed =
    nextStatus !== current.status || nextAssignee !== current.assignedTo;
  await db.transaction(async (tx) => {
    await tx
      .update(serviceRequestsTable)
      .set({
        status: nextStatus,
        assignedTo: nextAssignee,
        updatedAt: new Date(),
      })
      .where(eq(serviceRequestsTable.id, current.id));
    if (changed) {
      await tx.insert(serviceRequestHistoryTable).values({
        requestId: current.id,
        status: nextStatus,
        assignedTo: nextAssignee,
        changedBy: req.hotelAdmin?.email ?? "Hotel staff",
      });
    }
  });
  const [updated] = await loadRequests().then((items) =>
    items.filter((item) => item.id === current.id),
  );
  if (!updated) {
    res.status(404).json({ error: "Service request not found" });
    return;
  }
  res.json(UpdateAdminRequestResponse.parse(updated));
});

router.get("/admin/feedback", async (req, res): Promise<void> => {
  const query = GetAdminFeedbackQueryParams.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: "Feedback filter is invalid" });
    return;
  }
  const [ratingRows, feedbackRows] = await Promise.all([
    db
      .select({
        hotel: avg(guestFeedbackTable.hotelRating),
        restaurant: avg(guestFeedbackTable.restaurantRating),
        cleanliness: avg(guestFeedbackTable.cleanlinessRating),
        staff: avg(guestFeedbackTable.staffRating),
      })
      .from(guestFeedbackTable),
    db
      .select({
        id: guestFeedbackTable.id,
        roomLabel: hotelRoomsTable.label,
        hotelRating: guestFeedbackTable.hotelRating,
        restaurantRating: guestFeedbackTable.restaurantRating,
        cleanlinessRating: guestFeedbackTable.cleanlinessRating,
        staffRating: guestFeedbackTable.staffRating,
        comment: guestFeedbackTable.comment,
        anonymous: guestFeedbackTable.anonymous,
        createdAt: guestFeedbackTable.createdAt,
      })
      .from(guestFeedbackTable)
      .innerJoin(hotelRoomsTable, eq(guestFeedbackTable.roomId, hotelRoomsTable.id))
      .where(
        query.data.rating
          ? eq(guestFeedbackTable.hotelRating, query.data.rating)
          : undefined,
      )
      .orderBy(desc(guestFeedbackTable.createdAt))
      .limit(200),
  ]);
  const averages = ratingRows[0];
  res.json(
    GetAdminFeedbackResponse.parse({
      averageHotel: Number(averages?.hotel ?? 0),
      averageRestaurant: Number(averages?.restaurant ?? 0),
      averageCleanliness: Number(averages?.cleanliness ?? 0),
      averageStaff: Number(averages?.staff ?? 0),
      items: feedbackRows.map((item) => ({
        ...item,
        roomLabel: item.anonymous ? "" : item.roomLabel,
        createdAt: item.createdAt.toISOString(),
      })),
    }),
  );
});

router.get("/admin/categories", async (_req, res): Promise<void> => {
  const categories = await db
    .select()
    .from(menuCategoriesTable)
    .orderBy(menuCategoriesTable.sortOrder);
  res.json(
    GetAdminCategoriesResponse.parse(
      categories.map(({ id, name, sortOrder }) => ({ id, name, sortOrder })),
    ),
  );
});

router.post("/admin/categories", async (req, res): Promise<void> => {
  const body = CreateAdminCategoryBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "Category details are invalid" });
    return;
  }
  const [category] = await db
    .insert(menuCategoriesTable)
    .values(body.data)
    .returning();
  res.status(201).json(CreateAdminCategoryResponse.parse(category));
});

router.patch("/admin/categories/:id", async (req, res): Promise<void> => {
  const params = UpdateAdminCategoryParams.safeParse(req.params);
  const body = UpdateAdminCategoryBody.safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({ error: "Category update is invalid" });
    return;
  }
  const [category] = await db
    .update(menuCategoriesTable)
    .set(body.data)
    .where(eq(menuCategoriesTable.id, params.data.id))
    .returning();
  if (!category) {
    res.status(404).json({ error: "Category not found" });
    return;
  }
  res.json(UpdateAdminCategoryResponse.parse(category));
});

router.delete("/admin/categories/:id", async (req, res): Promise<void> => {
  const params = DeleteAdminCategoryParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "Category ID is invalid" });
    return;
  }
  try {
    const deleted = await db
      .delete(menuCategoriesTable)
      .where(eq(menuCategoriesTable.id, params.data.id))
      .returning({ id: menuCategoriesTable.id });
    if (deleted.length === 0) {
      res.status(404).json({ error: "Category not found" });
      return;
    }
    res.sendStatus(204);
  } catch {
    res.status(409).json({ error: "Move or remove this category's products first" });
  }
});

router.get("/admin/products", async (req, res): Promise<void> => {
  const products = await db.select().from(menuProductsTable);
  res.json(
    GetAdminProductsResponse.parse(
      products.map((product) => ({
        ...product,
        imageUrl: absolutizeImageUrl(req, product.imageUrl),
      })),
    ),
  );
});

router.post("/admin/products", async (req, res): Promise<void> => {
  const body = CreateAdminProductBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "Product details are invalid" });
    return;
  }
  const [category] = await db
    .select({ id: menuCategoriesTable.id })
    .from(menuCategoriesTable)
    .where(eq(menuCategoriesTable.id, body.data.categoryId))
    .limit(1);
  if (!category) {
    res.status(400).json({ error: "Choose an existing menu category" });
    return;
  }
  const [product] = await db
    .insert(menuProductsTable)
    .values({ ...body.data, imageUrl: storedImageUrl(req, body.data.imageUrl) })
    .returning();
  res.status(201).json(CreateAdminProductResponse.parse({ ...product, imageUrl: absolutizeImageUrl(req, product.imageUrl) }));
});

router.patch("/admin/products/:id", async (req, res): Promise<void> => {
  const params = UpdateAdminProductParams.safeParse(req.params);
  const body = UpdateAdminProductBody.safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({ error: "Product update is invalid" });
    return;
  }
  const [category] = await db
    .select({ id: menuCategoriesTable.id })
    .from(menuCategoriesTable)
    .where(eq(menuCategoriesTable.id, body.data.categoryId))
    .limit(1);
  if (!category) {
    res.status(400).json({ error: "Choose an existing menu category" });
    return;
  }
  const [product] = await db
    .update(menuProductsTable)
    .set({ ...body.data, imageUrl: storedImageUrl(req, body.data.imageUrl) })
    .where(eq(menuProductsTable.id, params.data.id))
    .returning();
  if (!product) {
    res.status(404).json({ error: "Product not found" });
    return;
  }
  res.json(UpdateAdminProductResponse.parse({ ...product, imageUrl: absolutizeImageUrl(req, product.imageUrl) }));
});

router.delete("/admin/products/:id", async (req, res): Promise<void> => {
  const params = DeleteAdminProductParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "Product ID is invalid" });
    return;
  }
  const deleted = await db
    .delete(menuProductsTable)
    .where(eq(menuProductsTable.id, params.data.id))
    .returning({ id: menuProductsTable.id });
  if (deleted.length === 0) {
    res.status(404).json({ error: "Product not found" });
    return;
  }
  res.sendStatus(204);
});

router.get("/admin/rooms", async (_req, res): Promise<void> => {
  const rooms = await db
    .select({
      id: hotelRoomsTable.id,
      label: hotelRoomsTable.label,
      active: hotelRoomsTable.active,
    })
    .from(hotelRoomsTable)
    .orderBy(hotelRoomsTable.label);
  res.json(GetAdminRoomsResponse.parse(rooms));
});

router.post("/admin/rooms", async (req, res): Promise<void> => {
  const body = CreateAdminRoomBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "Room details are invalid" });
    return;
  }
  const label = body.data.label.trim();
  if (!label) {
    res.status(400).json({ error: "Room label is required" });
    return;
  }
  const token = await createRoomToken();
  try {
    const [room] = await db
      .insert(hotelRoomsTable)
      .values({
        label,
        active: body.data.active,
        tokenHash: token.tokenHash,
      })
      .returning({
        id: hotelRoomsTable.id,
        label: hotelRoomsTable.label,
        active: hotelRoomsTable.active,
      });
    res.status(201).json(
      CreateAdminRoomResponse.parse({
        room,
        qrUrl: createRoomQrUrl(req, token.rawToken),
      }),
    );
  } catch {
    res.status(409).json({ error: "A room with that label already exists" });
  }
});

router.patch("/admin/rooms/:id", async (req, res): Promise<void> => {
  const params = UpdateAdminRoomParams.safeParse(req.params);
  const body = UpdateAdminRoomBody.safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({ error: "Room update is invalid" });
    return;
  }
  if (!body.data.label.trim()) {
    res.status(400).json({ error: "Room label is required" });
    return;
  }
  const [current] = await db
    .select()
    .from(hotelRoomsTable)
    .where(eq(hotelRoomsTable.id, params.data.id))
    .limit(1);
  if (!current) {
    res.status(404).json({ error: "Room not found" });
    return;
  }
  // Per policy (option A): pausing a room must NOT rotate its token — the
  // printed QR card keeps working again once the room is reactivated. Only
  // an explicit "regenerate QR" call revokes the current token.
  try {
    const [room] = await db
      .update(hotelRoomsTable)
      .set({ label: body.data.label.trim(), active: body.data.active })
      .where(eq(hotelRoomsTable.id, current.id))
      .returning({
        id: hotelRoomsTable.id,
        label: hotelRoomsTable.label,
        active: hotelRoomsTable.active,
      });
    res.json(UpdateAdminRoomResponse.parse(room));
  } catch {
    res.status(409).json({ error: "A room with that label already exists" });
  }
});

router.delete("/admin/rooms/:id", async (req, res): Promise<void> => {
  const params = DeleteAdminRoomParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "Room ID is invalid" });
    return;
  }
  const [room] = await db
    .select({ id: hotelRoomsTable.id })
    .from(hotelRoomsTable)
    .where(eq(hotelRoomsTable.id, params.data.id))
    .limit(1);
  if (!room) {
    res.status(404).json({ error: "Room not found" });
    return;
  }
  await db
    .update(hotelRoomsTable)
    .set({ active: false, tokenHash: hashSecret(randomBytes(32).toString("base64url")) })
    .where(eq(hotelRoomsTable.id, params.data.id));
  res.sendStatus(204);
});

router.post("/admin/rooms/:id/regenerate-qr", async (req, res): Promise<void> => {
  const params = RegenerateRoomQrParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "Room ID is invalid" });
    return;
  }
  const token = await createRoomToken();
  const [room] = await db
    .update(hotelRoomsTable)
    .set({ tokenHash: token.tokenHash, active: true })
    .where(eq(hotelRoomsTable.id, params.data.id))
    .returning({
      id: hotelRoomsTable.id,
      label: hotelRoomsTable.label,
      active: hotelRoomsTable.active,
    });
  if (!room) {
    res.status(404).json({ error: "Room not found" });
    return;
  }
  res.json(
    RegenerateRoomQrResponse.parse({
      room,
      qrUrl: createRoomQrUrl(req, token.rawToken),
    }),
  );
});

export default router;
