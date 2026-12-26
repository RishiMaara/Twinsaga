import crypto from "node:crypto";
import { and, eq, lte } from "drizzle-orm";
import {
  calculateEta,
  calculateOrderTotals,
  evaluateDishSafety,
  normalizeAllergens,
  normalizeDiet,
  resolveCity,
  type UserProfile,
} from "@twiggy/shared";
import { getDb, schema } from "../db/index.js";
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
      const schedLabel = new Date(row.scheduledFor).toLocaleString("en-IN", {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
        timeZone: "Asia/Kolkata",
      });
      const eventMsg = `Auto-placed from your scheduled order (${schedLabel} IST).`;

      await db.transaction(async (tx) => {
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
          confirmationId: `sched_${row.id}`,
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
    } catch {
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
