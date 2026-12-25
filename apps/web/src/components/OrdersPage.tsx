import React, { useState } from "react";
import { History, LifeBuoy, RotateCcw } from "lucide-react";
import { api } from "../api";
import type { CartState, OrderSummary } from "../types";
import { OrderTrackerCard } from "./OrderTrackerCard";
import { ReportIssueModal } from "./ReportIssueModal";
import { GenieMascot, triggerGenieReaction } from "./GenieMascot";
import { FoodImage, getRestaurantImageUrl } from "../lib/foodImages";

export const OrdersPage: React.FC<{
  orders: OrderSummary[];
  onRefresh: () => void;
  onReordered: (cart: CartState) => void;
}> = ({ orders, onRefresh, onReordered }) => {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [issueOrder, setIssueOrder] = useState<OrderSummary | null>(null);

  const active = orders.filter((o) => o.status !== "DELIVERED" && o.status !== "CANCELLED");
  const past = orders.filter((o) => o.status === "DELIVERED" || o.status === "CANCELLED");

  const handleReorder = async (orderId: string) => {
    setBusyId(orderId);
    setNote(null);
    try {
      const res = await api.reorder(orderId);
      onReordered(res.cart);
      const msg =
        res.skipped.length > 0
          ? `Added ${res.added} safe item(s). Skipped ${res.skipped.length} item(s) blocked by your current safety profile.`
          : `Added ${res.added} item(s) straight to your cart!`;
      setNote(msg);
      triggerGenieReaction(msg, res.skipped.length > 0 ? "shield" : "delicious");
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Could not reorder.";
      setNote(msg);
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

        {note && (
          <div className="flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800 shadow-sm">
            <GenieMascot mood={/skipped|blocked/i.test(note) ? "shield" : "delicious"} size={40} />
            <span>{note}</span>
          </div>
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
                      <div className="truncate text-sm font-extrabold text-white drop-shadow">
                        {o.restaurantName}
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
                    <div className="mt-4 flex items-center justify-between gap-2 border-t border-stone-100 pt-3">
                      <span className="text-base font-extrabold text-stone-900">₹{o.totalInr}</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => setIssueOrder(o)}
                          className="inline-flex items-center gap-1 rounded-xl border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs font-semibold text-stone-700 transition hover:border-emerald-300 hover:bg-emerald-50 active:scale-95"
                        >
                          <LifeBuoy className="h-3.5 w-3.5 text-emerald-600" />
                          Help
                        </button>
                        <button
                          disabled={busyId === o.orderId}
                          onClick={() => void handleReorder(o.orderId)}
                          className="group/btn inline-flex items-center gap-1.5 rounded-xl bg-stone-900 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-orange-600 active:scale-95 disabled:opacity-50"
                        >
                          <RotateCcw className="h-3.5 w-3.5 transition-transform duration-300 group-hover/btn:-rotate-180" />
                          {busyId === o.orderId ? "Adding..." : "Reorder"}
                        </button>
                      </div>
                    </div>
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
