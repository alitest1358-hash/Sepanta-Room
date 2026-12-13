import { createHash, randomBytes } from "node:crypto";
import { and, eq, gte, inArray } from "drizzle-orm";
import { Router, type IRouter, type RequestHandler } from "express";
import {
  CreateServiceRequestBody,
  CreateServiceRequestResponse,
  GetGuestOrderParams,
  GetGuestOrderResponse,
  GetGuestRoomQueryParams,
  GetGuestRoomResponse,
  GetMenuResponse,
  PlaceOrderBody,
  PlaceOrderResponse,
  SubmitFeedbackBody,
  SubmitFeedbackResponse,
} from "@workspace/api-zod";
import { rateLimit } from "../lib/rateLimit";
import {
  db,
  guestFeedbackTable,
  guestOrderItemsTable,
  guestOrdersTable,
  hotelRoomsTable,
  menuCategoriesTable,
  menuProductsTable,
  serviceRequestHistoryTable,
  serviceRequestsTable,
} from "@workspace/db";

const router: IRouter = Router();

/**
 * Guest write endpoints are unauthenticated by design (the room QR token is the
 * credential), so they are the easiest thing for a malicious guest to spam.
 *
 * Every guest in the hotel shares one NAT IP (the hotel Wi-Fi), so strict
 * limits are keyed per room token and a generous per-IP cap catches floods
 * from a single device. Tokens are hashed before they are used as map keys.
 */
function roomKey(req: { body?: { roomToken?: unknown } }): string {
  const token = typeof req.body?.roomToken === "string" ? req.body.roomToken : "";
  return token ? `room:${hashSecret(token).slice(0, 24)}` : "room:anonymous";
}

const orderLimiter: RequestHandler[] = [
  rateLimit({ name: "orders-room", windowMs: 10 * 60_000, max: 10, keyOf: roomKey }),
  rateLimit({ name: "orders-ip", windowMs: 10 * 60_000, max: 120 }),
];

const serviceRequestLimiter: RequestHandler[] = [
  rateLimit({ name: "requests-room", windowMs: 10 * 60_000, max: 8, keyOf: roomKey }),
  rateLimit({ name: "requests-ip", windowMs: 10 * 60_000, max: 80 }),
];

const feedbackLimiter: RequestHandler[] = [
  rateLimit({ name: "feedback-room", windowMs: 60 * 60_000, max: 3, keyOf: roomKey }),
  rateLimit({ name: "feedback-ip", windowMs: 60 * 60_000, max: 60 }),
];

const trackingLimiter = rateLimit({
  name: "order-tracking",
  windowMs: 5 * 60_000,
  max: 60,
});
const roomLookupLimiter = rateLimit({
  name: "room-lookup",
  windowMs: 5 * 60_000,
  max: 120,
});

function hashSecret(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/** An identical order from the same room inside this window is a double-tap. */
const DUPLICATE_ORDER_WINDOW_MS = 45_000;

function sameItemsSignature(
  incoming: Array<{ productId: string; quantity: number; notes?: string | null }>,
  existing: Array<{ productId: string | null; quantity: number; notes: string | null }>,
): boolean {
  if (incoming.length !== existing.length) return false;
  const sign = (item: { productId: string | null; quantity: number; notes?: string | null }) =>
    `${item.productId}|${item.quantity}|${(item.notes ?? "").trim()}`;
  return incoming.map(sign).sort().join("\n") === existing.map(sign).sort().join("\n");
}

/**
 * Guards against double-submits and retries: if the same room sent the exact
 * same order moments ago, reuse that order (and hand out a fresh tracking
 * token so the client always ends up with a working tracker link).
 */
async function findRecentDuplicateOrder(
  roomId: string,
  totalCents: number,
  items: Array<{ productId: string; quantity: number; notes?: string | null }>,
) {
  const candidates = await db
    .select()
    .from(guestOrdersTable)
    .where(
      and(
        eq(guestOrdersTable.roomId, roomId),
        eq(guestOrdersTable.totalCents, totalCents),
        gte(guestOrdersTable.createdAt, new Date(Date.now() - DUPLICATE_ORDER_WINDOW_MS)),
      ),
    );
  for (const candidate of candidates) {
    const existingItems = await db
      .select({
        productId: guestOrderItemsTable.productId,
        quantity: guestOrderItemsTable.quantity,
        notes: guestOrderItemsTable.notes,
      })
      .from(guestOrderItemsTable)
      .where(eq(guestOrderItemsTable.orderId, candidate.id));
    if (sameItemsSignature(items, existingItems)) return candidate;
  }
  return null;
}

async function findRoomByToken(token: string) {
  const [room] = await db
    .select()
    .from(hotelRoomsTable)
    .where(
      and(
        eq(hotelRoomsTable.tokenHash, hashSecret(token)),
        eq(hotelRoomsTable.active, true),
      ),
    )
    .limit(1);
  return room;
}

router.get("/guest/room", roomLookupLimiter, async (req, res): Promise<void> => {
  const params = GetGuestRoomQueryParams.safeParse(req.query);
  if (!params.success) {
    res.status(404).json({ error: "Room QR code is invalid or inactive" });
    return;
  }

  const room = await findRoomByToken(params.data.token);
  if (!room) {
    res.status(404).json({ error: "Room QR code is invalid or inactive" });
    return;
  }
  res.json(GetGuestRoomResponse.parse({ label: room.label }));
});

router.get("/menu", async (req, res): Promise<void> => {
  const [categories, products] = await Promise.all([
    db.select().from(menuCategoriesTable).orderBy(menuCategoriesTable.sortOrder),
    db
      .select()
      .from(menuProductsTable)
      .where(eq(menuProductsTable.available, true)),
  ]);

  const visibleCategoryIds = new Set(products.map((product) => product.categoryId));
  const visibleCategories = categories
    .filter((category) => visibleCategoryIds.has(category.id))
    .map(({ id, name, sortOrder }) => ({ id, name, sortOrder }));
  const menuProducts = products.map(
    ({ id, categoryId, name, description, priceCents, available, imageUrl }) => ({
      id,
      categoryId,
      name,
      description,
      priceCents,
      available,
      imageUrl: imageUrl
        ? new URL(imageUrl, `${req.protocol}://${req.get("host")}`).toString()
        : null,
    }),
  );

  res.json(
    GetMenuResponse.parse({
      categories: visibleCategories,
      products: menuProducts,
    }),
  );
});

router.post("/orders", ...orderLimiter, async (req, res): Promise<void> => {
  const parsed = PlaceOrderBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Order details are invalid" });
    return;
  }
  const { roomToken, items } = parsed.data;
  const room = await findRoomByToken(roomToken);
  if (!room) {
    res.status(404).json({ error: "Room QR code is invalid or inactive" });
    return;
  }

  const uniqueProductIds = [...new Set(items.map((item) => item.productId))];
  if (uniqueProductIds.length !== items.length) {
    res.status(400).json({ error: "Each menu item can only appear once per order" });
    return;
  }

  // Pre-flight duplicate check (cheap read) so a double-tap never creates a
  // second order. The authoritative total is still recomputed inside the
  // transaction below — this read only detects *identical* earlier orders.
  const preflightProducts = await db
    .select({ id: menuProductsTable.id, priceCents: menuProductsTable.priceCents })
    .from(menuProductsTable)
    .where(inArray(menuProductsTable.id, uniqueProductIds));
  if (preflightProducts.length === uniqueProductIds.length) {
    const priceById = new Map(preflightProducts.map((row) => [row.id, row.priceCents]));
    const preflightTotal = items.reduce(
      (total, item) => total + (priceById.get(item.productId) ?? 0) * item.quantity,
      0,
    );
    const duplicate = await findRecentDuplicateOrder(room.id, preflightTotal, items);
    if (duplicate) {
      const retryTrackingToken = randomBytes(32).toString("base64url");
      await db
        .update(guestOrdersTable)
        .set({ trackingTokenHash: hashSecret(retryTrackingToken) })
        .where(eq(guestOrdersTable.id, duplicate.id));
      res.status(201).json(
        PlaceOrderResponse.parse({
          id: duplicate.id,
          trackingToken: retryTrackingToken,
          totalCents: duplicate.totalCents,
          status: duplicate.status,
          paymentStatus: duplicate.paymentStatus,
        }),
      );
      return;
    }
  }

  const trackingToken = randomBytes(32).toString("base64url");
  let order;
  try {
    order = await db.transaction(async (tx) => {
      const [activeRoom] = await tx
        .select({ id: hotelRoomsTable.id })
        .from(hotelRoomsTable)
        .where(
          and(
            eq(hotelRoomsTable.id, room.id),
            eq(hotelRoomsTable.tokenHash, hashSecret(roomToken)),
            eq(hotelRoomsTable.active, true),
          ),
        )
        .for("update")
        .limit(1);
      if (!activeRoom) throw new Error("ROOM_REVOKED");

      const products = await tx
        .select()
        .from(menuProductsTable)
        .where(inArray(menuProductsTable.id, uniqueProductIds))
        .for("update");
      if (
        products.length !== uniqueProductIds.length ||
        products.some((product) => !product.available)
      ) {
        throw new Error("ITEM_UNAVAILABLE");
      }

      const productMap = new Map(products.map((product) => [product.id, product]));
      const totalCents = items.reduce((total, item) => {
        const product = productMap.get(item.productId);
        return total + (product?.priceCents ?? 0) * item.quantity;
      }, 0);
      if (!Number.isSafeInteger(totalCents) || totalCents <= 0) {
        throw new Error("INVALID_TOTAL");
      }

      const [created] = await tx
        .insert(guestOrdersTable)
        .values({
          roomId: room.id,
          trackingTokenHash: hashSecret(trackingToken),
          totalCents,
        })
        .returning();

      await tx.insert(guestOrderItemsTable).values(
        items.map((item) => {
          const product = productMap.get(item.productId);
          if (!product) throw new Error("ITEM_UNAVAILABLE");
          return {
            orderId: created.id,
            productId: product.id,
            nameSnapshot: product.name,
            quantity: item.quantity,
            unitPriceCents: product.priceCents,
            notes: item.notes ?? null,
          };
        }),
      );
      return created;
    });
  } catch (error) {
    if (error instanceof Error && error.message === "ROOM_REVOKED") {
      res.status(404).json({ error: "Room QR code is invalid or inactive" });
      return;
    }
    if (error instanceof Error && error.message === "ITEM_UNAVAILABLE") {
      res.status(400).json({ error: "One or more menu items are unavailable" });
      return;
    }
    if (error instanceof Error && error.message === "INVALID_TOTAL") {
      res.status(400).json({ error: "Order total is invalid" });
      return;
    }
    throw error;
  }

  res.status(201).json(
    PlaceOrderResponse.parse({
      id: order.id,
      trackingToken,
      totalCents: order.totalCents,
      status: order.status,
      paymentStatus: order.paymentStatus,
    }),
  );
});

router.get("/guest/orders/:trackingToken", trackingLimiter, async (req, res): Promise<void> => {
  const params = GetGuestOrderParams.safeParse(req.params);
  if (!params.success) {
    res.status(404).json({ error: "Order was not found" });
    return;
  }

  const [order] = await db
    .select()
    .from(guestOrdersTable)
    .where(eq(guestOrdersTable.trackingTokenHash, hashSecret(params.data.trackingToken)))
    .limit(1);
  if (!order) {
    res.status(404).json({ error: "Order was not found" });
    return;
  }

  res.json(
    GetGuestOrderResponse.parse({
      status: order.status,
      paymentStatus: order.paymentStatus,
      totalCents: order.totalCents,
      createdAt: order.createdAt.toISOString(),
    }),
  );
});

router.post("/service-requests", ...serviceRequestLimiter, async (req, res): Promise<void> => {
  const parsed = CreateServiceRequestBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Service request details are invalid" });
    return;
  }

  const room = await findRoomByToken(parsed.data.roomToken);
  if (!room) {
    res.status(404).json({ error: "Room QR code is invalid or inactive" });
    return;
  }

  const request = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(serviceRequestsTable)
      .values({
        roomId: room.id,
        type: parsed.data.type,
        details: parsed.data.details?.trim() || null,
      })
      .returning();
    await tx.insert(serviceRequestHistoryTable).values({
      requestId: created.id,
      status: created.status,
      assignedTo: created.assignedTo,
      changedBy: "Guest",
    });
    return created;
  });

  res.status(201).json(
    CreateServiceRequestResponse.parse({
      id: request.id,
      roomLabel: room.label,
      type: request.type,
      details: request.details,
      status: request.status,
      assignedTo: request.assignedTo,
      createdAt: request.createdAt.toISOString(),
      history: [
        {
          status: request.status,
          assignedTo: request.assignedTo,
          changedBy: "Guest",
          createdAt: request.createdAt.toISOString(),
        },
      ],
    }),
  );
});

router.post("/feedback", ...feedbackLimiter, async (req, res): Promise<void> => {
  const parsed = SubmitFeedbackBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Feedback details are invalid" });
    return;
  }

  const room = await findRoomByToken(parsed.data.roomToken);
  if (!room) {
    res.status(404).json({ error: "Room QR code is invalid or inactive" });
    return;
  }

  const [feedback] = await db
    .insert(guestFeedbackTable)
    .values({
      roomId: room.id,
      hotelRating: parsed.data.hotelRating,
      restaurantRating: parsed.data.restaurantRating,
      cleanlinessRating: parsed.data.cleanlinessRating,
      staffRating: parsed.data.staffRating,
      comment: parsed.data.comment?.trim() || null,
      anonymous: parsed.data.anonymous,
    })
    .returning();

  res.status(201).json(
    SubmitFeedbackResponse.parse({
      id: feedback.id,
      roomLabel: room.label,
      hotelRating: feedback.hotelRating,
      restaurantRating: feedback.restaurantRating,
      cleanlinessRating: feedback.cleanlinessRating,
      staffRating: feedback.staffRating,
      comment: feedback.comment,
      anonymous: feedback.anonymous,
      createdAt: feedback.createdAt.toISOString(),
    }),
  );
});

export default router;
