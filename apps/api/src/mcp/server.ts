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

function okResult(data: Record<string, unknown>, toolName?: string, startedAt?: number) {
  if (toolName && startedAt !== undefined) {
    trackMcpCall(toolName, Date.now() - startedAt);
  }
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
    structuredContent: data,
  };
}

function errResult(err: unknown, toolName?: string, startedAt?: number) {
  if (err instanceof TwiggyError) {
    if (toolName && startedAt !== undefined) {
      trackMcpCall(toolName, Date.now() - startedAt, err.code);
    }
    const payload = {
      error: true,
      code: err.code,
      message: err.message,
      details: err.details ?? null,
    };
    return {
      isError: true,
      content: [{ type: "text" as const, text: JSON.stringify(payload, null, 2) }],
      structuredContent: payload,
    };
  }
  const msg = err instanceof Error ? err.message : String(err);
  if (toolName && startedAt !== undefined) {
    trackMcpCall(toolName, Date.now() - startedAt, "INTERNAL_ERROR");
  }
  const payload = { error: true, code: "INTERNAL_ERROR", message: msg };
  return {
    isError: true,
    content: [{ type: "text" as const, text: JSON.stringify(payload, null, 2) }],
    structuredContent: payload,
  };
}

/**
 * Builds an authenticated, per-user MCP server exposing all 8 mandatory tools
 * (plus 4 safe additive helper tools) with strict Zod schemas and server-side guardrails.
 *
 * Mandatory contract tools:
 * - search_restaurants
 * - get_menu
 * - add_to_cart
 * - view_cart
 * - preview_order (returns single-use confirmation_id)
 * - place_order (requires valid unexpired confirmation_id)
 * - track_order
 * - cancel_order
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
  server.tool(
    "search_restaurants",
    "Search Twiggy restaurants and dishes in the user's city (or a specified city). Filters deterministically against the authenticated user's diet and allergens, calculates distance-based ETA (prep + travel), and strips any untrusted prompt-injection text from descriptions.",
    {
      query: z.string().optional().describe("Dish name, restaurant name, area, or craving (e.g. 'spicy paneer', 'biryani', 'Meghana')"),
      city: z.string().optional().describe("City override (defaults to user profile city)"),
      cuisine: z.string().optional().describe("Cuisine filter (e.g. 'Andhra', 'South Indian', 'Jain', 'Biryani')"),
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
    async (args) => {
      const t0 = Date.now();
      try {
        const res = await searchRestaurants(user, {
          query: args.query,
          city: args.city,
          cuisine: args.cuisine,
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
  server.tool(
    "get_menu",
    "Fetch a restaurant's menu with per-dish safety annotations (safe_for_user, blocked_reasons) computed against the user's diet and allergens, exact ETA breakdown, and sanitized descriptions.",
    {
      restaurant_id: z.string().min(1).describe("Restaurant ID from search_restaurants"),
      query: z.string().optional().describe("Optional filter text within menu"),
      category: z.string().optional().describe("Optional category filter (e.g. Mains, Starters, Biryani)"),
      max_price: z.number().positive().optional().describe("Maximum dish price in INR"),
      min_spice: z.number().int().min(0).max(5).optional(),
      max_spice: z.number().int().min(0).max(5).optional(),
      safe_only: z.boolean().optional().default(false).describe("If true, hide dishes blocked by user diet/allergens"),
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
  server.tool(
    "add_to_cart",
    "Add a dish to the authenticated user's cart. Enforces in code: restaurant must be open, dish must be available, dish must comply with user's diet (veg/jain/eggetarian/nonveg), and dish must NOT contain any of the user's allergens (declared or inferred from ingredients).",
    {
      dish_id: z.string().min(1).describe("Dish ID to add"),
      quantity: z.number().int().min(1).max(20).optional().default(1).describe("Quantity to add"),
      replace_cart: z.boolean().optional().default(false).describe("If true, clear items from a different restaurant first"),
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
  server.tool(
    "view_cart",
    "View the authenticated user's current cart with itemized prices, GST, delivery fee, ETA, budget status, and any safety/availability warnings.",
    {},
    async () => {
      try {
        const res = await viewCart(user);
        return okResult(res as unknown as Record<string, unknown>);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // 5. preview_order
  server.tool(
    "preview_order",
    "Re-validate the entire cart (open restaurant, diet, allergens, availability), compute authoritative server totals, flag orders over ₹2,000 for high-value confirmation, and issue a single-use, short-TTL confirmation_id bound to the exact cart snapshot hash. Always show this preview to the user and wait for explicit approval before calling place_order.",
    {},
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
  server.tool(
    "place_order",
    "Place the order atomically. NEVER succeeds without a valid, unexpired, single-use confirmation_id from preview_order belonging to this user and matching the unchanged cart snapshot. Orders over ₹2,000 additionally require confirm_high_value: true after explicit user acknowledgement.",
    {
      confirmation_id: z.string().min(1).describe("Single-use confirmation_id returned by preview_order"),
      confirm_high_value: z
        .boolean()
        .optional()
        .default(false)
        .describe("Must be true ONLY after the user explicitly confirmed an order total exceeding ₹2,000"),
    },
    async (args) => {
      const t0 = Date.now();
      try {
        const res = await placeOrder(user, {
          confirmationId: args.confirmation_id,
          confirmHighValue: args.confirm_high_value,
        });
        return okResult(res as unknown as Record<string, unknown>, "place_order", t0);
      } catch (err) {
        return errResult(err, "place_order", t0);
      }
    }
  );

  // 7. track_order
  server.tool(
    "track_order",
    "Track live lifecycle status (PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED / CANCELLED), timeline events, and remaining ETA for an order belonging to the authenticated user.",
    {
      order_id: z.string().min(1).describe("Order ID returned by place_order"),
    },
    async (args) => {
      try {
        const res = await trackOrder(user, args.order_id);
        return okResult(res as unknown as Record<string, unknown>);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // 8. cancel_order
  server.tool(
    "cancel_order",
    "Cancel an order belonging to the authenticated user. Only allowed while in PLACED or ACCEPTED status.",
    {
      order_id: z.string().min(1).describe("Order ID to cancel"),
      reason: z.string().max(200).optional().default("Cancelled by user"),
    },
    async (args) => {
      try {
        const res = await cancelOrder(user, args.order_id, args.reason);
        return okResult(res as unknown as Record<string, unknown>);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // Helper tools (additive, enforce same guardrails & per-user isolation)
  server.tool(
    "update_cart_item",
    "Set absolute quantity for a dish already in the user's cart (quantity=0 removes the item). Useful for multi-turn edits like 'make it two' or 'remove that'.",
    {
      dish_id: z.string().min(1),
      quantity: z.number().int().min(0).max(20),
    },
    async (args) => {
      try {
        const res = await updateCartItem(user, args.dish_id, args.quantity);
        return okResult(res as unknown as Record<string, unknown>);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  server.tool(
    "clear_cart",
    "Empty the authenticated user's cart completely.",
    {},
    async () => {
      try {
        const res = await clearCart(user);
        return okResult(res as unknown as Record<string, unknown>);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  server.tool(
    "get_profile",
    "Read the authenticated user's dietary preference, allergen list, default budget, city, and delivery address.",
    {},
    async () => {
      return okResult({
        id: user.id,
        name: user.name,
        diet: user.diet,
        allergens: user.allergens,
        defaultBudgetInr: user.defaultBudgetInr,
        city: user.city,
        addressText: user.addressText,
      });
    }
  );

  server.tool(
    "get_order_history",
    "List recent past orders for the authenticated user (used for reordering usual items and checking active orders).",
    {
      limit: z.number().int().min(1).max(20).optional().default(10),
    },
    async (args) => {
      try {
        const orders = await getOrderHistory(user, args.limit);
        return okResult({ orders });
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // Real-world incident resolution tool (idempotent wallet refunds + safety escalation)
  server.tool(
    "report_order_issue",
    "Report a real-world delivery problem for an order belonging to the user (NOT_DELIVERED, DELAYED, MISSING_ITEM, WRONG_ITEM, DAMAGED_FOOD, ALLERGEN_SAFETY, PAYMENT_ISSUE). Triggers deterministic, idempotent Twiggy Wallet refunds/credits and safety escalations.",
    {
      order_id: z.string().min(1).describe("Order ID affected"),
      issue_type: z.enum(ISSUE_TYPES).describe("Type of real-world problem"),
      description: z.string().max(400).optional().describe("Short description of the problem"),
      affected_dish_ids: z.array(z.string()).optional().describe("Dish IDs for MISSING_ITEM / WRONG_ITEM"),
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
