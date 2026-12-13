import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export type LocalizedText = { fa: string; en: string; ar: string };

export const hotelRoomsTable = pgTable(
  "hotel_rooms",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    label: text("label").notNull(),
    tokenHash: text("token_hash").notNull(),
    active: boolean("active").notNull().default(true),
    isDemo: boolean("is_demo").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("hotel_rooms_label_unique").on(table.label),
    uniqueIndex("hotel_rooms_token_hash_unique").on(table.tokenHash),
  ],
);

export const hotelAdminsTable = pgTable(
  "hotel_admins",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    clerkUserId: text("clerk_user_id").notNull(),
    email: text("email").notNull(),
    role: text("role").notNull().default("owner"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("hotel_admins_clerk_user_id_unique").on(table.clerkUserId),
    uniqueIndex("hotel_admins_single_owner_unique")
      .on(table.role)
      .where(sql`${table.role} = 'owner'`),
  ],
);

export const menuCategoriesTable = pgTable(
  "menu_categories",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: jsonb("name").$type<LocalizedText>().notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    isDemo: boolean("is_demo").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("menu_categories_sort_order_idx").on(table.sortOrder)],
);

export const menuProductsTable = pgTable(
  "menu_products",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => menuCategoriesTable.id, { onDelete: "restrict" }),
    name: jsonb("name").$type<LocalizedText>().notNull(),
    description: jsonb("description").$type<LocalizedText>().notNull(),
    priceCents: bigint("price_cents", { mode: "number" }).notNull(),
    available: boolean("available").notNull().default(true),
    imageUrl: text("image_url"),
    isDemo: boolean("is_demo").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("menu_products_category_id_idx").on(table.categoryId)],
);

export const guestOrdersTable = pgTable(
  "guest_orders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    roomId: uuid("room_id")
      .notNull()
      .references(() => hotelRoomsTable.id, { onDelete: "restrict" }),
    trackingTokenHash: text("tracking_token_hash").notNull(),
    status: text("status").notNull().default("new"),
    paymentStatus: text("payment_status").notNull().default("pay_at_hotel_pending"),
    totalCents: bigint("total_cents", { mode: "number" }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("guest_orders_tracking_token_hash_unique").on(table.trackingTokenHash),
    index("guest_orders_created_at_idx").on(table.createdAt),
    index("guest_orders_status_idx").on(table.status),
  ],
);

export const guestOrderItemsTable = pgTable(
  "guest_order_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => guestOrdersTable.id, { onDelete: "cascade" }),
    productId: uuid("product_id").references(() => menuProductsTable.id, {
      onDelete: "set null",
    }),
    nameSnapshot: jsonb("name_snapshot").$type<LocalizedText>().notNull(),
    quantity: integer("quantity").notNull(),
    unitPriceCents: bigint("unit_price_cents", { mode: "number" }).notNull(),
    notes: text("notes"),
  },
  (table) => [index("guest_order_items_order_id_idx").on(table.orderId)],
);

export const serviceRequestsTable = pgTable(
  "service_requests",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    roomId: uuid("room_id")
      .notNull()
      .references(() => hotelRoomsTable.id, { onDelete: "restrict" }),
    type: text("type").notNull(),
    details: text("details"),
    status: text("status").notNull().default("new"),
    assignedTo: text("assigned_to"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("service_requests_created_at_idx").on(table.createdAt),
    index("service_requests_status_idx").on(table.status),
  ],
);

export const serviceRequestHistoryTable = pgTable(
  "service_request_history",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    requestId: uuid("request_id")
      .notNull()
      .references(() => serviceRequestsTable.id, { onDelete: "cascade" }),
    status: text("status").notNull(),
    assignedTo: text("assigned_to"),
    changedBy: text("changed_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("service_request_history_request_id_idx").on(table.requestId)],
);

export const guestFeedbackTable = pgTable(
  "guest_feedback",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    roomId: uuid("room_id")
      .notNull()
      .references(() => hotelRoomsTable.id, { onDelete: "restrict" }),
    hotelRating: integer("hotel_rating").notNull(),
    restaurantRating: integer("restaurant_rating").notNull(),
    cleanlinessRating: integer("cleanliness_rating").notNull(),
    staffRating: integer("staff_rating").notNull(),
    comment: text("comment"),
    anonymous: boolean("anonymous").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("guest_feedback_created_at_idx").on(table.createdAt)],
);
