import React, { useEffect, useState } from "react";
import { CheckCircle2, Clock, FastForward, KeyRound, LifeBuoy, MapPin, Package, Phone, UtensilsCrossed, XCircle } from "lucide-react";
import { api, getStoredToken } from "../api";
import type { OrderSummary } from "../types";
import { ReportIssueModal, isHelpWindowExpired, SUPPORT_EMAIL } from "./ReportIssueModal";
import { OrderReviewBox } from "./OrderReviewBox";
import { GenieMascot, moodForOrderStatus } from "./GenieMascot";

const inrFmt = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const formatInr = (n: number | string | null | undefined) => {
  const num = Number(n ?? 0);
  return Number.isFinite(num) ? inrFmt.format(num) : "0.00";
};

const STEPS = [
  { key: "PLACED", label: "Placed", icon: Package },
  { key: "ACCEPTED", label: "Accepted", icon: CheckCircle2 },
  { key: "PREPARING", label: "Preparing", icon: UtensilsCrossed },
  { key: "OUT_FOR_DELIVERY", label: "On the way", icon: MapPin },
  { key: "DELIVERED", label: "Delivered", icon: CheckCircle2 },
];

export const OrderTrackerCard: React.FC<{
  initialOrder: OrderSummary;
  onUpdated?: (order: OrderSummary) => void;
}> = ({ initialOrder, onUpdated }) => {
  const [order, setOrder] = useState<OrderSummary>(initialOrder);
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState(true);
  const [showIssue, setShowIssue] = useState(false);

  useEffect(() => {
    const token = getStoredToken();
    if (!token || order.status === "DELIVERED" || order.status === "CANCELLED") {
      setLive(false);
      return;
    }

    let cancelled = false;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    const stopPolling = () => {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    };
    const startFallbackPolling = () => {
      if (pollTimer || cancelled) return;
      pollTimer = setInterval(() => {
        void api
          .getOrder(order.orderId)
          .then((fresh) => {
            if (cancelled) return;
            setOrder(fresh);
            onUpdated?.(fresh);
            if (fresh.status === "DELIVERED" || fresh.status === "CANCELLED") {
              stopPolling();
              setLive(false);
              es.close();
            }
          })
          .catch(() => {
            // Keep retrying gently while tab stays open
          });
      }, 8000);
    };

    const es = new EventSource(
      `/api/orders/${encodeURIComponent(order.orderId)}/stream?token=${encodeURIComponent(token)}`
    );

    es.onopen = () => {
      if (cancelled) return;
      setLive(true);
      stopPolling();
    };

    es.addEventListener("snapshot", (e) => {
      try {
        const snap = JSON.parse((e as MessageEvent).data) as OrderSummary;
        setLive(true);
        stopPolling();
        setOrder(snap);
        onUpdated?.(snap);
        if (snap.status === "DELIVERED" || snap.status === "CANCELLED") {
          setLive(false);
          es.close();
        }
      } catch {
        // ignore
      }
    });

    es.addEventListener("update", (e) => {
      try {
        const ev = JSON.parse((e as MessageEvent).data) as {
          status: string;
          message: string;
          timestamp: string;
          etaMinRemaining?: number;
        };
        setLive(true);
        stopPolling();
        setOrder((prev) => {
          const next: OrderSummary = {
            ...prev,
            status: ev.status,
            etaMinRemaining: ev.etaMinRemaining ?? prev.etaMinRemaining,
            cancellable: ev.status === "PLACED" || ev.status === "ACCEPTED",
            timeline: [
              ...(prev.timeline ?? []),
              { status: ev.status, message: ev.message, timestamp: ev.timestamp },
            ],
          };
          onUpdated?.(next);
          return next;
        });
        if (ev.status === "DELIVERED" || ev.status === "CANCELLED") {
          setLive(false);
          stopPolling();
          es.close();
        }
      } catch {
        // ignore
      }
    });

    es.onerror = () => {
      setLive(false);
      // Graceful fallback for serverless hosts (e.g. Vercel) that close idle SSE streams
      startFallbackPolling();
    };
    return () => {
      cancelled = true;
      stopPolling();
      es.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order.orderId]);

  const activeIdx = STEPS.findIndex((s) => s.key === order.status);
  const isCancelled = order.status === "CANCELLED";
  const isDelivered = order.status === "DELIVERED";
  const cancellable = order.status === "PLACED" || order.status === "ACCEPTED";

  const handleAdvance = async () => {
    setBusy(true);
    try {
      const res = await api.advanceOrder(order.orderId);
      setOrder(res.order);
      onUpdated?.(res.order);
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async () => {
    setBusy(true);
    try {
      const updated = await api.cancelOrder(order.orderId, "Cancelled from Genie tracker");
      setOrder(updated);
      onUpdated?.(updated);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-3 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-stone-100 bg-stone-50/80 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span
            className={`h-2 w-2 rounded-full ${
              isCancelled
                ? "bg-red-500"
                : isDelivered
                  ? "bg-emerald-500"
                  : live
                    ? "bg-twiggy-500 animate-pulse-soft"
                    : "bg-amber-500"
            }`}
          />
          <span className="text-xs font-semibold uppercase tracking-wide text-stone-700">
            {isCancelled ? "Order Cancelled" : isDelivered ? "Delivered" : "Live Tracking • SSE"}
          </span>
        </div>
        <span className="font-mono text-[11px] text-stone-500">{order.orderId}</span>
      </div>

      <div className="p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <GenieMascot mood={moodForOrderStatus(order.status)} size={46} />
            <div className="min-w-0">
              <div className="truncate text-[15px] font-bold text-[#1C1917]">{order.restaurantName}</div>
              <div className="text-xs text-stone-500">
                ₹{formatInr(order.totalInr)} • {order.items?.length ?? 1} item{(order.items?.length ?? 1) === 1 ? "" : "s"}
              </div>
            </div>
          </div>
          {!isCancelled && !isDelivered && (
            <div className="flex items-center gap-1 rounded-full bg-twiggy-50 px-2.5 py-1 text-xs font-semibold text-twiggy-700">
              <Clock className="h-3.5 w-3.5" />
              {order.etaMinRemaining ?? order.etaMin} min
            </div>
          )}
        </div>

        {isCancelled ? (
          <div className="flex items-center gap-2 rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
            <XCircle className="h-4 w-4" />
            This order was cancelled before preparation started.
          </div>
        ) : (
          <div className="grid grid-cols-5 gap-1.5 py-2">
            {STEPS.map((step, idx) => {
              const Icon = step.icon;
              const done = idx <= activeIdx;
              const current = idx === activeIdx;
              const stageMin =
                idx === 0
                  ? 0
                  : idx === 4
                    ? order.etaMin
                    : Math.round((order.etaMin * idx) / 5);
              return (
                <div key={step.key} className="flex flex-col items-center text-center">
                  <div
                    className={`mb-1.5 flex h-7 w-7 items-center justify-center rounded-full border transition-all ${
                      current
                        ? "border-twiggy-500 bg-twiggy-500 text-white shadow-sm ring-4 ring-twiggy-100"
                        : done
                          ? "border-emerald-600 bg-emerald-600 text-white"
                          : "border-stone-200 bg-stone-50 text-stone-400"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </div>
                  <span
                    className={`text-[10.5px] font-medium leading-tight ${
                      current ? "text-twiggy-700 font-semibold" : done ? "text-stone-700" : "text-stone-400"
                    }`}
                  >
                    {step.label}
                  </span>
                  <span className="mt-0.5 text-[9.5px] font-semibold text-stone-400">
                    {stageMin === 0 ? "0m" : `${stageMin}m`}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {!isCancelled && !isDelivered && (
          <div className="mt-2 grid gap-2 rounded-xl border border-stone-100 bg-stone-50/80 p-2.5 text-[11px] sm:grid-cols-2">
            {order.deliveryOtp && (
              <div className="flex items-center gap-2">
                <KeyRound className="h-3.5 w-3.5 text-orange-600 shrink-0" />
                <span>
                  Handoff OTP:{" "}
                  <strong className="font-mono text-stone-900 tracking-wider">
                    {order.deliveryOtp}
                  </strong>
                </span>
              </div>
            )}
            {order.riderName && (
              <div className="flex items-center gap-1.5 text-stone-600">
                <Phone className="h-3 w-3 text-emerald-600 shrink-0" />
                <span className="truncate">
                  {order.riderName} • {order.riderPhoneMasked}
                </span>
              </div>
            )}
          </div>
        )}

        {order.isOverdue && !isCancelled && !isDelivered && (
          <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] font-semibold text-amber-900">
            Running late past promised ETA — report delay below for priority specialist review.
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-stone-100 pt-3">
          {!isCancelled && !isDelivered && (
            <button
              onClick={handleAdvance}
              disabled={busy}
              title="Manual demo jump — orders normally follow the exact 5-split ETA clock"
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
            >
              <FastForward className="h-3.5 w-3.5 text-orange-500" />
              Demo: Next Step
            </button>
          )}
          {cancellable && !isCancelled && !isDelivered && (
            <button
              onClick={handleCancel}
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-50"
            >
              <XCircle className="h-3.5 w-3.5" />
              Free Cancel + Refund
            </button>
          )}
          {isHelpWindowExpired(order) ? (
            <a
              href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`Order Help: ${order.orderId}`)}`}
              title={`In-app reporting closes 3 hours after delivery — email ${SUPPORT_EMAIL}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs font-semibold text-stone-600 hover:border-orange-300 hover:text-orange-700"
            >
              Email {SUPPORT_EMAIL}
            </a>
          ) : (
            <button
              onClick={() => setShowIssue(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-100"
            >
              <LifeBuoy className="h-3.5 w-3.5 text-emerald-600" />
              Report Issue
            </button>
          )}
        </div>

        {!cancellable && !isCancelled && !isDelivered && (
          <p className="mt-2 text-[10.5px] text-stone-400">
            Order is already in kitchen/transit so free cancellation is closed. Use <strong>Report Issue</strong> for instant delay or missing-item protection.
          </p>
        )}
        {isDelivered && (
          <div className="mt-3">
            <OrderReviewBox orderId={order.orderId} restaurantName={order.restaurantName} />
          </div>
        )}
      </div>

      {showIssue && (
        <ReportIssueModal
          order={order}
          onClose={() => setShowIssue(false)}
          onResolved={() => onUpdated?.(order)}
        />
      )}
    </div>
  );
};
