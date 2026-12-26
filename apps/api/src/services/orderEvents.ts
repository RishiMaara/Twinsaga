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

/**
 * Returns the explicit override interval ONLY if ORDER_SIM_INTERVAL_MS env var is set
 * (e.g. for fast automated chaos/realtime tests). Otherwise returns null so orders
 * split their REAL promised `etaMin` evenly into 5 exact stages!
 */
export function getOrderSimOverrideMs(): number | null {
  const raw = process.env.ORDER_SIM_INTERVAL_MS;
  if (!raw || !raw.trim()) return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? Math.max(4000, parsed) : null;
}

export function getOrderSimIntervalMs(etaMin?: number): number {
  const override = getOrderSimOverrideMs();
  if (override !== null) return override;
  const realEta = Math.max(5, Number(etaMin) || 35);
  return Math.round((realEta * 60_000) / 5);
}

/**
 * Exact 5-split stage schedule derived straight from `placedAt` and real `etaMin`:
 * - 0/5 -> 1/5 : PLACED
 * - 1/5 -> 2/5 : ACCEPTED
 * - 2/5 -> 3/5 : PREPARING
 * - 3/5 -> 5/5 : OUT_FOR_DELIVERY (On the way — stays active until full ETA!)
 * - >= 5/5     : DELIVERED (strictly when promised ETA arrives, never early!)
 */
export function computeExpectedOrderStage(
  placedAt: Date | string,
  etaMin: number,
  nowMs = Date.now()
): {
  status: OrderStatus;
  etaMinRemaining: number;
  stageDurationMin: number;
  stageSchedule: Array<{ status: OrderStatus; atMin: number; atIso: string }>;
} {
  const placedMs = new Date(placedAt).getTime();
  const safeEta = Math.max(5, Number(etaMin) || 35);
  const overrideMs = getOrderSimOverrideMs();
  const stepMs = overrideMs !== null ? overrideMs : (safeEta * 60_000) / 5;
  const elapsedMs = Math.max(0, nowMs - (Number.isFinite(placedMs) ? placedMs : nowMs));
  const stepIndex = Math.floor(elapsedMs / stepMs);

  let status: OrderStatus;
  if (overrideMs !== null) {
    status = ORDER_PROGRESSION[Math.min(ORDER_PROGRESSION.length - 1, Math.max(0, stepIndex))];
  } else if (stepIndex >= 5) {
    status = "DELIVERED";
  } else if (stepIndex >= 3) {
    status = "OUT_FOR_DELIVERY";
  } else if (stepIndex === 2) {
    status = "PREPARING";
  } else if (stepIndex === 1) {
    status = "ACCEPTED";
  } else {
    status = "PLACED";
  }

  const totalDurationMs = overrideMs !== null ? overrideMs * 4 : safeEta * 60_000;
  const etaMinRemaining =
    status === "DELIVERED"
      ? 0
      : Math.max(1, Math.ceil(Math.max(0, totalDurationMs - elapsedMs) / 60_000));

  const stageDurationMin = Math.round((safeEta / 5) * 10) / 10;
  const baseMs = Number.isFinite(placedMs) ? placedMs : nowMs;
  const stageSchedule: Array<{ status: OrderStatus; atMin: number; atIso: string }> = [
    { status: "PLACED", atMin: 0, atIso: new Date(baseMs).toISOString() },
    { status: "ACCEPTED", atMin: Math.round(safeEta * 0.2), atIso: new Date(baseMs + stepMs * 1).toISOString() },
    { status: "PREPARING", atMin: Math.round(safeEta * 0.4), atIso: new Date(baseMs + stepMs * 2).toISOString() },
    { status: "OUT_FOR_DELIVERY", atMin: Math.round(safeEta * 0.6), atIso: new Date(baseMs + stepMs * 3).toISOString() },
    { status: "DELIVERED", atMin: safeEta, atIso: new Date(baseMs + stepMs * (overrideMs !== null ? 4 : 5)).toISOString() },
  ];

  return { status, etaMinRemaining, stageDurationMin, stageSchedule };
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
  const computed = computeExpectedOrderStage(order.placedAt, order.etaMin, now.getTime());
  const etaMinRemaining =
    nextStatus === "DELIVERED" || nextStatus === "CANCELLED"
      ? 0
      : targetStatus
        ? computed.etaMinRemaining
        : Math.max(
            0,
            Math.round(
              order.etaMin *
                (nextStatus === "ACCEPTED"
                  ? 0.8
                  : nextStatus === "PREPARING"
                    ? 0.6
                    : nextStatus === "OUT_FOR_DELIVERY"
                      ? 0.4
                      : 1)
            )
          );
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
  etaMin?: number;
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

  const etaMin = Number(order.etaMin) || 35;
  const overrideMs = getOrderSimOverrideMs();
  const intervalMs = getOrderSimIntervalMs(etaMin);
  const nowMs = Date.now();
  const expected = computeExpectedOrderStage(order.placedAt, etaMin, nowMs);
  const targetIdx = ORDER_PROGRESSION.indexOf(expected.status);

  if (targetIdx <= currentIdx) return current;

  while (current !== "DELIVERED" && current !== "CANCELLED") {
    const currIdx = ORDER_PROGRESSION.indexOf(current);
    if (currIdx < 0 || currIdx >= targetIdx) break;
    const nextIdx = currIdx + 1;
    const nextStatus = ORDER_PROGRESSION[nextIdx];
    const stageMultiplier = overrideMs !== null ? nextIdx : nextStatus === "DELIVERED" ? 5 : nextIdx;
    const stageTime = new Date(Math.min(nowMs, placedAtMs + stageMultiplier * intervalMs));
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

  const pollMs = getOrderSimOverrideMs() ? Math.min(getOrderSimOverrideMs()!, 5000) : 15000;

  simTimer = setInterval(async () => {
    try {
      const db = getDb();
      const activeOrders = await db
        .select({
          id: schema.orders.id,
          status: schema.orders.status,
          placedAt: schema.orders.placedAt,
          etaMin: schema.orders.etaMin,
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

      for (const order of activeOrders) {
        await syncOrderLifecycle(order);
      }
      // Also fire any due scheduled orders cleanly on the same heartbeat!
      const { dispatchDueScheduledOrders } = await import("./scheduledOrders.js");
      await dispatchDueScheduledOrders();
    } catch {
      // Keep simulator resilient across transient DB/shutdown events
    }
  }, pollMs);

  simTimer.unref?.();
}

export function stopOrderSimulator() {
  if (simTimer) {
    clearInterval(simTimer);
    simTimer = null;
  }
}
