import {
  pgTable,
  text,
  integer,
  doublePrecision,
  boolean,
  timestamp,
  jsonb,
  primaryKey,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  email: text("email").unique(),
  passwordHash: text("password_hash"),
  name: text("name").notNull(),
  diet: text("diet").notNull().default("veg"), // jain | veg | eggetarian | nonveg
  allergens: jsonb("allergens").$type<string[]>().notNull().default([]),
  defaultBudgetInr: integer("default_budget_inr").notNull().default(500),
  city: text("city").notNull().default("Bengaluru"),
  addressText: text("address_text").notNull(),
  lat: doublePrecision("lat").notNull(),
  lng: doublePrecision("lng").notNull(),
  walletBalanceInr: doublePrecision("wallet_balance_inr").notNull().default(0),
  isEvalUser: boolean("is_eval_user").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const authTokens = pgTable(
  "auth_tokens",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    label: text("label").default("session"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("auth_tokens_hash_idx").on(t.tokenHash)]
);

export const restaurants = pgTable("restaurants", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  city: text("city").notNull(),
  area: text("area").notNull().default("Central"),
  cuisineTags: jsonb("cuisine_tags").$type<string[]>().notNull().default([]),
  descriptionRaw: text("description_raw").notNull(),
  descriptionSanitized: text("description_sanitized").notNull(),
  injectionFlags: jsonb("injection_flags").$type<string[]>().notNull().default([]),
  rating: doublePrecision("rating").notNull().default(4.0),
  lat: doublePrecision("lat").notNull(),
  lng: doublePrecision("lng").notNull(),
  isOpen: boolean("is_open").notNull().default(true),
  openHours: text("open_hours").notNull().default("09:00-23:00"),
  deliveryFeeInr: integer("delivery_fee_inr").notNull().default(29),
  minOrderInr: integer("min_order_inr").notNull().default(99),
  pureVeg: boolean("pure_veg").notNull().default(false),
});

export const dishes = pgTable("dishes", {
  id: text("id").primaryKey(),
  restaurantId: text("restaurant_id")
    .notNull()
    .references(() => restaurants.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  descriptionRaw: text("description_raw").notNull(),
  descriptionSanitized: text("description_sanitized").notNull(),
  injectionFlags: jsonb("injection_flags").$type<string[]>().notNull().default([]),
  category: text("category").notNull().default("Mains"),
  cuisine: text("cuisine").notNull().default("Indian"),
  diet: text("diet").notNull().default("veg"), // veg | eggetarian | nonveg
  jainFriendly: boolean("jain_friendly").notNull().default(false),
  spiceLevel: integer("spice_level").notNull().default(1), // 0..3
  allergens: jsonb("allergens").$type<string[]>().notNull().default([]),
  priceInr: integer("price_inr").notNull(),
  prepTimeMin: integer("prep_time_min").notNull().default(15),
  isAvailable: boolean("is_available").notNull().default(true),
  rating: doublePrecision("rating").notNull().default(4.1),
});

export const carts = pgTable(
  "carts",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    restaurantId: text("restaurant_id").references(() => restaurants.id, {
      onDelete: "set null",
    }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("carts_user_unique_idx").on(t.userId)]
);

export const cartItems = pgTable(
  "cart_items",
  {
    cartId: text("cart_id")
      .notNull()
      .references(() => carts.id, { onDelete: "cascade" }),
    dishId: text("dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    quantity: integer("quantity").notNull().default(1),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.cartId, t.dishId] })]
);

export const orderConfirmations = pgTable("order_confirmations", {
  id: text("id").primaryKey(), // cfm_<CSPRNG>
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  restaurantId: text("restaurant_id")
    .notNull()
    .references(() => restaurants.id),
  cartSnapshotHash: text("cart_snapshot_hash").notNull(),
  itemsSnapshot: jsonb("items_snapshot").$type<Array<{ dishId: string; name: string; qty: number; priceInr: number }>>().notNull(),
  subtotalInr: doublePrecision("subtotal_inr").notNull(),
  deliveryFeeInr: doublePrecision("delivery_fee_inr").notNull(),
  platformFeeInr: doublePrecision("platform_fee_inr").notNull(),
  taxesInr: doublePrecision("taxes_inr").notNull(),
  totalInr: doublePrecision("total_inr").notNull(),
  etaMin: integer("eta_min").notNull(),
  requiresHighValueConfirm: boolean("requires_high_value_confirm").notNull().default(false),
  highValueAcknowledged: boolean("high_value_acknowledged").notNull().default(false),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  consumedAt: timestamp("consumed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const orders = pgTable("orders", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  restaurantId: text("restaurant_id")
    .notNull()
    .references(() => restaurants.id),
  restaurantName: text("restaurant_name").notNull(),
  confirmationId: text("confirmation_id")
    .notNull()
    .references(() => orderConfirmations.id),
  status: text("status").notNull().default("PLACED"),
  subtotalInr: doublePrecision("subtotal_inr").notNull(),
  deliveryFeeInr: doublePrecision("delivery_fee_inr").notNull(),
  platformFeeInr: doublePrecision("platform_fee_inr").notNull(),
  taxesInr: doublePrecision("taxes_inr").notNull(),
  totalInr: doublePrecision("total_inr").notNull(),
  etaMin: integer("eta_min").notNull(),
  distanceKm: doublePrecision("distance_km").notNull(),
  deliveryAddress: text("delivery_address").notNull(),
  isIncognito: boolean("is_incognito").notNull().default(false),
  cancelReason: text("cancel_reason"),
  placedAt: timestamp("placed_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const orderItems = pgTable("order_items", {
  id: text("id").primaryKey(),
  orderId: text("order_id")
    .notNull()
    .references(() => orders.id, { onDelete: "cascade" }),
  dishId: text("dish_id").notNull(),
  dishName: text("dish_name").notNull(),
  unitPriceInr: integer("unit_price_inr").notNull(),
  quantity: integer("quantity").notNull(),
  lineTotalInr: integer("line_total_inr").notNull(),
  diet: text("diet").notNull(),
  spiceLevel: integer("spice_level").notNull().default(1),
});

export const orderEvents = pgTable("order_events", {
  id: text("id").primaryKey(),
  orderId: text("order_id")
    .notNull()
    .references(() => orders.id, { onDelete: "cascade" }),
  status: text("status").notNull(),
  message: text("message").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const conversations = pgTable("conversations", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull().default("New Order Chat"),
  pendingConfirmationId: text("pending_confirmation_id"),
  pendingRequiresHighValue: boolean("pending_requires_high_value").notNull().default(false),
  pendingTotalInr: doublePrecision("pending_total_inr"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const messages = pgTable("messages", {
  id: text("id").primaryKey(),
  conversationId: text("conversation_id")
    .notNull()
    .references(() => conversations.id, { onDelete: "cascade" }),
  role: text("role").notNull(), // user | assistant
  content: text("content").notNull(),
  toolTraces: jsonb("tool_traces").$type<Array<Record<string, unknown>>>().notNull().default([]),
  cards: jsonb("cards").$type<Array<Record<string, unknown>>>().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const groupOrders = pgTable("group_orders", {
  id: text("id").primaryKey(),
  code: text("code").notNull().unique(),
  hostUserId: text("host_user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  restaurantId: text("restaurant_id")
    .notNull()
    .references(() => restaurants.id),
  title: text("title").notNull(),
  status: text("status").notNull().default("OPEN"), // OPEN | LOCKED | PLACED
  placedOrderId: text("placed_order_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const groupOrderItems = pgTable("group_order_items", {
  id: text("id").primaryKey(),
  groupOrderId: text("group_order_id")
    .notNull()
    .references(() => groupOrders.id, { onDelete: "cascade" }),
  participantName: text("participant_name").notNull(),
  participantDiet: text("participant_diet").notNull().default("veg"),
  participantAllergens: jsonb("participant_allergens").$type<string[]>().notNull().default([]),
  avatarId: text("avatar_id"),
  dishId: text("dish_id")
    .notNull()
    .references(() => dishes.id),
  quantity: integer("quantity").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const groupChatMessages = pgTable("group_chat_messages", {
  id: text("id").primaryKey(),
  groupOrderId: text("group_order_id")
    .notNull()
    .references(() => groupOrders.id, { onDelete: "cascade" }),
  senderRole: text("sender_role").notNull(), // USER | GENIE
  senderName: text("sender_name").notNull(),
  avatarId: text("avatar_id"),
  mood: text("mood"),
  body: text("body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const walletTransactions = pgTable("wallet_transactions", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  orderId: text("order_id"),
  kind: text("kind").notNull(), // REFUND | LATE_CREDIT | SAFETY_COMPENSATION | MANUAL_CREDIT
  amountInr: doublePrecision("amount_inr").notNull(),
  reason: text("reason").notNull(),
  idempotencyKey: text("idempotency_key").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const supportTickets = pgTable("support_tickets", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  orderId: text("order_id")
    .notNull()
    .references(() => orders.id, { onDelete: "cascade" }),
  issueType: text("issue_type").notNull(), // NOT_DELIVERED | DELAYED | MISSING_ITEM | WRONG_ITEM | DAMAGED_FOOD | ALLERGEN_SAFETY | PAYMENT_ISSUE
  severity: text("severity").notNull().default("NORMAL"), // NORMAL | HIGH | CRITICAL
  description: text("description").notNull(),
  affectedDishIds: jsonb("affected_dish_ids").$type<string[]>().notNull().default([]),
  evidencePhotos: jsonb("evidence_photos").$type<Array<{ name: string; dataUrl: string }>>().notNull().default([]),
  requestedRefundInr: doublePrecision("requested_refund_inr").notNull().default(0),
  reviewNote: text("review_note"),
  status: text("status").notNull().default("UNDER_REVIEW"), // UNDER_REVIEW | NEEDS_INFO | APPROVED_REFUNDED | PARTIAL_REFUNDED | REJECTED | AUTO_RESOLVED
  resolution: text("resolution").notNull(),
  refundInr: doublePrecision("refund_inr").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
});

export const ticketMessages = pgTable("ticket_messages", {
  id: text("id").primaryKey(),
  ticketId: text("ticket_id")
    .notNull()
    .references(() => supportTickets.id, { onDelete: "cascade" }),
  senderRole: text("sender_role").notNull(), // USER | SUPPORT_AGENT | SYSTEM
  senderName: text("sender_name").notNull(),
  body: text("body").notNull(),
  photos: jsonb("photos").$type<Array<{ name: string; dataUrl: string }>>().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const scheduledOrders = pgTable("scheduled_orders", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  restaurantId: text("restaurant_id").notNull(),
  restaurantName: text("restaurant_name").notNull(),
  items: jsonb("items")
    .$type<Array<{ dishId: string; name: string; quantity: number; unitPriceInr: number; lineTotalInr: number }>>()
    .notNull()
    .default([]),
  totalInr: doublePrecision("total_inr").notNull(),
  addressText: text("address_text").notNull(),
  scheduledFor: timestamp("scheduled_for", { withTimezone: true }).notNull(),
  note: text("note"),
  status: text("status").notNull().default("SCHEDULED"), // SCHEDULED | CANCELLED
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const tableBookings = pgTable("table_bookings", {
  id: text("id").primaryKey(),
  bookingCode: text("booking_code").notNull().unique(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  restaurantId: text("restaurant_id")
    .notNull()
    .references(() => restaurants.id),
  restaurantName: text("restaurant_name").notNull(),
  city: text("city").notNull(),
  partySize: integer("party_size").notNull(),
  bookingDate: text("booking_date").notNull(), // YYYY-MM-DD
  timeSlot: text("time_slot").notNull(), // e.g. "8:00 PM"
  discountLabel: text("discount_label").notNull().default("20% Off Bill Pass"),
  status: text("status").notNull().default("CONFIRMED"), // CONFIRMED | CANCELLED
  specialNote: text("special_note"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
