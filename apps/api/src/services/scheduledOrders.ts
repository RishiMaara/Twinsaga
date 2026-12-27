import crypto from "node:crypto";
import { and, eq, lte } from "drizzle-orm";
import {
  calculateEta,
  calculateOrderTotals,
  ErrorCodes,
  evaluateDishSafety,
  normalizeAllergens,
  normalizeDiet,
  resolveCity,
  TwiggyError,
  type UserProfile,
} from "@twiggy/shared";
import { getDb, schema } from "../db/index.js";
import { clearCart, viewCart } from "./commerce.js";
import { orderEventBus } from "./orderEvents.js";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Serverless-safe & concurrency-safe scheduled order dispatcher.
 * - Atomically claims due rows (`SCHEDULED` -> `DISPATCHING`) so parallel reads/instances
 *   never double-place the same scheduled order.
 * - Re-verifies restaurant open status & every item's safety against the user's CURRENT
 *   diet/allergen profile before creating a real live order (`PLACED`).
 * - Runs inside both background simulator ticks AND on-read from GET /api/orders*.
 */
export async function dispatchDueScheduledOrders(onlyUserId?: string): Promise<number> {
  const db = getDb();
  const now = new Date();

  const whereClause = onlyUserId
    ? and(
        eq(schema.scheduledOrders.userId, onlyUserId),
        eq(schema.scheduledOrders.status, "SCHEDULED"),
        lte(schema.scheduledOrders.scheduledFor, now)
      )
    : and(
        eq(schema.scheduledOrders.status, "SCHEDULED"),
        lte(schema.scheduledOrders.scheduledFor, now)
      );

  const dueRows = await db.select().from(schema.scheduledOrders).where(whereClause);
  if (dueRows.length === 0) return 0;

  let dispatched = 0;

  for (const row of dueRows) {
    // Atomic claim — if another instance/request claimed it first, skip safely!
    const claimed = await db
      .update(schema.scheduledOrders)
      .set({ status: "DISPATCHING" })
      .where(
        and(eq(schema.scheduledOrders.id, row.id), eq(schema.scheduledOrders.status, "SCHEDULED"))
      )
      .returning();
    if (claimed.length === 0) continue;

    try {
      const [userRows, restRows] = await Promise.all([
        db.select().from(schema.users).where(eq(schema.users.id, row.userId)).limit(1),
        db
          .select()
          .from(schema.restaurants)
          .where(eq(schema.restaurants.id, row.restaurantId))
          .limit(1),
      ]);

      if (userRows.length === 0 || restRows.length === 0) {
        await db
          .update(schema.scheduledOrders)
          .set({
            status: "BLOCKED",
            note: `${row.note ? `${row.note} • ` : ""}Restaurant or user no longer exists.`,
          })
          .where(eq(schema.scheduledOrders.id, row.id));
        continue;
      }

      const uRow = userRows[0];
      const rest = restRows[0];
      const user: UserProfile = {
        id: uRow.id,
        email: uRow.email,
        name: uRow.name,
        city: uRow.city,
        addressText: uRow.addressText,
        lat: uRow.lat,
        lng: uRow.lng,
        diet: normalizeDiet(uRow.diet),
        allergens: normalizeAllergens(uRow.allergens ?? []),
        defaultBudgetInr: uRow.defaultBudgetInr,
        isEvalUser: uRow.isEvalUser,
      };

      if (!rest.isOpen) {
        await db
          .update(schema.scheduledOrders)
          .set({
            status: "BLOCKED",
            note: `${row.note ? `${row.note} • ` : ""}Blocked at dispatch: ${rest.name} is currently closed.`,
          })
          .where(eq(schema.scheduledOrders.id, row.id));
        continue;
      }

      const rDishes = await db
        .select()
        .from(schema.dishes)
        .where(eq(schema.dishes.restaurantId, rest.id));
      const dishMap = new Map(rDishes.map((d) => [d.id, d]));

      let blockedReason: string | null = null;
      const lineItems: Array<{
        dishId: string;
        dishName: string;
        diet: string;
        spiceLevel: number;
        quantity: number;
        unitPriceInr: number;
        lineTotalInr: number;
        prepTimeMin: number;
      }> = [];

      for (const item of row.items ?? []) {
        const d = dishMap.get(item.dishId);
        if (!d || !d.isAvailable) {
          blockedReason = `${item.name} is currently unavailable.`;
          break;
        }
        const safety = evaluateDishSafety(
          { diet: user.diet, allergens: user.allergens },
          {
            id: d.id,
            name: d.name,
            description: d.descriptionSanitized,
            diet: d.diet,
            jainFriendly: d.jainFriendly,
            allergens: d.allergens,
          }
        );
        if (!safety.safe) {
          blockedReason = `${item.name} blocked by your current safety profile (${safety.reasons[0]?.message ?? "safety rule"}).`;
          break;
        }
        const qty = Math.max(1, Number(item.quantity) || 1);
        lineItems.push({
          dishId: d.id,
          dishName: d.name,
          diet: d.diet,
          spiceLevel: d.spiceLevel,
          quantity: qty,
          unitPriceInr: d.priceInr,
          lineTotalInr: round2(d.priceInr * qty),
          prepTimeMin: d.prepTimeMin,
        });
      }

      if (blockedReason || lineItems.length === 0) {
        await db
          .update(schema.scheduledOrders)
          .set({
            status: "BLOCKED",
            note: `${row.note ? `${row.note} • ` : ""}Safety check blocked dispatch: ${blockedReason ?? "empty items"}`,
          })
          .where(eq(schema.scheduledOrders.id, row.id));
        continue;
      }

      const cityFallback = resolveCity(user.city);
      const eta = calculateEta({
        userLat: user.lat ?? cityFallback.lat,
        userLng: user.lng ?? cityFallback.lng,
        restaurantLat: rest.lat,
        restaurantLng: rest.lng,
        prepTimeMin: Math.max(...lineItems.map((i) => i.prepTimeMin)),
        city: user.city,
      });

      const rawSub = lineItems.reduce((s, i) => s + i.lineTotalInr, 0);
      const totals = calculateOrderTotals(rawSub, rest.deliveryFeeInr);

      const placedAt = new Date();
      const orderId = `ord_${crypto.randomBytes(8).toString("hex")}`;
      const cfmId = `sched_${row.id}`;
      const cartSnapshotHash = crypto
        .createHash("sha256")
        .update(JSON.stringify({ restId: rest.id, items: lineItems.map((i) => ({ id: i.dishId, q: i.quantity })), addr: row.addressText || user.addressText }))
        .digest("hex");
      const schedLabel = new Date(row.scheduledFor).toLocaleString("en-IN", {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
        timeZone: "Asia/Kolkata",
      });
      const eventMsg = `Auto-placed from your scheduled order (${schedLabel} IST).`;

      await db.transaction(async (tx) => {
        // Create the real consumed order_confirmations row so the FK constraint on orders.confirmation_id passes!
        await tx
          .insert(schema.orderConfirmations)
          .values({
            id: cfmId,
            userId: user.id,
            restaurantId: rest.id,
            cartSnapshotHash,
            itemsSnapshot: lineItems.map((li) => ({
              dishId: li.dishId,
              name: li.dishName,
              qty: li.quantity,
              priceInr: li.unitPriceInr,
            })),
            subtotalInr: totals.subtotal,
            deliveryFeeInr: totals.deliveryFee,
            platformFeeInr: totals.platformFee,
            taxesInr: totals.taxes,
            totalInr: totals.total,
            etaMin: eta.etaMin,
            requiresHighValueConfirm: totals.total > 2000,
            highValueAcknowledged: true,
            expiresAt: new Date(placedAt.getTime() + 60_000),
            consumedAt: placedAt,
            createdAt: placedAt,
          })
          .onConflictDoNothing();

        await tx.insert(schema.orders).values({
          id: orderId,
          userId: user.id,
          restaurantId: rest.id,
          restaurantName: rest.name,
          status: "PLACED",
          subtotalInr: totals.subtotal,
          deliveryFeeInr: totals.deliveryFee,
          platformFeeInr: totals.platformFee,
          taxesInr: totals.taxes,
          totalInr: totals.total,
          etaMin: eta.etaMin,
          distanceKm: eta.distanceKm,
          deliveryAddress: row.addressText || user.addressText,
          confirmationId: cfmId,
          placedAt,
          updatedAt: placedAt,
        });

        await tx.insert(schema.orderItems).values(
          lineItems.map((li) => ({
            id: `oi_${crypto.randomBytes(8).toString("hex")}`,
            orderId,
            dishId: li.dishId,
            dishName: li.dishName,
            diet: li.diet,
            spiceLevel: li.spiceLevel,
            quantity: li.quantity,
            unitPriceInr: li.unitPriceInr,
            lineTotalInr: li.lineTotalInr,
          }))
        );

        await tx.insert(schema.orderEvents).values({
          id: `oe_${crypto.randomBytes(8).toString("hex")}`,
          orderId,
          status: "PLACED",
          message: eventMsg,
          createdAt: placedAt,
        });

        await tx
          .update(schema.scheduledOrders)
          .set({ status: "PLACED" })
          .where(eq(schema.scheduledOrders.id, row.id));
      });

      orderEventBus.emitOrderUpdate({
        orderId,
        userId: user.id,
        status: "PLACED",
        message: eventMsg,
        timestamp: placedAt.toISOString(),
        etaMinRemaining: eta.etaMin,
      });

      dispatched++;
    } catch (err) {
      console.error("[scheduler] dispatch failed for", row.id, err instanceof Error ? err.message : err);
      // Revert claim so next tick retries cleanly rather than getting stuck in DISPATCHING
      await db
        .update(schema.scheduledOrders)
        .set({ status: "SCHEDULED" })
        .where(
          and(
            eq(schema.scheduledOrders.id, row.id),
            eq(schema.scheduledOrders.status, "DISPATCHING")
          )
        )
        .catch(() => {});
    }
  }

  return dispatched;
}

/**
 * Parse natural Indian clock times ("10:52", "10 52", "8 pm", "20:00", "in 30 mins")
 * or ISO timestamps into a future Date (evaluated in Asia/Kolkata IST when no timezone is given).
 */
export function parseScheduleTimeIst(raw: string): Date {
  const s = raw.trim();
  const rel = s.match(/\bin\s+(\d+)\s*(m|min|mins|minute|minutes|h|hr|hrs|hour|hours)\b/i);
  if (rel) {
    const n = Number(rel[1]);
    const ms = /^h/i.test(rel[2]) ? n * 3_600_000 : n * 60_000;
    return new Date(Date.now() + ms);
  }
  const isoLike = Date.parse(s);
  if (!Number.isNaN(isoLike) && /[-T:]/.test(s) && s.length >= 10) {
    return new Date(isoLike);
  }
  // Clock pattern in IST: "10:52", "10 52", "8 pm", "8:30 pm", "20:15"
  const clk = s.match(/^(\d{1,2})(?:[:.\s]+(\d{2}))?\s*(am|pm)?$/i);
  if (clk) {
    let hh = Number(clk[1]);
    const mm = clk[2] ? Number(clk[2]) : 0;
    const mer = clk[3]?.toLowerCase();
    if (mer === "pm" && hh < 12) hh += 12;
    if (mer === "am" && hh === 12) hh = 0;
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
      const IST_OFFSET_MS = 5.5 * 3_600_000;
      const nowIst = new Date(Date.now() + IST_OFFSET_MS);
      const targetIstMs = Date.UTC(
        nowIst.getUTCFullYear(),
        nowIst.getUTCMonth(),
        nowIst.getUTCDate(),
        hh,
        mm,
        0,
        0
      );
      let utcMs = targetIstMs - IST_OFFSET_MS;
      const diffMs = utcMs - Date.now();
      // If user omitted AM/PM and that clock time is within the last 10 minutes, NEVER silently jump 12 hours to PM!
      if (!mer && diffMs < 5_000 && diffMs >= -10 * 60_000) {
        return new Date(NaN);
      }
      // If no explicit meridiem and time passed earlier today (>10 min ago), try +12h (e.g. "8:30" typed at 11 AM -> 8:30 PM)
      if (!mer && utcMs < Date.now() + 5_000 && hh < 12) {
        const pmMs = utcMs + 12 * 3_600_000;
        if (pmMs > Date.now() + 5_000) utcMs = pmMs;
      }
      if (utcMs < Date.now() + 5_000) {
        utcMs += 24 * 3_600_000;
      }
      return new Date(utcMs);
    }
  }
  return new Date(NaN);
}

export async function scheduleOrderFromCart(
  user: UserProfile,
  params: { scheduledFor: string; note?: string; clearCartAfter?: boolean }
) {
  const when = parseScheduleTimeIst(params.scheduledFor);
  if (Number.isNaN(when.getTime()) || when.getTime() < Date.now() + 5_000) {
    const nowIst = new Date().toLocaleTimeString("en-IN", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
      timeZone: "Asia/Kolkata",
    });
    throw new TwiggyError(
      ErrorCodes.VALIDATION_ERROR,
      `"${params.scheduledFor}" has already passed or is invalid (current IST time is ${nowIst}). Please give a future time like "11:36 AM", "8:00 PM", or "in 2 mins".`,
      400
    );
  }
  const cartState = await viewCart(user);
  if (cartState.isEmpty || !cartState.restaurant) {
    throw new TwiggyError(
      ErrorCodes.CART_EMPTY,
      "Your bag is empty — add safe dishes first before scheduling an order!",
      400
    );
  }
  const unsafe = cartState.items.find((i) => !i.safeForUser);
  if (unsafe) {
    throw new TwiggyError(
      ErrorCodes.ALLERGEN_VIOLATION,
      `Cannot schedule unsafe item: ${unsafe.name}.`,
      400
    );
  }

  const db = getDb();
  const id = `sch_${crypto.randomBytes(6).toString("hex")}`;
  const [created] = await db
    .insert(schema.scheduledOrders)
    .values({
      id,
      userId: user.id,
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
      addressText: user.addressText,
      scheduledFor: when,
      note: params.note?.trim().slice(0, 240) || null,
      status: "SCHEDULED",
    })
    .returning();

  if (params.clearCartAfter !== false) {
    await clearCart(user);
  }

  return {
    id: created.id,
    restaurantId: created.restaurantId,
    restaurantName: created.restaurantName,
    itemCount: created.items.reduce((s, it) => s + it.quantity, 0),
    totalInr: created.totalInr,
    scheduledFor: created.scheduledFor.toISOString(),
    scheduledForIst: created.scheduledFor.toLocaleString("en-IN", {
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZone: "Asia/Kolkata",
    }),
    note: created.note,
    status: created.status,
  };
}
