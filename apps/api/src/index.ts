import dotenv from "dotenv";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __envDir = path.dirname(fileURLToPath(import.meta.url));
dotenv.config();
dotenv.config({ path: path.resolve(__envDir, "../../../.env") });
import express, { type Request, type Response, type NextFunction } from "express";
import cors from "cors";
import { and, asc, count, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import {
  ErrorCodes,
  EvalTokenRequestSchema,
  evaluateDishSafety,
  LoginRequestSchema,
  normalizeAllergens,
  normalizeDiet,
  resolveCity,
  SignupRequestSchema,
  TwiggyError,
  UpdateProfileSchema,
} from "@twiggy/shared";
import {
  getTelemetrySnapshot,
  trackAuthEvent,
  trackHttpRequest,
  trackRateLimit,
} from "./services/telemetry.js";
import { getDb, getDbMode, initDatabase, schema } from "./db/index.js";
import { seedDatabase } from "./db/seed.js";
import {
  createEvalUserWithToken,
  hashPassword,
  issueAuthToken,
  requireAuth,
  revokeBearerToken,
  toPublicProfile,
  verifyPassword,
  type AuthedRequest,
} from "./services/auth.js";
import {
  addToCart,
  cancelOrder,
  clearCart,
  getMenu,
  getOrderHistory,
  getUserPreferenceMemory,
  placeOrder,
  previewOrder,
  searchRestaurants,
  trackOrder,
  updateCartItem,
  viewCart,
} from "./services/commerce.js";
import { advanceOrderStatus, orderEventBus, startOrderSimulator, type OrderUpdateEvent } from "./services/orderEvents.js";
import { dispatchDueScheduledOrders } from "./services/scheduledOrders.js";
import { checkRateLimit, getRateLimitBackend } from "./services/rateLimit.js";
import { getSchedulerBackend, scheduleQStashDispatch, verifyQStashSignature } from "./services/qstash.js";
import { getContextualSuggestions } from "./services/weather.js";
import { bookTable, cancelTableBooking, listTableBookings } from "./services/dineout.js";
import {
  addTicketMessage,
  getWalletSummary,
  ISSUE_TYPES,
  listSupportTickets,
  reportOrderIssue,
  reviewSupportTicket,
} from "./services/support.js";
import { handleMcpHttp } from "./mcp/server.js";
import { getGeminiKeyPoolStatus, runGenieTurn } from "./agent/genieAgent.js";
import groupOrderRouter from "./routes/groupOrders.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIST_DIR = path.resolve(__dirname, "../../web/dist");

const app = express();
app.disable("x-powered-by");
const PORT = Number(process.env.PORT ?? 3000) || 3000;
const HOST = process.env.HOST ?? "0.0.0.0";

// Lightweight security headers (preserves microphone=(self) for Voice Ordering STT)
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  res.setHeader("Permissions-Policy", "camera=(), geolocation=(), payment=(), microphone=(self)");
  if (process.env.NODE_ENV === "production" || req.headers["x-forwarded-proto"] === "https") {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  next();
});

app.use(
  cors({
    origin: true,
    credentials: true,
    allowedHeaders: ["Content-Type", "Authorization", "Mcp-Session-Id", "Last-Event-ID"],
    exposedHeaders: ["Mcp-Session-Id"],
  })
);
app.use(
  express.json({
    limit: "6mb",
    verify: (req, _res, buf) => {
      (req as Request & { rawBody?: string }).rawBody = buf.toString("utf8");
    },
  })
);

// Request ID tracing + distributed rate limiter (Upstash Redis REST when configured, memory fallback locally)
app.use(async (req, res, next) => {
  const reqId = `req_${crypto.randomBytes(5).toString("hex")}`;
  res.setHeader("X-Request-Id", reqId);
  if (req.path.startsWith("/api/") || req.path.startsWith("/mcp")) {
    trackHttpRequest();
    const ip = String(req.ip ?? req.socket.remoteAddress ?? "anon");
    const isInternalMcpLoopback =
      req.path.startsWith("/mcp") &&
      (ip === "127.0.0.1" || ip === "::1" || ip === "::ffff:127.0.0.1") &&
      !req.headers["x-forwarded-for"];
    const authHdr = typeof req.headers.authorization === "string" ? req.headers.authorization : "";
    const key = authHdr
      ? `tok:${crypto.createHash("sha256").update(authHdr).digest("hex").slice(0, 12)}`
      : `ip:${ip}`;
    const maxReqPerMin = isInternalMcpLoopback ? 2000 : 240;
    const rl = await checkRateLimit(key, maxReqPerMin, 60);
    res.setHeader("X-RateLimit-Limit", String(rl.limit));
    res.setHeader("X-RateLimit-Remaining", String(rl.remaining));
    res.setHeader("X-RateLimit-Reset", String(rl.resetSec));
    res.setHeader("X-RateLimit-Backend", rl.backend);
    if (!rl.allowed) {
      trackRateLimit(key);
      res.status(429).json({
        error: "RATE_LIMITED",
        message: "Too many requests. Please slow down briefly.",
      });
      return;
    }
  }
  next();
});

// ─── Health & Readiness (live DB SELECT 1 ping) ────────────────────────────
app.get("/api/health", async (_req, res) => {
  try {
    await getDb().execute(sql`SELECT 1`);
    res.json({
      ok: true,
      dbReady: true,
      service: "twiggy-genie-api",
      dbMode: getDbMode(),
      mcpEndpoint: "/mcp",
      uptimeSec: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    res.status(503).json({
      ok: false,
      dbReady: false,
      service: "twiggy-genie-api",
      error: err instanceof Error ? err.message : "Database unavailable",
    });
  }
});

app.get("/api/system/architecture", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const db = getDb();
    const [restCountRows, dishCountRows, allRests, flaggedDishRows] = await Promise.all([
      db.select({ n: count() }).from(schema.restaurants),
      db.select({ n: count() }).from(schema.dishes),
      db
        .select({
          city: schema.restaurants.city,
          isOpen: schema.restaurants.isOpen,
          injectionFlags: schema.restaurants.injectionFlags,
        })
        .from(schema.restaurants),
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(schema.dishes)
        .where(sql`jsonb_array_length(${schema.dishes.injectionFlags}) > 0`),
    ]);
    const restCountRow = restCountRows[0];
    const dishCountRow = dishCountRows[0];

    const flaggedRests = allRests.filter((r) => (r.injectionFlags?.length ?? 0) > 0).length;
    const closedRests = allRests.filter((r) => !r.isOpen).length;
    const flaggedDishes = Number(flaggedDishRows[0]?.n ?? 0);

    const geminiKeyPool = getGeminiKeyPoolStatus();
    const hasGemini = geminiKeyPool.length > 0;
    const geminiKeyCount = geminiKeyPool.length;

    const llmActive = Boolean(
      hasGemini ||
        process.env.GROQ_API_KEY?.trim() ||
        process.env.OPENROUTER_API_KEY?.trim() ||
        process.env.OPENAI_API_KEY?.trim()
    );
    const activeModel = hasGemini
      ? process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite"
      : process.env.GROQ_API_KEY?.trim()
        ? process.env.GROQ_MODEL?.trim() || "llama-3.3-70b-versatile"
        : process.env.OPENAI_API_KEY?.trim()
          ? process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini"
          : "twiggy-smart-planner-v1";

    res.json({
      runtime: {
        dbMode: getDbMode(),
        nodeVersion: process.version,
        uptimeSec: Math.round(process.uptime()),
        llmActive,
        activeModel,
        geminiKeyCount,
        geminiKeyPool,
        fallbackChain: hasGemini
          ? [activeModel, "gemini-3.5-flash", "gemini-3-flash-preview"]
          : [activeModel],
        highValueThresholdInr: Number(process.env.HIGH_VALUE_THRESHOLD_INR ?? 2000),
        confirmationTtlMinutes: Number(process.env.CONFIRMATION_TTL_MINUTES ?? 10),
        orderSimIntervalMs: Number(process.env.ORDER_SIM_INTERVAL_MS ?? 15000),
        rateLimitBackend: getRateLimitBackend(),
        schedulerBackend: getSchedulerBackend(),
        searchBackend: "hybrid-bm25-vector-rrf",
      },
      catalog: {
        restaurants: Number(restCountRow?.n ?? 0),
        openRestaurants: Number(restCountRow?.n ?? 0) - closedRests,
        closedRestaurants: closedRests,
        dishes: Number(dishCountRow?.n ?? 0),
        cities: 6,
        flaggedInjectionsInCatalog: flaggedRests + flaggedDishes,
        flaggedRestaurants: flaggedRests,
        flaggedDishes,
      },
      telemetry: getTelemetrySnapshot(),
      mcpTools: [
        { name: "search_restaurants", category: "Discovery", mandatory: true, guards: ["Diet filter", "Allergen filter", "Prompt sanitizer", "Haversine ETA"] },
        { name: "get_menu", category: "Discovery", mandatory: true, guards: ["Per-dish safety tags", "Prompt sanitizer"] },
        { name: "add_to_cart", category: "Cart", mandatory: true, guards: ["Open restaurant", "Hard diet block", "Hard allergen scan"] },
        { name: "view_cart", category: "Cart", mandatory: true, guards: ["Live staleness check", "Budget meter", "Authoritative total"] },
        { name: "preview_order", category: "Checkout", mandatory: true, guards: ["CSPRNG confirmation_id", "SHA-256 cart hash", "10m TTL", ">₹2,000 flag"] },
        { name: "place_order", category: "Checkout", mandatory: true, guards: ["Atomic single-use TX", "TOCTOU hash verify", "High-value confirm gate", "Owner isolation"] },
        { name: "track_order", category: "Lifecycle", mandatory: true, guards: ["Owner isolation", "Live SSE timeline"] },
        { name: "cancel_order", category: "Lifecycle", mandatory: true, guards: ["PLACED/ACCEPTED only", "Owner isolation"] },
        { name: "update_cart_item", category: "Helper", mandatory: false, guards: ["Owner isolation", "Qty clamp 0..20"] },
        { name: "clear_cart", category: "Helper", mandatory: false, guards: ["Owner isolation"] },
        { name: "get_profile", category: "Helper", mandatory: false, guards: ["Read-only profile"] },
        { name: "get_order_history", category: "Helper", mandatory: false, guards: ["Owner isolation", "AI Incognito 3h window"] },
        { name: "book_table", category: "Dineout", mandatory: false, guards: ["Open restaurant check", "Party size 1..12", "409 slot-clash guard", "Instant DIN-XXXX 20% pass"] },
        { name: "schedule_order", category: "Scheduling", mandatory: false, guards: ["IST clock parser", "Open & safety re-check", "FK-safe atomic dispatch", "Live notification"] },
        { name: "report_order_issue", category: "Support", mandatory: false, guards: ["Idempotent wallet refund", "Duplicate ticket guard", "Critical safety escalation"] },
      ],
    });
  } catch (err) {
    next(err);
  }
});

// Live Safety Impact Preview for the dedicated Profile page
app.get("/api/profile/safety-stats", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const db = getDb();
    const user = req.user!;
    const city = typeof req.query.city === "string" ? resolveCity(req.query.city).name : user.city;
    const diet = typeof req.query.diet === "string" ? normalizeDiet(req.query.diet) : user.diet;
    const allergens =
      typeof req.query.allergens === "string"
        ? normalizeAllergens(req.query.allergens.split(",").filter(Boolean))
        : user.allergens;

    const restRows = await db
      .select({ id: schema.restaurants.id })
      .from(schema.restaurants)
      .where(and(eq(schema.restaurants.city, city), eq(schema.restaurants.isOpen, true)));
    const restIds = new Set(restRows.map((r) => r.id));

    const dishRows = await db.select().from(schema.dishes);
    const cityDishes = dishRows.filter((d) => restIds.has(d.restaurantId) && d.isAvailable);

    let safe = 0;
    let blockedByDiet = 0;
    let blockedByAllergen = 0;
    for (const d of cityDishes) {
      const ev = evaluateDishSafety(
        { diet, allergens },
        { id: d.id, name: d.name, description: d.descriptionSanitized, diet: d.diet, jainFriendly: d.jainFriendly, allergens: d.allergens }
      );
      if (ev.safe) {
        safe++;
      } else {
        if (ev.reasons.some((r) => r.code === ErrorCodes.DIET_VIOLATION)) blockedByDiet++;
        if (ev.reasons.some((r) => r.code === ErrorCodes.ALLERGEN_VIOLATION)) blockedByAllergen++;
      }
    }

    res.json({
      city,
      diet,
      allergens,
      openRestaurants: restIds.size,
      totalDishes: cityDishes.length,
      safeDishes: safe,
      blockedDishes: cityDishes.length - safe,
      blockedByDiet,
      blockedByAllergen,
    });
  } catch (err) {
    next(err);
  }
});

// ─── REQUIRED EVAL CONTRACT: POST /api/eval/token ──────────────────────────
app.post("/api/eval/token", async (req, res, next) => {
  try {
    const parsed = EvalTokenRequestSchema.parse(req.body ?? {});
    const result = await createEvalUserWithToken(parsed);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

// ─── Auth & Profile (M1) ───────────────────────────────────────────────────
app.post("/api/auth/signup", async (req, res, next) => {
  try {
    const body = SignupRequestSchema.parse(req.body);
    const db = getDb();
    const email = body.email.trim().toLowerCase();
    const existing = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.email, email))
      .limit(1);
    if (existing.length > 0) {
      throw new TwiggyError(ErrorCodes.VALIDATION_ERROR, "Email is already registered.", 409);
    }
    const city = resolveCity(body.city);
    const userId = `usr_${crypto.randomBytes(8).toString("hex")}`;
    const [created] = await db
      .insert(schema.users)
      .values({
        id: userId,
        email,
        passwordHash: hashPassword(body.password),
        name: body.name.trim(),
        diet: normalizeDiet(body.diet),
        allergens: normalizeAllergens(body.allergens),
        defaultBudgetInr: Math.round(body.defaultBudgetInr),
        city: city.name,
        addressText: body.addressText?.trim() || city.defaultAddress,
        lat: city.lat,
        lng: city.lng,
        isEvalUser: false,
      })
      .returning();

    const { token } = await issueAuthToken(userId, "signup", 14);
    res.status(201).json({ token, user: toPublicProfile(created) });
  } catch (err) {
    next(err);
  }
});

app.post("/api/auth/login", async (req, res, next) => {
  try {
    const body = LoginRequestSchema.parse(req.body);
    const db = getDb();
    const email = body.email.trim().toLowerCase();
    const rows = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.email, email))
      .limit(1);
    if (rows.length === 0 || !verifyPassword(body.password, rows[0].passwordHash)) {
      throw new TwiggyError(ErrorCodes.UNAUTHORIZED, "Invalid email or password.", 401);
    }
    const { token } = await issueAuthToken(rows[0].id, "login", 14);
    res.json({ token, user: toPublicProfile(rows[0]) });
  } catch (err) {
    next(err);
  }
});

app.get("/api/auth/me", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const memory = await getUserPreferenceMemory(req.user!);
    res.json({ user: req.user, memory });
  } catch (err) {
    next(err);
  }
});

app.post("/api/auth/logout", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const revoked = await revokeBearerToken(req.bearerToken);
    trackAuthEvent("Token revoked", `User ${req.user!.name} signed out cleanly.`);
    res.json({ ok: true, revoked });
  } catch (err) {
    next(err);
  }
});

// Reorder a past order safely into cart (still runs every diet/allergen/closed check!)
app.post("/api/orders/:id/reorder", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const past = await trackOrder(req.user!, String(req.params.id));
    await clearCart(req.user!);
    let added = 0;
    const skipped: Array<{ name: string; reason: string }> = [];
    for (const item of past.items) {
      try {
        await addToCart(req.user!, { dishId: item.dishId, quantity: item.quantity, replaceCart: true });
        added++;
      } catch (e) {
        skipped.push({ name: item.name, reason: e instanceof Error ? e.message : "Blocked" });
      }
    }
    res.json({ added, skipped, cart: await viewCart(req.user!) });
  } catch (err) {
    next(err);
  }
});

app.patch("/api/auth/profile", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const body = UpdateProfileSchema.parse(req.body);
    const db = getDb();
    const current = req.user!;
    const nextCity = body.city ? resolveCity(body.city) : resolveCity(current.city);

    const [updated] = await db
      .update(schema.users)
      .set({
        name: body.name?.trim() ?? current.name,
        diet: body.diet ? normalizeDiet(body.diet) : current.diet,
        allergens: body.allergens ? normalizeAllergens(body.allergens) : current.allergens,
        defaultBudgetInr: body.defaultBudgetInr
          ? Math.round(body.defaultBudgetInr)
          : current.defaultBudgetInr,
        city: nextCity.name,
        addressText: body.addressText?.trim() ?? (body.city ? nextCity.defaultAddress : current.addressText),
        lat: body.lat ?? (body.city ? nextCity.lat : current.lat),
        lng: body.lng ?? (body.city ? nextCity.lng : current.lng),
        updatedAt: new Date(),
      })
      .where(eq(schema.users.id, current.id))
      .returning();

    res.json({ user: toPublicProfile(updated) });
  } catch (err) {
    next(err);
  }
});

// ─── Contextual Weather & Time-of-Day Suggestions (Bonus) ──────────────────
app.get("/api/suggestions/context", async (req, res, next) => {
  try {
    const city = String(req.query.city ?? "Bengaluru");
    res.json(await getContextualSuggestions(city));
  } catch (err) {
    next(err);
  }
});

// ─── Commerce API (M2) ─────────────────────────────────────────────────────
app.get("/api/restaurants", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const q = req.query;
    const result = await searchRestaurants(req.user!, {
      city: typeof q.city === "string" ? q.city : undefined,
      query: typeof q.query === "string" ? q.query : undefined,
      cuisine: typeof q.cuisine === "string" ? q.cuisine : undefined,
      diet: typeof q.diet === "string" ? q.diet : undefined,
      maxPrice: q.maxPrice ? Number(q.maxPrice) : undefined,
      minRating: q.minRating ? Number(q.minRating) : undefined,
      minSpice: q.minSpice !== undefined ? Number(q.minSpice) : undefined,
      maxSpice: q.maxSpice !== undefined ? Number(q.maxSpice) : undefined,
      maxEtaMin: q.maxEtaMin ? Number(q.maxEtaMin) : undefined,
      openOnly: q.openOnly !== "false",
      sortBy:
        q.sortBy === "eta" || q.sortBy === "rating" || q.sortBy === "price"
          ? q.sortBy
          : "relevance",
      limit: q.limit ? Number(q.limit) : 12,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

app.get("/api/restaurants/:id/menu", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const q = req.query;
    const result = await getMenu(req.user!, String(req.params.id), {
      query: typeof q.query === "string" ? q.query : undefined,
      category: typeof q.category === "string" ? q.category : undefined,
      maxPrice: q.maxPrice ? Number(q.maxPrice) : undefined,
      safeOnly: q.safeOnly === "true",
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

app.get("/api/cart", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    res.json(await viewCart(req.user!));
  } catch (err) {
    next(err);
  }
});

app.post("/api/cart/items", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const body = z
      .object({
        dishId: z.string().min(1),
        quantity: z.number().int().min(1).max(20).optional().default(1),
        replaceCart: z.boolean().optional().default(false),
      })
      .parse(req.body);
    res.status(201).json(await addToCart(req.user!, body));
  } catch (err) {
    next(err);
  }
});

app.patch("/api/cart/items/:dishId", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const body = z.object({ quantity: z.number().int().min(0).max(20) }).parse(req.body);
    res.json(await updateCartItem(req.user!, String(req.params.dishId), body.quantity));
  } catch (err) {
    next(err);
  }
});

app.delete("/api/cart", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    res.json(await clearCart(req.user!));
  } catch (err) {
    next(err);
  }
});

app.post("/api/orders/preview", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    res.json(await previewOrder(req.user!));
  } catch (err) {
    next(err);
  }
});

app.post("/api/orders", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const body = z
      .object({
        confirmationId: z.string().min(1),
        confirmHighValue: z.boolean().optional().default(false),
        incognito: z.boolean().optional().default(false),
      })
      .parse(req.body);
    res.status(201).json(await placeOrder(req.user!, body));
  } catch (err) {
    next(err);
  }
});

app.get("/api/orders", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    await dispatchDueScheduledOrders(req.user!.id).catch(() => {});
    res.json({ orders: await getOrderHistory(req.user!, 20) });
  } catch (err) {
    next(err);
  }
});

// Scheduled Orders (registered BEFORE /api/orders/:id so "scheduled" is never parsed as an order ID!)
app.get("/api/orders/scheduled", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    await dispatchDueScheduledOrders(req.user!.id).catch(() => {});
    const db = getDb();
    const rows = await db
      .select()
      .from(schema.scheduledOrders)
      .where(and(eq(schema.scheduledOrders.userId, req.user!.id), eq(schema.scheduledOrders.status, "SCHEDULED")))
      .orderBy(asc(schema.scheduledOrders.scheduledFor));
    res.json({
      scheduled: rows.map((r) => ({
        id: r.id,
        restaurantId: r.restaurantId,
        restaurantName: r.restaurantName,
        items: r.items,
        totalInr: r.totalInr,
        addressText: r.addressText,
        scheduledFor: r.scheduledFor.toISOString(),
        note: r.note,
        status: r.status,
        createdAt: r.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    next(err);
  }
});

app.post("/api/orders/schedule", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const body = z
      .object({
        scheduledFor: z.string().min(1),
        note: z.string().max(240).optional(),
        clearCart: z.boolean().optional().default(true),
      })
      .parse(req.body);

    const when = new Date(body.scheduledFor);
    if (Number.isNaN(when.getTime()) || when.getTime() < Date.now() + 60_000) {
      throw new TwiggyError(ErrorCodes.VALIDATION_ERROR, "Please pick a scheduled time at least 1 minute in the future.", 400);
    }
    const cartState = await viewCart(req.user!);
    if (cartState.isEmpty || !cartState.restaurant) {
      throw new TwiggyError(ErrorCodes.CART_EMPTY, "Your bag is empty — add safe dishes before scheduling!", 400);
    }
    const unsafe = cartState.items.find((i) => !i.safeForUser);
    if (unsafe) {
      throw new TwiggyError(ErrorCodes.ALLERGEN_VIOLATION, `Cannot schedule unsafe item: ${unsafe.name}.`, 400);
    }

    const db = getDb();
    const id = `sch_${crypto.randomBytes(6).toString("hex")}`;
    const [created] = await db
      .insert(schema.scheduledOrders)
      .values({
        id,
        userId: req.user!.id,
        restaurantId: cartState.restaurant.id,
        restaurantName: cartState.restaurant.name,
        items: cartState.items.map((it) => ({
          dishId: it.dishId,
          name: it.name,
          quantity: it.quantity,
          unitPriceInr: it.unitPriceInr,
          lineTotalInr: it.lineTotalInr,
        })),
        totalInr: cartState.totalInr,
        addressText: req.user!.addressText,
        scheduledFor: when,
        note: body.note?.trim() || null,
        status: "SCHEDULED",
      })
      .returning();

    if (body.clearCart) {
      await clearCart(req.user!);
    }

    const qstashDispatch = await scheduleQStashDispatch(created.id, when);

    res.status(201).json({
      scheduled: {
        id: created.id,
        restaurantId: created.restaurantId,
        restaurantName: created.restaurantName,
        items: created.items,
        totalInr: created.totalInr,
        addressText: created.addressText,
        scheduledFor: created.scheduledFor.toISOString(),
        note: created.note,
        status: created.status,
        createdAt: created.createdAt.toISOString(),
      },
      dispatch: qstashDispatch,
    });
  } catch (err) {
    next(err);
  }
});

// Internal Upstash QStash webhook target for delayed scheduled-order dispatch (fails closed 401!)
app.post("/api/internal/scheduled-dispatch", async (req, res, next) => {
  try {
    const rawBody = (req as Request & { rawBody?: string }).rawBody ?? JSON.stringify(req.body ?? {});
    const sigHdr =
      typeof req.headers["upstash-signature"] === "string"
        ? req.headers["upstash-signature"]
        : undefined;
    const verified = verifyQStashSignature(sigHdr, rawBody);
    if (!verified.ok) {
      res.status(401).json({ error: "UNAUTHORIZED", message: verified.error ?? "Invalid QStash signature." });
      return;
    }
    const dispatched = await dispatchDueScheduledOrders();
    res.json({ ok: true, dispatched });
  } catch (err) {
    next(err);
  }
});

app.delete("/api/orders/scheduled/:id", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const db = getDb();
    const id = String(req.params.id);
    const updated = await db
      .update(schema.scheduledOrders)
      .set({ status: "CANCELLED" })
      .where(and(eq(schema.scheduledOrders.id, id), eq(schema.scheduledOrders.userId, req.user!.id)))
      .returning();
    if (updated.length === 0) {
      throw new TwiggyError(ErrorCodes.NOT_FOUND, "Scheduled order not found.", 404);
    }
    res.json({ cancelled: true, id });
  } catch (err) {
    next(err);
  }
});

app.get("/api/orders/:id", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    res.json(await trackOrder(req.user!, String(req.params.id)));
  } catch (err) {
    next(err);
  }
});

app.post("/api/orders/:id/cancel", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const body = z.object({ reason: z.string().max(200).optional() }).parse(req.body ?? {});
    res.json(await cancelOrder(req.user!, String(req.params.id), body.reason));
  } catch (err) {
    next(err);
  }
});

// Helper endpoint to advance an order immediately (handy for live demos & automated lifecycle tests)
app.post("/api/orders/:id/advance", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const id = String(req.params.id);
    await trackOrder(req.user!, id); // enforces ownership!
    const ev = await advanceOrderStatus(id);
    res.json({ advanced: Boolean(ev), order: await trackOrder(req.user!, id) });
  } catch (err) {
    next(err);
  }
});

// G3 — Real-time SSE Order Tracking Stream pushed straight into Genie Chat
app.get("/api/orders/:id/stream", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const orderId = String(req.params.id);
    const snapshot = await trackOrder(req.user!, orderId); // enforces ownership!

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();

    const send = (event: string, data: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    send("snapshot", snapshot);

    const onUpdate = (ev: OrderUpdateEvent) => {
      send("update", ev);
    };
    orderEventBus.on(`order:${orderId}`, onUpdate);

    const heartbeat = setInterval(() => {
      res.write(": ping\n\n");
    }, 15000);

    req.on("close", () => {
      clearInterval(heartbeat);
      orderEventBus.off(`order:${orderId}`, onUpdate);
    });
  } catch (err) {
    next(err);
  }
});

// ─── Twiggy Dineout (Table Booking API) ───────────────────────────────────
app.get("/api/dineout/bookings", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    res.json({ bookings: await listTableBookings(req.user!) });
  } catch (err) {
    next(err);
  }
});

app.post("/api/dineout/bookings", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const body = z
      .object({
        restaurantIdOrName: z.string().min(1),
        partySize: z.number().int().min(1).max(12),
        bookingDate: z.string().optional(),
        timeSlot: z.string().min(1),
        specialNote: z.string().max(200).optional(),
      })
      .parse(req.body);
    res.status(201).json({ booking: await bookTable(req.user!, body) });
  } catch (err) {
    next(err);
  }
});

app.delete("/api/dineout/bookings/:id", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    res.json({ booking: await cancelTableBooking(req.user!, String(req.params.id)) });
  } catch (err) {
    next(err);
  }
});

// ─── Real-World Support, Refunds & Wallet Ledger ───────────────────────────
app.get("/api/wallet", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    res.json(await getWalletSummary(req.user!.id));
  } catch (err) {
    next(err);
  }
});

app.get("/api/support/tickets", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    res.json({ tickets: await listSupportTickets(req.user!.id) });
  } catch (err) {
    next(err);
  }
});

app.post("/api/support/tickets", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const body = z
      .object({
        orderId: z.string().min(1),
        issueType: z.enum(ISSUE_TYPES),
        description: z.string().max(600).optional(),
        affectedDishIds: z.array(z.string()).optional(),
        evidencePhotos: z
          .array(z.object({ name: z.string().max(80), dataUrl: z.string() }))
          .max(3)
          .optional(),
      })
      .parse(req.body);
    const result = await reportOrderIssue(req.user!, body);
    res.status(result.duplicate ? 200 : 201).json(result);
  } catch (err) {
    next(err);
  }
});

app.post("/api/support/tickets/:id/messages", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const body = z
      .object({
        body: z.string().max(600).default(""),
        photos: z
          .array(z.object({ name: z.string().max(80), dataUrl: z.string() }))
          .max(3)
          .optional(),
      })
      .parse(req.body);
    const ticket = await addTicketMessage(req.user!, String(req.params.id), body);
    res.status(201).json({ ticket });
  } catch (err) {
    next(err);
  }
});

// Ops Specialist review endpoint (explicitly approves full/partial refund, requests more info, or rejects!)
app.post("/api/support/tickets/:id/review", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const body = z
      .object({
        decision: z.enum(["APPROVE_FULL", "APPROVE_PARTIAL", "REQUEST_INFO", "REJECT"]),
        partialAmountInr: z.number().min(0).optional(),
        note: z.string().max(400).default("Reviewed by Twiggy Ops"),
      })
      .parse(req.body);
    res.json(await reviewSupportTicket(req.user!, String(req.params.id), body));
  } catch (err) {
    next(err);
  }
});

// ─── Bonus: Group Orders ───────────────────────────────────────────────────
app.use("/api/group-orders", groupOrderRouter);

// ─── Genie Chat Conversations (M4 + G1 Streaming SSE) ─────────────────────
app.get("/api/conversations", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const db = getDb();
    const rows = await db
      .select()
      .from(schema.conversations)
      .where(
        and(
          eq(schema.conversations.userId, req.user!.id),
          sql`EXISTS (SELECT 1 FROM ${schema.messages} WHERE ${schema.messages.conversationId} = ${schema.conversations.id})`
        )
      )
      .orderBy(desc(schema.conversations.updatedAt))
      .limit(25);
    res.json({ conversations: rows });
  } catch (err) {
    next(err);
  }
});

app.post("/api/conversations", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const db = getDb();
    const id = `conv_${crypto.randomBytes(8).toString("hex")}`;
    const [created] = await db
      .insert(schema.conversations)
      .values({
        id,
        userId: req.user!.id,
        title: String(req.body?.title ?? "New Order Chat").slice(0, 80),
      })
      .returning();
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

app.get("/api/conversations/:id", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const db = getDb();
    const id = String(req.params.id);
    const [convRows, msgs] = await Promise.all([
      db
        .select()
        .from(schema.conversations)
        .where(and(eq(schema.conversations.id, id), eq(schema.conversations.userId, req.user!.id)))
        .limit(1),
      db
        .select()
        .from(schema.messages)
        .where(eq(schema.messages.conversationId, id))
        .orderBy(asc(schema.messages.createdAt)),
    ]);
    if (convRows.length === 0) {
      throw new TwiggyError(ErrorCodes.NOT_FOUND, "Conversation not found.", 404);
    }
    res.json({ conversation: convRows[0], messages: msgs });
  } catch (err) {
    next(err);
  }
});

app.delete("/api/conversations/:id", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const db = getDb();
    const id = String(req.params.id);
    const convRows = await db
      .select({ id: schema.conversations.id })
      .from(schema.conversations)
      .where(and(eq(schema.conversations.id, id), eq(schema.conversations.userId, req.user!.id)))
      .limit(1);
    if (convRows.length === 0) {
      throw new TwiggyError(ErrorCodes.NOT_FOUND, "Conversation not found.", 404);
    }
    await db.delete(schema.messages).where(eq(schema.messages.conversationId, id));
    await db
      .delete(schema.conversations)
      .where(and(eq(schema.conversations.id, id), eq(schema.conversations.userId, req.user!.id)));
    res.json({ deleted: true, id });
  } catch (err) {
    next(err);
  }
});

app.delete("/api/conversations", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const db = getDb();
    const rows = await db
      .select({ id: schema.conversations.id })
      .from(schema.conversations)
      .where(eq(schema.conversations.userId, req.user!.id));
    for (const r of rows) {
      await db.delete(schema.messages).where(eq(schema.messages.conversationId, r.id));
    }
    await db.delete(schema.conversations).where(eq(schema.conversations.userId, req.user!.id));
    res.json({ deleted: true, count: rows.length });
  } catch (err) {
    next(err);
  }
});

app.post("/api/conversations/:id/messages", requireAuth, async (req: AuthedRequest, res, next) => {
  const convId = String(req.params.id);
  const wantStream = req.headers.accept?.includes("text/event-stream") || req.query.stream === "true";

  try {
    const body = z
      .object({
        message: z.string().min(1).max(1000),
        uiAction: z.enum(["confirm_order", "confirm_high_value"]).nullable().optional(),
        incognito: z.boolean().optional(),
      })
      .parse(req.body);

    const db = getDb();
    const convRows = await db
      .select()
      .from(schema.conversations)
      .where(and(eq(schema.conversations.id, convId), eq(schema.conversations.userId, req.user!.id)))
      .limit(1);
    if (convRows.length === 0) {
      throw new TwiggyError(ErrorCodes.NOT_FOUND, "Conversation not found.", 404);
    }
    const conv = convRows[0];

    const historyRows = await db
      .select()
      .from(schema.messages)
      .where(eq(schema.messages.conversationId, convId))
      .orderBy(asc(schema.messages.createdAt));

    // Persist user message immediately
    await db.insert(schema.messages).values({
      id: `msg_${crypto.randomBytes(6).toString("hex")}`,
      conversationId: convId,
      role: "user",
      content: body.message,
      toolTraces: [],
      cards: [],
    });

    if (wantStream) {
      res.setHeader("Content-Type", "text/event-stream");
      res.setHeader("Cache-Control", "no-cache");
      res.setHeader("Connection", "keep-alive");
      res.flushHeaders?.();
    }

    const sendEvent = (type: string, data: unknown) => {
      if (wantStream && !res.writableEnded) {
        res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
      }
    };

    const mcpUrl = `http://127.0.0.1:${PORT}/mcp`;
    const turnResult = await runGenieTurn({
      user: req.user!,
      bearerToken: req.bearerToken!,
      mcpUrl,
      userMessage: body.message,
      history: historyRows.map((m) => ({
        role: m.role as "user" | "assistant",
        content: m.content,
      })),
      pendingConfirmationId: conv.pendingConfirmationId,
      pendingRequiresHighValue: conv.pendingRequiresHighValue,
      pendingTotalInr: conv.pendingTotalInr,
      uiAction: body.uiAction ?? null,
      incognito: Boolean(body.incognito),
      onEvent: (ev) => sendEvent(ev.type, ev.data),
    });

    // Persist assistant response + updated pending confirmation state
    const msgId = `msg_${crypto.randomBytes(6).toString("hex")}`;
    await db.insert(schema.messages).values({
      id: msgId,
      conversationId: convId,
      role: "assistant",
      content: turnResult.reply,
      toolTraces: turnResult.toolTraces as unknown as Array<Record<string, unknown>>,
      cards: turnResult.cards,
    });

    const newTitle =
      historyRows.length === 0 ? body.message.slice(0, 48).trim() : conv.title;
    await db
      .update(schema.conversations)
      .set({
        title: newTitle,
        pendingConfirmationId: turnResult.nextPendingConfirmationId,
        pendingRequiresHighValue: turnResult.nextPendingRequiresHighValue,
        pendingTotalInr: turnResult.nextPendingTotalInr,
        updatedAt: new Date(),
      })
      .where(eq(schema.conversations.id, convId));

    const payload = {
      messageId: msgId,
      reply: turnResult.reply,
      toolTraces: turnResult.toolTraces,
      cards: turnResult.cards,
      providerUsed: turnResult.providerUsed,
      usage: turnResult.usage,
      askedClarifyingQuestion: turnResult.askedClarifyingQuestion,
      blockedAttemptCount: turnResult.blockedAttemptCount,
      injectionStrippedCount: turnResult.injectionStrippedCount,
      pendingConfirmationId: turnResult.nextPendingConfirmationId,
      pendingRequiresHighValue: turnResult.nextPendingRequiresHighValue,
      pendingTotalInr: turnResult.nextPendingTotalInr,
    };

    if (wantStream) {
      sendEvent("done", payload);
      res.end();
    } else {
      res.json(payload);
    }
  } catch (err) {
    if (wantStream && res.headersSent) {
      res.write(`event: error\ndata: ${JSON.stringify({ message: err instanceof Error ? err.message : "Error" })}\n\n`);
      res.end();
    } else {
      next(err);
    }
  }
});

// ─── REMOTE STREAMABLE HTTP MCP SERVER (M3) ────────────────────────────────
app.all("/mcp", handleMcpHttp);

// ─── Static Web SPA (Single-URL deployment) ────────────────────────────────
if (fs.existsSync(WEB_DIST_DIR)) {
  app.use(
    "/assets",
    express.static(path.join(WEB_DIST_DIR, "assets"), {
      maxAge: "1y",
      immutable: true,
    })
  );
  app.use(
    express.static(WEB_DIST_DIR, {
      setHeaders: (res, filePath) => {
        if (filePath.endsWith(".html")) {
          res.setHeader("Cache-Control", "no-cache");
        }
      },
    })
  );
  app.get("/{*splat}", (req, res, next) => {
    if (req.path.startsWith("/api/") || req.path.startsWith("/mcp")) return next();
    res.setHeader("Cache-Control", "no-cache");
    res.sendFile(path.join(WEB_DIST_DIR, "index.html"));
  });
}

// ─── Centralized Error Handler ─────────────────────────────────────────────
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof TwiggyError) {
    res.status(err.statusCode).json({
      error: err.code,
      code: err.code,
      message: err.message,
      details: err.details ?? null,
    });
    return;
  }
  if (err instanceof z.ZodError) {
    res.status(400).json({
      error: ErrorCodes.VALIDATION_ERROR,
      code: ErrorCodes.VALIDATION_ERROR,
      message: "Invalid request payload.",
      issues: err.issues,
    });
    return;
  }
  // Handle body-parser / express.json errors (malformed JSON -> 400, >6MB -> 413)
  const httpErr = err as { status?: number; statusCode?: number; type?: string; message?: string };
  if (httpErr?.type === "entity.parse.failed" || (err instanceof SyntaxError && httpErr?.status === 400)) {
    res.status(400).json({
      error: ErrorCodes.VALIDATION_ERROR,
      code: ErrorCodes.VALIDATION_ERROR,
      message: "Malformed JSON request body.",
    });
    return;
  }
  if (httpErr?.type === "entity.too.large" || httpErr?.status === 413) {
    res.status(413).json({
      error: "PAYLOAD_TOO_LARGE",
      code: "PAYLOAD_TOO_LARGE",
      message: "Request body exceeds the 6 MB limit.",
    });
    return;
  }
  console.error("Unhandled API error:", err);
  res.status(500).json({
    error: "INTERNAL_ERROR",
    message: err instanceof Error ? err.message : "Internal server error",
  });
});

// ─── Bootstrap ─────────────────────────────────────────────────────────────
async function start() {
  await initDatabase();
  const seedRes = await seedDatabase({ force: false });
  startOrderSimulator();

  app.listen(PORT, HOST, () => {
    console.log(
      `\n  Twiggy Genie Server running on http://localhost:${PORT}` +
        `\n  ├─ DB Mode : ${getDbMode()} (seed: ${JSON.stringify(seedRes)})` +
        `\n  ├─ MCP     : http://localhost:${PORT}/mcp (Streamable HTTP, Bearer auth)` +
        `\n  ├─ Eval    : POST http://localhost:${PORT}/api/eval/token` +
        `\n  └─ Demo    : demo@twiggy.app / twiggy123\n`
    );
  });
}

start().catch((err) => {
  console.error("Failed to start Twiggy Genie server:", err);
  process.exit(1);
});

export default app;
