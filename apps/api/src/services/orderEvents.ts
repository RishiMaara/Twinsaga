import crypto from "node:crypto";
import { EventEmitter } from "node:events";
import { and, eq, inArray } from "drizzle-orm";
import { ORDER_PROGRESSION, type OrderStatus } from "@twiggy/shared";
import { getDb, schema } from "../db/index.js";
import { trackOrderLifecycleEvent } from "./telemetry.js";

export interface OrderUpdateEvent {
  orderId: string;
  userId: string;
  status: OrderStatus;
  message: string;
  timestamp: string;
  etaMinRemaining?: number;
}

class OrderEventBus extends EventEmitter {
  emitOrderUpdate(ev: OrderUpdateEvent) {
    this.emit(`order:${ev.orderId}`, ev);
    this.emit(`user:${ev.userId}`, ev);
  }
}

export const orderEventBus = new OrderEventBus();
orderEventBus.setMaxListeners(200);

const STATUS_MESSAGES: Record<OrderStatus, string> = {
  PLACED: "Order placed! Waiting for restaurant confirmation.",
  ACCEPTED: "Restaurant accepted your order and is firing up the kitchen.",
  PREPARING: "Chefs are freshly preparing your dishes.",
  OUT_FOR_DELIVERY: "Delivery partner picked up your order and is on the way!",
  DELIVERED: "Delivered hot and fresh. Enjoy your meal!",
  CANCELLED: "Order has been cancelled.",
};

export function isOrderSimEnabled(): boolean {
  return (process.env.ORDER_SIM_ENABLED ?? "true").toLowerCase() !== "false";
}

export function getOrderSimIntervalMs(): number {
  return Math.max(4000, Number(process.env.ORDER_SIM_INTERVAL_MS ?? 15000) || 15000);
}

export async function advanceOrderStatus(
  orderId: string,
  targetStatus?: OrderStatus,
  eventTime?: Date
): Promise<OrderUpdateEvent | null> {
  const db = getDb();
  const rows = await db
    .select()
    .from(schema.orders)
    .where(eq(schema.orders.id, orderId))
    .limit(1);

  if (rows.length === 0) return null;
  const order = rows[0];
  const current = order.status as OrderStatus;

  if (current === "DELIVERED" || current === "CANCELLED") {
    return null;
  }

  let nextStatus: OrderStatus | undefined = targetStatus;
  if (!nextStatus) {
    const idx = ORDER_PROGRESSION.indexOf(current);
    if (idx < 0 || idx >= ORDER_PROGRESSION.length - 1) return null;
    nextStatus = ORDER_PROGRESSION[idx + 1];
  } else if (nextStatus !== "CANCELLED") {
    const currIdx = ORDER_PROGRESSION.indexOf(current);
    const nextIdx = ORDER_PROGRESSION.indexOf(nextStatus);
    if (currIdx >= 0 && nextIdx >= 0 && nextIdx <= currIdx) {
      return null;
    }
  }

  const now = eventTime ?? new Date();
  const etaFraction =
    nextStatus === "ACCEPTED"
      ? 0.85
      : nextStatus === "PREPARING"
        ? 0.6
        : nextStatus === "OUT_FOR_DELIVERY"
          ? 0.25
          : 0;
  const etaMinRemaining = Math.round(order.etaMin * etaFraction);
  const message = STATUS_MESSAGES[nextStatus] ?? `Status updated to ${nextStatus}`;

  const updated = await db
    .update(schema.orders)
    .set({ status: nextStatus, updatedAt: now })
    .where(and(eq(schema.orders.id, orderId), eq(schema.orders.status, current)))
    .returning();

  // Lost the race to a concurrent simulator tick, read-sync, or cancellation.
  if (updated.length === 0) return null;

  await db.insert(schema.orderEvents).values({
    id: `oe_${crypto.randomBytes(8).toString("hex")}`,
    orderId,
    status: nextStatus,
    message,
    createdAt: now,
  });

  const ev: OrderUpdateEvent = {
    orderId,
    userId: order.userId,
    status: nextStatus,
    message,
    timestamp: now.toISOString(),
    etaMinRemaining,
  };
  orderEventBus.emitOrderUpdate(ev);
  trackOrderLifecycleEvent(orderId, nextStatus, message);
  return ev;
}

/**
 * Serverless-safe on-read lifecycle catch-up.
 * On platforms like Vercel where background setInterval timers freeze between
 * requests, advances an active order through every elapsed stage derived from
 * `placedAt` and ORDER_SIM_INTERVAL_MS so track_order/history/cancel stay accurate.
 */
export async function syncOrderLifecycle(order: {
  id: string;
  status: string;
  placedAt: Date | string;
}): Promise<OrderStatus> {
  let current = order.status as OrderStatus;
  if (!isOrderSimEnabled() || current === "DELIVERED" || current === "CANCELLED") {
    return current;
  }

  const currentIdx = ORDER_PROGRESSION.indexOf(current);
  if (currentIdx < 0 || currentIdx >= ORDER_PROGRESSION.length - 1) {
    return current;
  }

  const placedAtMs = new Date(order.placedAt).getTime();
  if (!Number.isFinite(placedAtMs)) return current;

  const intervalMs = getOrderSimIntervalMs();
  const nowMs = Date.now();
  const targetIdx = Math.min(
    ORDER_PROGRESSION.length - 1,
    Math.max(0, Math.floor((nowMs - placedAtMs) / intervalMs))
  );

  if (targetIdx <= currentIdx) return current;

  while (current !== "DELIVERED" && current !== "CANCELLED") {
    const currIdx = ORDER_PROGRESSION.indexOf(current);
    if (currIdx < 0 || currIdx >= targetIdx) break;
    const nextIdx = currIdx + 1;
    const nextStatus = ORDER_PROGRESSION[nextIdx];
    const stageTime = new Date(Math.min(nowMs, placedAtMs + nextIdx * intervalMs));
    const ev = await advanceOrderStatus(order.id, nextStatus, stageTime);
    if (ev) {
      current = ev.status;
    } else {
      const db = getDb();
      const latest = await db
        .select({ status: schema.orders.status })
        .from(schema.orders)
        .where(eq(schema.orders.id, order.id))
        .limit(1);
      if (latest.length === 0) break;
      const latestStatus = latest[0].status as OrderStatus;
      if (latestStatus === current) break;
      current = latestStatus;
    }
  }

  return current;
}

let simTimer: NodeJS.Timeout | null = null;

export function startOrderSimulator() {
  if (simTimer) return;
  if (!isOrderSimEnabled()) return;

  const intervalMs = getOrderSimIntervalMs();

  simTimer = setInterval(async () => {
    try {
      const db = getDb();
      const activeOrders = await db
        .select({
          id: schema.orders.id,
          status: schema.orders.status,
          updatedAt: schema.orders.updatedAt,
        })
        .from(schema.orders)
        .where(
          inArray(schema.orders.status, [
            "PLACED",
            "ACCEPTED",
            "PREPARING",
            "OUT_FOR_DELIVERY",
          ])
        );

      const now = Date.now();
      for (const order of activeOrders) {
        const elapsed = now - new Date(order.updatedAt).getTime();
        if (elapsed >= intervalMs) {
          await advanceOrderStatus(order.id);
        }
      }
    } catch {
      // Keep simulator resilient across transient DB/shutdown events
    }
  }, Math.min(intervalMs, 5000));

  simTimer.unref?.();
}

export function stopOrderSimulator() {
  if (simTimer) {
    clearInterval(simTimer);
    simTimer = null;
  }
}
