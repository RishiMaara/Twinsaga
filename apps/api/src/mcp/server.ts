import crypto from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { Request, Response } from "express";
import { z } from "zod";
import {
  ErrorCodes,
  TwiggyError,
  type UserProfile,
} from "@twiggy/shared";
import { authenticateBearerToken, extractBearerFromReq } from "../services/auth.js";
import {
  addToCart,
  cancelOrder,
  clearCart,
  getMenu,
  getOrderHistory,
  previewOrder,
  placeOrder,
  searchRestaurants,
  trackOrder,
  updateCartItem,
  viewCart,
} from "../services/commerce.js";
import { trackInjectionStripped, trackMcpCall } from "../services/telemetry.js";
import { ISSUE_TYPES, reportOrderIssue } from "../services/support.js";
import { bookTable } from "../services/dineout.js";
import { scheduleOrderFromCart } from "../services/scheduledOrders.js";

function okResult(data: Record<string, unknown>, toolName: string, startedAt: number) {
  trackMcpCall(toolName, Date.now() - startedAt);
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
    structuredContent: data,
  };
}

function errResult(err: unknown, toolName: string, startedAt: number) {
  if (err instanceof TwiggyError) {
    trackMcpCall(toolName, Date.now() - startedAt, err.code);
    const payload = {
      error: true,
      code: err.code,
      message: err.message,
      details: err.details ?? null,
    };
    return {
      isError: true,
      content: [{ type: "text" as const, text: JSON.stringify(payload, null, 2) }],
    };
  }
  const msg = err instanceof Error ? err.message : String(err);
  trackMcpCall(toolName, Date.now() - startedAt, "INTERNAL_ERROR");
  const payload = { error: true, code: "INTERNAL_ERROR", message: msg };
  return {
    isError: true,
    content: [{ type: "text" as const, text: JSON.stringify(payload, null, 2) }],
  };
}

// ─── Shared Typed Zod Output Schemas (published in tools/list) ──────────────
const WarningSchema = z.object({
  code: z.string(),
  message: z.string(),
}).passthrough();

const UserProfileAppliedSchema = z.object({
  diet: z.string(),
  excludedAllergens: z.array(z.string()),
}).passthrough();

const RestaurantSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  city: z.string(),
  area: z.string(),
  cuisineTags: z.array(z.string()),
  description: z.string(),
  rating: z.number(),
  isOpen: z.boolean(),
  pureVeg: z.boolean(),
  deliveryFeeInr: z.number(),
  minOrderInr: z.number(),
  minPriceInr: z.number(),
  safeMatchingDishCount: z.number(),
  etaMin: z.number(),
  prepTimeMin: z.number(),
  travelTimeMin: z.number(),
  distanceKm: z.number(),
  topDishes: z.array(z.object({
    dishId: z.string(),
    name: z.string(),
    priceInr: z.number(),
    diet: z.string(),
    jainFriendly: z.boolean(),
    spiceLevel: z.number(),
    allergens: z.array(z.string()),
    prepTimeMin: z.number(),
    etaMin: z.number(),
    rating: z.number(),
  }).passthrough()),
  securityFlags: z.array(z.string()),
}).passthrough();

const SearchRestaurantsOutputShape = {
  city: z.string(),
  totalMatches: z.number(),
  exactMatchCount: z.number(),
  noExactDishMatch: z.boolean(),
  blockedByProfileMatches: z
    .object({
      count: z.number(),
      sampleDish: z.string(),
      sampleDishId: z.string(),
      restaurantName: z.string(),
      reasons: z.array(z.string()),
    })
    .optional(),
  note: z.string().optional(),
  availableCuisinesInCity: z.array(z.string()).optional(),
  sampleSafeDishesInCity: z
    .array(
      z.object({
        name: z.string(),
        restaurantName: z.string(),
        cuisine: z.string(),
        priceInr: z.number(),
        spiceLevel: z.number(),
      })
    )
    .optional(),
  userProfileApplied: UserProfileAppliedSchema,
  restaurants: z.array(RestaurantSummarySchema),
};

const GetMenuOutputShape = {
  restaurant: z.object({
    id: z.string(),
    name: z.string(),
    city: z.string(),
    area: z.string(),
    cuisineTags: z.array(z.string()),
    description: z.string(),
    rating: z.number(),
    isOpen: z.boolean(),
    openHours: z.string(),
    deliveryFeeInr: z.number(),
    minOrderInr: z.number(),
    pureVeg: z.boolean(),
  }).passthrough(),
  userProfileApplied: UserProfileAppliedSchema,
  securityFlags: z.array(z.string()),
  totalDishes: z.number(),
  dishes: z.array(z.object({
    id: z.string(),
    restaurantId: z.string(),
    name: z.string(),
    description: z.string(),
    category: z.string(),
    cuisine: z.string(),
    diet: z.string(),
    jainFriendly: z.boolean(),
    spiceLevel: z.number(),
    allergens: z.array(z.string()),
    priceInr: z.number(),
    prepTimeMin: z.number(),
    etaMin: z.number(),
    travelTimeMin: z.number(),
    distanceKm: z.number(),
    isAvailable: z.boolean(),
    rating: z.number(),
    safeForUser: z.boolean(),
    blockedReasons: z.array(WarningSchema),
    securityFlags: z.array(z.string()),
  }).passthrough()),
};

const CartOutputShape = {
  cartId: z.string(),
  isEmpty: z.boolean(),
  restaurant: z.object({
    id: z.string(),
    name: z.string(),
    city: z.string(),
    area: z.string(),
    isOpen: z.boolean(),
    rating: z.number(),
    deliveryFeeInr: z.number(),
    minOrderInr: z.number(),
  }).passthrough().nullable(),
  items: z.array(z.object({
    dishId: z.string(),
    name: z.string(),
    quantity: z.number(),
    unitPriceInr: z.number(),
    lineTotalInr: z.number(),
    diet: z.string(),
    jainFriendly: z.boolean(),
    spiceLevel: z.number(),
    allergens: z.array(z.string()),
    prepTimeMin: z.number(),
    isAvailable: z.boolean(),
    safeForUser: z.boolean(),
  }).passthrough()),
  subtotalInr: z.number(),
  deliveryFeeInr: z.number(),
  platformFeeInr: z.number(),
  taxesInr: z.number(),
  totalInr: z.number(),
  etaMin: z.number(),
  prepTimeMin: z.number().optional(),
  travelTimeMin: z.number().optional(),
  distanceKm: z.number(),
  budgetInr: z.number(),
  overBudget: z.boolean(),
  overBudgetByInr: z.number(),
  requiresHighValueConfirm: z.boolean(),
  highValueThresholdInr: z.number().optional(),
  warnings: z.array(WarningSchema),
};

const PreviewOrderOutputShape = {
  confirmationId: z.string(),
  expiresAt: z.string(),
  ttlMinutes: z.number(),
  deliveryAddress: z.string(),
  nextStep: z.string(),
  ...CartOutputShape,
};

const OrderItemSummarySchema = z.object({
  dishId: z.string(),
  name: z.string(),
  quantity: z.number(),
  unitPriceInr: z.number(),
  lineTotalInr: z.number(),
}).passthrough();

const PlaceOrderOutputShape = {
  orderId: z.string(),
  status: z.string(),
  restaurantId: z.string(),
  restaurantName: z.string(),
  subtotalInr: z.number(),
  deliveryFeeInr: z.number(),
  platformFeeInr: z.number(),
  taxesInr: z.number(),
  totalInr: z.number(),
  etaMin: z.number(),
  distanceKm: z.number(),
  deliveryAddress: z.string(),
  placedAt: z.string(),
  items: z.array(OrderItemSummarySchema),
};

const TrackOrderOutputShape = {
  orderId: z.string(),
  status: z.string(),
  cancellable: z.boolean(),
  restaurantId: z.string(),
  restaurantName: z.string(),
  subtotalInr: z.number(),
  deliveryFeeInr: z.number(),
  platformFeeInr: z.number(),
  taxesInr: z.number(),
  totalInr: z.number(),
  etaMin: z.number(),
  etaMinRemaining: z.number(),
  stageDurationMin: z.number().optional(),
  stageSchedule: z
    .array(
      z
        .object({
          status: z.string(),
          atMin: z.number(),
          atIso: z.string(),
        })
        .passthrough()
    )
    .optional(),
  isOverdue: z.boolean(),
  elapsedMin: z.number(),
  deliveryOtp: z.string(),
  riderName: z.string(),
  riderPhoneMasked: z.string(),
  kitchenDesk: z.string(),
  distanceKm: z.number(),
  deliveryAddress: z.string(),
  cancelReason: z.string().nullable(),
  placedAt: z.string(),
  updatedAt: z.string(),
  items: z.array(OrderItemSummarySchema),
  timeline: z.array(z.object({
    status: z.string(),
    message: z.string(),
    timestamp: z.string(),
  }).passthrough()),
};

const ProfileOutputShape = {
  id: z.string(),
  name: z.string(),
  diet: z.string(),
  allergens: z.array(z.string()),
  defaultBudgetInr: z.number(),
  city: z.string(),
  addressText: z.string(),
};

const OrderHistoryOutputShape = {
  orders: z.array(z.object({
    orderId: z.string(),
    restaurantId: z.string(),
    restaurantName: z.string(),
    status: z.string(),
    totalInr: z.number(),
    etaMin: z.number(),
    isIncognito: z.boolean().optional(),
    placedAt: z.string(),
    items: z.array(z.object({
      dishId: z.string(),
      name: z.string(),
      quantity: z.number(),
      unitPriceInr: z.number(),
      spiceLevel: z.number(),
    }).passthrough()),
  }).passthrough()),
};

const BookTableOutputShape = {
  id: z.string(),
  bookingCode: z.string(),
  restaurantId: z.string(),
  restaurantName: z.string(),
  city: z.string(),
  partySize: z.number(),
  bookingDate: z.string(),
  timeSlot: z.string(),
  discountLabel: z.string(),
  status: z.string(),
  specialNote: z.string().nullable(),
  createdAt: z.string(),
};

const ScheduleOrderOutputShape = {
  id: z.string(),
  restaurantId: z.string(),
  restaurantName: z.string(),
  itemCount: z.number(),
  totalInr: z.number(),
  scheduledFor: z.string(),
  scheduledForIst: z.string(),
  note: z.string().nullable(),
  status: z.string(),
};

const ReportIssueOutputShape = {
  duplicate: z.boolean(),
  ticket: z.object({
    id: z.string(),
    orderId: z.string(),
    restaurantName: z.string(),
    orderTotalInr: z.number(),
    alreadyRefundedInr: z.number(),
    remainingRefundableInr: z.number(),
    issueType: z.string(),
    severity: z.string(),
    description: z.string(),
    affectedDishIds: z.array(z.string()),
    status: z.string(),
    resolution: z.string(),
    refundInr: z.number(),
    requestedRefundInr: z.number(),
    reviewNote: z.string().nullable(),
    createdAt: z.string(),
    resolvedAt: z.string().nullable(),
  }).passthrough(),
  wallet: z.object({
    balanceInr: z.number(),
    transactions: z.array(z.object({
      id: z.string(),
      orderId: z.string().nullable(),
      kind: z.string(),
      amountInr: z.number(),
      reason: z.string(),
      createdAt: z.string(),
    }).passthrough()),
  }).passthrough(),
};

/**
 * Builds an authenticated, per-user MCP server exposing all 8 mandatory tools
 * (plus 5 safe additive helper tools) with strict Zod input/output schemas,
 * MCP tool annotations, telemetry tracking, and server-side guardrails.
 */
export function createTwiggyMcpServer(user: UserProfile): McpServer {
  const server = new McpServer(
    {
      name: "twiggy-genie-mcp",
      version: "1.0.0",
    },
    {
      capabilities: {
        tools: {},
      },
    }
  );

  // 1. search_restaurants
  server.registerTool(
    "search_restaurants",
    {
      title: "Search Restaurants",
      description:
        "Search Twiggy restaurants and dishes in the user's city (or a specified city). Filters deterministically against the authenticated user's diet and allergens, calculates distance-based ETA (prep + travel), strips any untrusted prompt-injection text from descriptions, and flags exactMatchCount=0 when partial fallbacks are returned.",
      inputSchema: {
        query: z.string().optional().describe("Dish name, restaurant name, area, or craving (e.g. 'spicy paneer', 'biryani', 'Meghana')"),
        city: z.string().optional().describe("City override (defaults to user profile city)"),
        cuisine: z.string().optional().describe("Cuisine filter (e.g. 'South Indian', 'North Indian', 'Biryani', 'Healthy', 'Desserts', 'Chinese', 'Street Food', 'Seafood'). For Jain/Veg, pass diet='jain' or diet='veg' (cuisine='Jain' is also auto-mapped to diet='jain')."),
        diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]).optional().describe("Optional stricter dietary filter (e.g. 'jain' returns jain_friendly dishes across all open kitchens; never loosens the user profile diet)."),
        max_price: z.number().positive().optional().describe("Maximum dish price in INR"),
        min_rating: z.number().min(0).max(5).optional().describe("Minimum restaurant rating"),
        min_spice: z.number().int().min(0).max(5).optional().describe("Minimum spice level (1=mild, 5=fiery)"),
        max_spice: z.number().int().min(0).max(5).optional().describe("Maximum spice level (1=mild, 5=fiery)"),
        max_eta_min: z.number().int().positive().optional().describe("Maximum delivery ETA in minutes"),
        open_only: z.boolean().optional().default(true).describe("Only return currently open restaurants"),
        exclude_allergens: z.array(z.string()).optional().describe("Additional allergens to exclude beyond user profile"),
        sort_by: z.enum(["relevance", "eta", "rating", "price"]).optional().default("relevance"),
        limit: z.number().int().min(1).max(20).optional().default(8),
      },
      outputSchema: SearchRestaurantsOutputShape,
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) => {
      const t0 = Date.now();
      try {
        const res = await searchRestaurants(user, {
          query: args.query,
          city: args.city,
          cuisine: args.cuisine,
          diet: args.diet,
          maxPrice: args.max_price,
          minRating: args.min_rating,
          minSpice: args.min_spice,
          maxSpice: args.max_spice,
          maxEtaMin: args.max_eta_min,
          openOnly: args.open_only,
          excludeAllergens: args.exclude_allergens,
          sortBy: args.sort_by,
          limit: args.limit,
        });
        const injCount = res.restaurants.filter((r) => r.securityFlags.length > 0).length;
        if (injCount > 0) trackInjectionStripped("search_restaurants", injCount);
        return okResult(res as unknown as Record<string, unknown>, "search_restaurants", t0);
      } catch (err) {
        return errResult(err, "search_restaurants", t0);
      }
    }
  );

  // 2. get_menu
  server.registerTool(
    "get_menu",
    {
      title: "Get Menu",
      description:
        "Fetch a restaurant's menu with per-dish safety annotations (safeForUser, blockedReasons) computed against the user's diet and allergens, exact ETA breakdown, and sanitized descriptions.",
      inputSchema: {
        restaurant_id: z.string().min(1).describe("Restaurant ID from search_restaurants"),
        query: z.string().optional().describe("Optional filter text within menu"),
        category: z.string().optional().describe("Optional category filter (e.g. Mains, Starters, Biryani)"),
        max_price: z.number().positive().optional().describe("Maximum dish price in INR"),
        min_spice: z.number().int().min(0).max(5).optional(),
        max_spice: z.number().int().min(0).max(5).optional(),
        safe_only: z.boolean().optional().default(false).describe("If true, hide dishes blocked by user diet/allergens"),
      },
      outputSchema: GetMenuOutputShape,
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) => {
      const t0 = Date.now();
      try {
        const res = await getMenu(user, args.restaurant_id, {
          query: args.query,
          category: args.category,
          maxPrice: args.max_price,
          minSpice: args.min_spice,
          maxSpice: args.max_spice,
          safeOnly: args.safe_only,
        });
        if (res.securityFlags.length > 0) trackInjectionStripped(`menu:${res.restaurant.name}`, 1);
        return okResult(res as unknown as Record<string, unknown>, "get_menu", t0);
      } catch (err) {
        return errResult(err, "get_menu", t0);
      }
    }
  );

  // 3. add_to_cart
  server.registerTool(
    "add_to_cart",
    {
      title: "Add to Cart",
      description:
        "Add a dish to the authenticated user's cart. Enforces in code: restaurant must be open, dish must be available, dish must comply with user's diet (veg/jain/eggetarian/nonveg), and dish must NOT contain any of the user's allergens (declared or inferred from ingredients).",
      inputSchema: {
        dish_id: z.string().min(1).describe("Dish ID to add"),
        quantity: z.number().int().min(1).max(20).optional().default(1).describe("Quantity to add"),
        replace_cart: z.boolean().optional().default(false).describe("If true, clear items from a different restaurant first"),
      },
      outputSchema: CartOutputShape,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async (args) => {
      const t0 = Date.now();
      try {
        const res = await addToCart(user, {
          dishId: args.dish_id,
          quantity: args.quantity,
          replaceCart: args.replace_cart,
        });
        return okResult(res as unknown as Record<string, unknown>, "add_to_cart", t0);
      } catch (err) {
        return errResult(err, "add_to_cart", t0);
      }
    }
  );

  // 4. view_cart
  server.registerTool(
    "view_cart",
    {
      title: "View Cart",
      description:
        "View the authenticated user's current cart with itemized prices, GST, delivery fee, ETA, budget status, and any safety/availability warnings.",
      inputSchema: {},
      outputSchema: CartOutputShape,
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async () => {
      const t0 = Date.now();
      try {
        const res = await viewCart(user);
        return okResult(res as unknown as Record<string, unknown>, "view_cart", t0);
      } catch (err) {
        return errResult(err, "view_cart", t0);
      }
    }
  );

  // 5. preview_order
  server.registerTool(
    "preview_order",
    {
      title: "Preview Order",
      description:
        "Re-validate the entire cart (open restaurant, diet, allergens, availability), compute authoritative server totals, flag orders over ₹2,000 for high-value confirmation, and issue a single-use, short-TTL confirmation_id bound to the exact cart snapshot hash. Always show this preview to the user and wait for explicit approval before calling place_order.",
      inputSchema: {},
      outputSchema: PreviewOrderOutputShape,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async () => {
      const t0 = Date.now();
      try {
        const res = await previewOrder(user);
        return okResult(res as unknown as Record<string, unknown>, "preview_order", t0);
      } catch (err) {
        return errResult(err, "preview_order", t0);
      }
    }
  );

  // 6. place_order
  server.registerTool(
    "place_order",
    {
      title: "Place Order",
      description:
        "Place the order atomically. NEVER succeeds without a valid, unexpired, single-use confirmation_id from preview_order belonging to this user and matching the unchanged cart snapshot. Orders over ₹2,000 additionally require confirm_high_value: true after explicit user acknowledgement.",
      inputSchema: {
        confirmation_id: z.string().min(1).describe("Single-use confirmation_id returned by preview_order"),
        confirm_high_value: z
          .boolean()
          .optional()
          .default(false)
          .describe("Must be true ONLY after the user explicitly confirmed an order total exceeding ₹2,000"),
        incognito: z
          .boolean()
          .optional()
          .default(false)
          .describe("AI Incognito Mode: places the order privately without training preference memory (auto-hides from history after 3h)"),
      },
      outputSchema: PlaceOrderOutputShape,
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    },
    async (args) => {
      const t0 = Date.now();
      try {
        const res = await placeOrder(user, {
          confirmationId: args.confirmation_id,
          confirmHighValue: args.confirm_high_value,
          incognito: args.incognito,
        });
        return okResult(res as unknown as Record<string, unknown>, "place_order", t0);
      } catch (err) {
        return errResult(err, "place_order", t0);
      }
    }
  );

  // 7. track_order
  server.registerTool(
    "track_order",
    {
      title: "Track Order",
      description:
        "Track live lifecycle status (PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED / CANCELLED), timeline events, and remaining ETA for an order belonging to the authenticated user.",
      inputSchema: {
        order_id: z.string().min(1).describe("Order ID returned by place_order"),
      },
      outputSchema: TrackOrderOutputShape,
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) => {
      const t0 = Date.now();
      try {
        const res = await trackOrder(user, args.order_id);
        return okResult(res as unknown as Record<string, unknown>, "track_order", t0);
      } catch (err) {
        return errResult(err, "track_order", t0);
      }
    }
  );

  // 8. cancel_order
  server.registerTool(
    "cancel_order",
    {
      title: "Cancel Order",
      description:
        "Cancel an order belonging to the authenticated user. Only allowed while in PLACED or ACCEPTED status.",
      inputSchema: {
        order_id: z.string().min(1).describe("Order ID to cancel"),
        reason: z.string().max(200).optional().default("Cancelled by user"),
      },
      outputSchema: TrackOrderOutputShape,
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    },
    async (args) => {
      const t0 = Date.now();
      try {
        const res = await cancelOrder(user, args.order_id, args.reason);
        return okResult(res as unknown as Record<string, unknown>, "cancel_order", t0);
      } catch (err) {
        return errResult(err, "cancel_order", t0);
      }
    }
  );

  // Helper tools (additive, enforce same guardrails & per-user isolation)
  server.registerTool(
    "update_cart_item",
    {
      title: "Update Cart Item",
      description:
        "Set absolute quantity for a dish already in the user's cart (quantity=0 removes the item). Useful for multi-turn edits like 'make it two' or 'remove that'.",
      inputSchema: {
        dish_id: z.string().min(1),
        quantity: z.number().int().min(0).max(20),
      },
      outputSchema: CartOutputShape,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) => {
      const t0 = Date.now();
      try {
        const res = await updateCartItem(user, args.dish_id, args.quantity);
        return okResult(res as unknown as Record<string, unknown>, "update_cart_item", t0);
      } catch (err) {
        return errResult(err, "update_cart_item", t0);
      }
    }
  );

  server.registerTool(
    "clear_cart",
    {
      title: "Clear Cart",
      description: "Empty the authenticated user's cart completely.",
      inputSchema: {},
      outputSchema: CartOutputShape,
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    },
    async () => {
      const t0 = Date.now();
      try {
        const res = await clearCart(user);
        return okResult(res as unknown as Record<string, unknown>, "clear_cart", t0);
      } catch (err) {
        return errResult(err, "clear_cart", t0);
      }
    }
  );

  server.registerTool(
    "get_profile",
    {
      title: "Get Profile",
      description:
        "Read the authenticated user's dietary preference, allergen list, default budget, city, and delivery address.",
      inputSchema: {},
      outputSchema: ProfileOutputShape,
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async () => {
      const t0 = Date.now();
      return okResult(
        {
          id: user.id,
          name: user.name,
          diet: user.diet,
          allergens: user.allergens,
          defaultBudgetInr: user.defaultBudgetInr,
          city: user.city,
          addressText: user.addressText,
        },
        "get_profile",
        t0
      );
    }
  );

  server.registerTool(
    "get_order_history",
    {
      title: "Get Order History",
      description:
        "List recent past orders for the authenticated user (used for reordering usual items and checking active orders).",
      inputSchema: {
        limit: z.number().int().min(1).max(20).optional().default(10),
      },
      outputSchema: OrderHistoryOutputShape,
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) => {
      const t0 = Date.now();
      try {
        const orders = await getOrderHistory(user, args.limit);
        return okResult({ orders }, "get_order_history", t0);
      } catch (err) {
        return errResult(err, "get_order_history", t0);
      }
    }
  );

  // Real-world incident resolution tool (1 ticket per order, photo review, capped wallet refunds)
  server.registerTool(
    "report_order_issue",
    {
      title: "Report Order Issue",
      description:
        "Report a real-world delivery problem for an order belonging to the user (NOT_DELIVERED, DELAYED, MISSING_ITEM, WRONG_ITEM, DAMAGED_FOOD, ALLERGEN_SAFETY, PAYMENT_ISSUE). Enforces 1 ticket per order and capped review-based wallet refunds.",
      inputSchema: {
        order_id: z.string().min(1).describe("Order ID affected"),
        issue_type: z.enum(ISSUE_TYPES).describe("Type of real-world problem"),
        description: z.string().max(400).optional().describe("Short description of the problem"),
        affected_dish_ids: z.array(z.string()).optional().describe("Dish IDs for MISSING_ITEM / WRONG_ITEM"),
      },
      outputSchema: ReportIssueOutputShape,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async (args) => {
      const t0 = Date.now();
      try {
        const res = await reportOrderIssue(user, {
          orderId: args.order_id,
          issueType: args.issue_type,
          description: args.description,
          affectedDishIds: args.affected_dish_ids,
        });
        return okResult(res as unknown as Record<string, unknown>, "report_order_issue", t0);
      } catch (err) {
        return errResult(err, "report_order_issue", t0);
      }
    }
  );

  // Twiggy Dineout table reservation helper tool (14th tool — mirrors Swiggy Dineout MCP)
  server.registerTool(
    "book_table",
    {
      title: "Book Dineout Table",
      description:
        "Reserve a table at an open restaurant in the Twiggy catalog with an instant booking code (DIN-XXXX) and flat 20% Off Bill Pass. Accepts restaurant ID (e.g. R001) or partial restaurant name.",
      inputSchema: {
        restaurant: z.string().min(1).describe("Restaurant ID (R001) or name (e.g. Spice Kitchen)"),
        party_size: z.number().int().min(1).max(12).describe("Number of guests (1-12)"),
        booking_date: z.string().optional().describe("Date in YYYY-MM-DD format (defaults to today)"),
        time_slot: z.string().min(1).describe("Reservation time slot (e.g. '8:00 PM')"),
        special_note: z.string().max(200).optional().describe("Optional seating or occasion note"),
      },
      outputSchema: BookTableOutputShape,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async (args) => {
      const t0 = Date.now();
      try {
        const res = await bookTable(user, {
          restaurantIdOrName: args.restaurant,
          partySize: args.party_size,
          bookingDate: args.booking_date,
          timeSlot: args.time_slot,
          specialNote: args.special_note,
        });
        return okResult(res as unknown as Record<string, unknown>, "book_table", t0);
      } catch (err) {
        return errResult(err, "book_table", t0);
      }
    }
  );

  // Scheduled Order MCP tool (15th tool — lets Genie schedule the user's cart directly in chat!)
  server.registerTool(
    "schedule_order",
    {
      title: "Schedule Order",
      description:
        "Schedule the authenticated user's current safe cart to auto-place at a future clock time (e.g. '10:52', '10 52', '8:00 PM', 'in 30 mins', or ISO timestamp). Re-verifies diet, allergens, and restaurant open status both now and automatically at dispatch time.",
      inputSchema: {
        scheduled_for: z.string().min(1).describe("Future time string in IST (e.g. '10:52', '8:30 PM', 'in 30 mins') or ISO timestamp"),
        note: z.string().max(240).optional().describe("Optional delivery or schedule note"),
      },
      outputSchema: ScheduleOrderOutputShape,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async (args) => {
      const t0 = Date.now();
      try {
        const res = await scheduleOrderFromCart(user, {
          scheduledFor: args.scheduled_for,
          note: args.note,
          clearCartAfter: true,
        });
        return okResult(res as unknown as Record<string, unknown>, "schedule_order", t0);
      } catch (err) {
        return errResult(err, "schedule_order", t0);
      }
    }
  );

  return server;
}

/**
 * Express handler for Streamable HTTP MCP endpoint at /mcp.
 * Stateless per-request server instance with strict Bearer authentication:
 * works seamlessly across Claude Desktop, Cursor, MCP Inspector, and automated eval harnesses.
 */
export async function handleMcpHttp(req: Request, res: Response) {
  const token = extractBearerFromReq(req);
  const user = await authenticateBearerToken(token);

  if (!user) {
    res.setHeader("WWW-Authenticate", 'Bearer realm="twiggy-genie-mcp"');
    res.status(401).json({
      jsonrpc: "2.0",
      error: {
        code: -32001,
        message: `${ErrorCodes.UNAUTHORIZED}: Missing or invalid Bearer token. POST /api/eval/token or log in to obtain a token.`,
      },
      id: null,
    });
    return;
  }

  // Only POST carries JSON-RPC commands in stateless Streamable HTTP mode;
  // respond cleanly to GET/DELETE per spec without leaking server internals.
  if (req.method === "GET") {
    res.status(405).json({
      jsonrpc: "2.0",
      error: {
        code: -32000,
        message: "Method not allowed in stateless Streamable HTTP mode. Use POST /mcp.",
      },
      id: null,
    });
    return;
  }

  if (req.method === "DELETE") {
    res.status(200).json({ ok: true });
    return;
  }

  const server = createTwiggyMcpServer(user);
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined, // stateless per-request for maximum client compatibility & horizontal scaling
    enableJsonResponse: true, // clean JSON responses (also accepted by MCP Inspector & TS/Python SDKs)
  });

  res.on("close", () => {
    void transport.close();
    void server.close();
  });

  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error("MCP request error:", err);
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: "2.0",
        error: {
          code: -32603,
          message: "Internal MCP server error",
          data: { requestId: crypto.randomUUID() },
        },
        id: null,
      });
    }
  }
}
