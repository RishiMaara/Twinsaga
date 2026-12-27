import React, { useEffect, useState } from "react";
import { CalendarClock, History, LifeBuoy, Mail, RotateCcw, Trash2, UtensilsCrossed } from "lucide-react";
import { api } from "../api";
import type { CartState, OrderSummary } from "../types";
import { OrderTrackerCard } from "./OrderTrackerCard";
import { OrderReviewBox } from "./OrderReviewBox";
import { isHelpWindowExpired, ReportIssueModal, SUPPORT_EMAIL } from "./ReportIssueModal";
import { GenieMascot, triggerGenieReaction } from "./GenieMascot";
import { FoodImage, getRestaurantImageUrl } from "../lib/foodImages";

const inrFmt = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const formatInr = (n: number | string | null | undefined) => {
  const num = Number(n ?? 0);
  return Number.isFinite(num) ? inrFmt.format(num) : "0.00";
};

export const OrdersPage: React.FC<{
  orders: OrderSummary[];
  onRefresh: () => void;
  onReordered: (cart: CartState) => void;
}> = ({ orders, onRefresh, onReordered }) => {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [issueOrder, setIssueOrder] = useState<OrderSummary | null>(null);
  const [scheduled, setScheduled] = useState<Awaited<ReturnType<typeof api.getScheduledOrders>>["scheduled"]>([]);
  const [bookings, setBookings] = useState<Awaited<ReturnType<typeof api.getDineoutBookings>>["bookings"]>([]);

  const pendingCancelTimersRef = React.useRef<Record<string, number>>({});

  const loadScheduled = async () => {
    try {
      const [schRes, dinRes] = await Promise.all([
        api.getScheduledOrders(),
        api.getDineoutBookings().catch(() => ({ bookings: [] })),
      ]);
      setScheduled(schRes.scheduled);
      setBookings(dinRes.bookings.filter((b) => b.status === "CONFIRMED"));
    } catch {
      // ignore fetch error
    }
  };

  const handleCancelBooking = async (id: string, restName: string) => {
    setBookings((prev) => prev.filter((b) => b.id !== id));
    try {
      await api.cancelDineoutBooking(id);
      triggerGenieReaction(`Cancelled table reservation at ${restName}.`, "sad");
    } catch (e) {
      void loadScheduled();
      triggerGenieReaction(e instanceof Error ? e.message : "Could not cancel reservation.", "alarm");
    }
  };

  useEffect(() => {
    void loadScheduled();
    // Auto-check every 15s so due scheduled orders transition seamlessly into Active Orders!
    const t = window.setInterval(() => {
      void loadScheduled();
      onRefresh();
    }, 15000);
    return () => {
      window.clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCancelScheduled = (id: string) => {
    const removed = scheduled.find((s) => s.id === id);
    if (!removed) return;
    setScheduled((prev) => prev.filter((s) => s.id !== id));

    const timer = window.setTimeout(async () => {
      delete pendingCancelTimersRef.current[id];
      try {
        await api.cancelScheduledOrder(id);
      } catch (e) {
        setScheduled((prev) => (prev.some((x) => x.id === id) ? prev : [removed, ...prev]));
        triggerGenieReaction(e instanceof Error ? e.message : "Could not cancel schedule.", "alarm");
      }
    }, 5000);
    pendingCancelTimersRef.current[id] = timer;

    triggerGenieReaction(
      `Cancelled ${removed.restaurantName} schedule.`,
      "sad",
      undefined,
      false,
      {
        undoLabel: "Undo",
        durationMs: 5000,
        onUndo: () => {
          const active = pendingCancelTimersRef.current[id];
          if (active) {
            window.clearTimeout(active);
            delete pendingCancelTimersRef.current[id];
          }
          setScheduled((prev) => (prev.some((x) => x.id === id) ? prev : [removed, ...prev]));
          triggerGenieReaction(`Restored ${removed.restaurantName} schedule!`, "celebrate", "add", true);
        },
      }
    );
  };

  const active = orders.filter((o) => o.status !== "DELIVERED" && o.status !== "CANCELLED");
  const past = orders.filter((o) => o.status === "DELIVERED" || o.status === "CANCELLED");

  const handleReorder = async (orderId: string) => {
    setBusyId(orderId);
    try {
      const res = await api.reorder(orderId);
      onReordered(res.cart);
      const msg =
        res.skipped.length > 0
          ? `Added ${res.added} safe item(s). Skipped ${res.skipped.length} item(s) blocked by your current safety profile.`
          : `Added ${res.added} item(s) straight to your cart!`;
      triggerGenieReaction(msg, res.skipped.length > 0 ? "shield" : "delicious");
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Could not reorder.";
      triggerGenieReaction(msg, "alarm");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto px-4 py-6 md:px-8">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex items-center gap-3.5">
          <GenieMascot mood={active.length > 0 ? "delivery" : "delicious"} size={56} showBadge />
          <div>
            <div className="mb-1 inline-flex items-center gap-1.5 rounded-full bg-orange-100 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-orange-700">
              <History className="h-3 w-3" />
              Live & Past Orders
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-stone-900">Your Orders</h1>
            <p className="text-sm text-stone-500">
              Real-time SSE lifecycle updates and 1-tap safe reordering.
            </p>
          </div>
        </div>

        {bookings.length > 0 && (
          <section className="space-y-2.5">
            <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-indigo-600">
              <UtensilsCrossed className="h-3.5 w-3.5" />
              Dineout Table Bookings ({bookings.length})
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {bookings.map((b) => (
                <div
                  key={b.id}
                  className="order-card-enter flex flex-col justify-between rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50/70 via-white to-orange-50/40 p-4 shadow-sm"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-extrabold text-stone-900">{b.restaurantName}</div>
                      <div className="text-[11px] font-semibold text-indigo-700">
                        {b.partySize} guests • {b.bookingDate} at {b.timeSlot}
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-black text-emerald-800">
                      {b.bookingCode}
                    </span>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-indigo-100 pt-2.5">
                    <span className="rounded-full bg-orange-100 px-2.5 py-0.5 text-[10.5px] font-bold text-orange-800">
                      {b.discountLabel}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCancelBooking(b.id, b.restaurantName)}
                      className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-white px-2.5 py-1 text-[11px] font-bold text-red-700 hover:bg-red-50"
                    >
                      <Trash2 className="h-3 w-3" />
                      Cancel
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {scheduled.length > 0 && (
          <section className="space-y-2.5">
            <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-orange-600">
              <CalendarClock className="h-3.5 w-3.5" />
              Scheduled Orders ({scheduled.length})
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {scheduled.map((s) => {
                const when = new Date(s.scheduledFor);
                const label = Number.isNaN(when.getTime())
                  ? s.scheduledFor
                  : when.toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
                return (
                  <div
                    key={s.id}
                    className="scheduled-order-card order-card-enter flex flex-col justify-between rounded-2xl border p-4 shadow-sm"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <GenieMascot mood="cooking" size={40} />
                        <div className="min-w-0">
                          <div className="truncate text-sm font-extrabold text-stone-900">{s.restaurantName}</div>
                          <div className="text-[11px] font-bold text-orange-700">⏰ {label}</div>
                        </div>
                      </div>
                      <span className="shrink-0 rounded-full bg-orange-100 px-2 py-0.5 text-[10px] font-extrabold text-orange-800">
                        SCHEDULED
                      </span>
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {s.items.map((it, i) => (
                        <span key={`${it.dishId}_${i}`} className="rounded-lg border border-orange-200/60 bg-white px-2 py-0.5 text-[10.5px] font-semibold text-stone-700">
                          {it.name} ×{it.quantity}
                        </span>
                      ))}
                    </div>
                    {s.note && <div className="mt-2 text-[11px] italic text-stone-500">“{s.note}”</div>}
                    <div className="mt-3 flex items-center justify-between border-t border-orange-100 pt-2.5">
                      <span className="text-sm font-extrabold text-stone-900">₹{formatInr(s.totalInr)}</span>
                      <button
                        type="button"
                        onClick={() => void handleCancelScheduled(s.id)}
                        className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-white px-2.5 py-1 text-[11px] font-bold text-red-700 transition hover:bg-red-50 active:scale-95"
                      >
                        <Trash2 className="h-3 w-3" />
                        Cancel
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {active.length > 0 && (
          <section className="space-y-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-stone-500">
              Active Orders ({active.length})
            </h2>
            {active.map((o) => (
              <OrderTrackerCard key={o.orderId} initialOrder={o} onUpdated={onRefresh} />
            ))}
          </section>
        )}

        <section className="space-y-3">
          <h2 className="text-xs font-bold uppercase tracking-wider text-stone-500">
            Order History ({past.length})
          </h2>
          {past.length === 0 ? (
            <div className="rounded-3xl border border-stone-200 bg-white p-10 text-center shadow-sm">
              <div className="mb-3 flex justify-center">
                <GenieMascot mood="sad" size={68} showBadge />
              </div>
              <div className="text-sm font-extrabold text-stone-800">No past orders yet</div>
              <p className="mt-1 text-xs text-stone-500">Ask Genie to order something delicious — it&apos;ll appear right here!</p>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {past.map((o, idx) => (
                <div
                  key={o.orderId}
                  style={{ animationDelay: `${Math.min(idx * 65, 390)}ms` }}
                  className="order-card-enter group/ord flex flex-col justify-between overflow-hidden rounded-2xl border border-stone-200/80 bg-white shadow-sm transition-all duration-200 hover:-translate-y-1 hover:border-orange-300 hover:shadow-lg"
                >
                  {/* Appetizing restaurant banner strip */}
                  <div className="relative h-20 w-full overflow-hidden">
                    <FoodImage
                      src={getRestaurantImageUrl(o.restaurantName, undefined, o.restaurantId)}
                      alt={o.restaurantName}
                      className="h-full w-full transition-transform duration-500 group-hover/ord:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/25 to-transparent" />
                    <span
                      className={`absolute right-2.5 top-2.5 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold shadow ${
                        o.status === "DELIVERED"
                          ? "bg-emerald-500 text-white"
                          : "bg-red-500 text-white"
                      }`}
                    >
                      {o.status === "DELIVERED" ? "✓ DELIVERED" : o.status}
                    </span>
                    <div className="absolute bottom-2 left-3 right-3">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-extrabold text-white drop-shadow">
                          {o.restaurantName}
                        </span>
                        {o.isIncognito && (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-indigo-600/90 px-2 py-0.5 text-[9px] font-bold text-white">
                            <GenieMascot mood="spy" size={16} />
                            Incognito
                          </span>
                        )}
                      </div>
                      <div className="font-mono text-[9.5px] text-white/75">{o.orderId}</div>
                    </div>
                  </div>

                  <div className="flex flex-1 flex-col justify-between p-4">
                    <div className="flex flex-wrap gap-1.5 text-xs">
                      {o.items.map((it, ii) => (
                        <span
                          key={`${it.dishId}_${ii}`}
                          className="rounded-lg border border-stone-200/80 bg-stone-50 px-2 py-0.5 text-[11px] font-semibold text-stone-700"
                        >
                          {it.name} <span className="text-orange-600 font-extrabold">×{it.quantity}</span>
                        </span>
                      ))}
                    </div>
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-3">
                      <span className="shrink-0 text-base font-extrabold text-stone-900">₹{formatInr(o.totalInr)}</span>
                      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                        {isHelpWindowExpired(o) ? (
                          <a
                            href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`Order Help: ${o.orderId}`)}`}
                            title={`In-app Help closes 3 hours after delivery — email ${SUPPORT_EMAIL}`}
                            className="inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-xl border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs font-semibold text-stone-600 transition hover:border-orange-300 hover:bg-orange-50 hover:text-orange-700"
                          >
                            <Mail className="h-3.5 w-3.5 shrink-0 text-orange-500" />
                            Email Help
                          </a>
                        ) : (
                          <button
                            onClick={() => setIssueOrder(o)}
                            className="inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-xl border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs font-semibold text-stone-700 transition hover:border-emerald-300 hover:bg-emerald-50 active:scale-95"
                          >
                            <LifeBuoy className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                            Help
                          </button>
                        )}
                        <button
                          disabled={busyId === o.orderId}
                          onClick={() => void handleReorder(o.orderId)}
                          className="group/btn inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl bg-stone-900 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-orange-600 active:scale-95 disabled:opacity-50"
                        >
                          <RotateCcw className="h-3.5 w-3.5 shrink-0 transition-transform duration-300 group-hover/btn:-rotate-180" />
                          {busyId === o.orderId ? "Adding..." : "Reorder"}
                        </button>
                      </div>
                    </div>
                    {o.status === "DELIVERED" && (
                      <div className="mt-3">
                        <OrderReviewBox orderId={o.orderId} restaurantName={o.restaurantName} compact />
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {issueOrder && (
        <ReportIssueModal
          order={issueOrder}
          onClose={() => setIssueOrder(null)}
          onResolved={onRefresh}
        />
      )}
    </div>
  );
};
