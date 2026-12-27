import React, { useEffect, useState } from "react";
import { AlertCircle, Camera, CheckCircle2, LifeBuoy, Mail, MessageSquare, Send, ShieldCheck, Wallet, XCircle } from "lucide-react";
import { api, getStoredToken } from "../api";
import type { OrderSummary } from "../types";
import { isHelpWindowExpired, readFilesAsDataUrls, ReportIssueModal, SUPPORT_EMAIL } from "./ReportIssueModal";
import { GenieMascot, triggerGenieReaction } from "./GenieMascot";

type Ticket = Awaited<ReturnType<typeof api.getSupportTickets>>["tickets"][number];

const POLICIES = [
  {
    title: "No blind instant refunds",
    detail: "Claims are reviewed by Ops with ₹0 paid upfront. Refunds release only after photo, delivery route, or handoff code checks.",
  },
  {
    title: "One ticket per order",
    detail: "One claim per order — add follow-up messages or extra photos directly inside your existing ticket thread.",
  },
  {
    title: "Lifetime refund cap",
    detail: "Total refunds on an order are strictly capped at checkout time so payouts can never exceed what you paid.",
  },
  {
    title: "Photo evidence required",
    detail: "Missing items, wrong dish, damaged food, and allergen claims require PNG/JPEG/WebP proof attached before submission.",
  },
  {
    title: "Order never arrived",
    detail: "Ops checks rider GPS trail + 4-digit Delivery Handoff OTP before approving full or partial wallet refunds.",
  },
  {
    title: "3-hour reporting window",
    detail: `In-app claims close ${3} hours after delivery. For older orders, write to ${SUPPORT_EMAIL} with your order ID.`,
  },
  {
    title: "Two-way agent discussion",
    detail: "Agents can request extra info (NEEDS_INFO), approve full/partial refund, or reject unsupported claims.",
  },
];

const walletCacheByToken = new Map<
  string,
  {
    balanceInr: number;
    transactions: Array<{ id: string; orderId: string | null; kind: string; amountInr: number; reason: string; createdAt: string }>;
  }
>();
const ticketsCacheByToken = new Map<string, Ticket[]>();

export function clearSupportCache(): void {
  walletCacheByToken.clear();
  ticketsCacheByToken.clear();
}

const inrFmt = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const formatInr = (n: number | string | null | undefined) => {
  const num = Number(n ?? 0);
  return Number.isFinite(num) ? inrFmt.format(num) : "0.00";
};

export const SupportPage: React.FC<{ orders: OrderSummary[] }> = ({ orders }) => {
  const tokenKey = getStoredToken() ?? "anon";
  const [wallet, setWallet] = useState<{
    balanceInr: number;
    transactions: Array<{ id: string; orderId: string | null; kind: string; amountInr: number; reason: string; createdAt: string }>;
  } | null>(() => walletCacheByToken.get(tokenKey) ?? null);
  const [tickets, setTickets] = useState<Ticket[]>(() => ticketsCacheByToken.get(tokenKey) ?? []);
  const [activeTicketId, setActiveTicketId] = useState<string | null>(
    () => ticketsCacheByToken.get(tokenKey)?.[0]?.id ?? null
  );
  const [selectedOrder, setSelectedOrder] = useState<OrderSummary | null>(null);

  const [replyText, setReplyText] = useState("");
  const [replyPhotos, setReplyPhotos] = useState<Array<{ name: string; dataUrl: string }>>([]);
  const [partialAmt, setPartialAmt] = useState("");
  const [opsNote, setOpsNote] = useState("");
  const [panelError, setPanelError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const [w, t] = await Promise.all([api.getWallet(), api.getSupportTickets()]);
    walletCacheByToken.set(tokenKey, w);
    ticketsCacheByToken.set(tokenKey, t.tickets);
    setWallet(w);
    setTickets(t.tickets);
    // Auto-select newest ticket so the right detail pane is never an awkward blank box!
    if (t.tickets.length > 0) {
      setActiveTicketId((prev) =>
        prev && t.tickets.some((x) => x.id === prev) ? prev : t.tickets[0].id
      );
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const activeTicket = tickets.find((t) => t.id === activeTicketId) ?? null;
  const ticketByOrder = new Map(tickets.map((t) => [t.orderId, t]));

  const flash = (msg: string) => {
    triggerGenieReaction(msg, "celebrate");
  };

  const patchTicket = (updated: Ticket) => {
    setTickets((prev) => {
      const next = prev.map((t) => (t.id === updated.id ? updated : t));
      ticketsCacheByToken.set(tokenKey, next);
      return next;
    });
  };

  const handleSendReply = async () => {
    if (!activeTicket || (!replyText.trim() && replyPhotos.length === 0)) return;
    setPanelError(null);
    const body = replyText.trim();
    const attached = replyPhotos;
    const prevSnapshot = activeTicket;
    // Optimistic instant message bubble (0ms!)
    const optimisticMsg: Ticket["messages"][number] = {
      id: `tmp_${Date.now()}`,
      senderRole: "USER",
      senderName: "You",
      body,
      photos: attached,
      createdAt: new Date().toISOString(),
    };
    patchTicket({ ...activeTicket, messages: [...activeTicket.messages, optimisticMsg] });
    setReplyText("");
    setReplyPhotos([]);
    setBusy(true);
    try {
      const res = await api.addTicketMessage(activeTicket.id, { body, photos: attached });
      // Update ONLY this single ticket (no redundant full-list re-download!)
      if (res.ticket) patchTicket(res.ticket as unknown as Ticket);
      flash("Reply sent.");
    } catch (e) {
      patchTicket(prevSnapshot);
      setReplyText(body);
      setReplyPhotos(attached);
      const msg = e instanceof Error ? e.message : "Failed to send reply.";
      setPanelError(msg);
      flash(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleOpsDecision = async (decision: "APPROVE_FULL" | "APPROVE_PARTIAL" | "REQUEST_INFO" | "REJECT") => {
    if (!activeTicket) return;
    setPanelError(null);
    const amt = Number(partialAmt);
    if (decision === "APPROVE_PARTIAL") {
      if (!Number.isFinite(amt) || amt <= 0) {
        setPanelError("Enter a positive partial refund amount (₹1 or more).");
        return;
      }
      if (amt > activeTicket.remainingRefundableInr) {
        setPanelError(`Partial refund cannot exceed remaining cap (₹${activeTicket.remainingRefundableInr}).`);
        return;
      }
    }
    const defaultNoteByDecision: Record<typeof decision, string> = {
      APPROVE_FULL: "Verified photo evidence and kitchen dispatch record.",
      APPROVE_PARTIAL: `Verified partial claim and approved ₹${amt} wallet credit.`,
      REQUEST_INFO: "Could you share a clearer photo of the bill and packaging?",
      REJECT: "Claim could not be verified against kitchen dispatch records.",
    };
    const noteText = opsNote.trim() || defaultNoteByDecision[decision];
    const prevTicket = activeTicket;
    const prevWallet = wallet;
    const optimisticStatus =
      decision === "REJECT"
        ? "REJECTED"
        : decision === "REQUEST_INFO"
          ? "NEEDS_INFO"
          : decision === "APPROVE_FULL"
            ? "APPROVED_REFUNDED"
            : "PARTIAL_REFUNDED";
    const optimisticRefund =
      decision === "REJECT" || decision === "REQUEST_INFO"
        ? 0
        : decision === "APPROVE_PARTIAL"
          ? Math.min(amt, activeTicket.remainingRefundableInr)
          : Math.min(activeTicket.requestedRefundInr || activeTicket.remainingRefundableInr, activeTicket.remainingRefundableInr);
    const optimisticMsg =
      decision === "REJECT"
        ? `Claim closed without refund after verification: ${noteText}`
        : decision === "REQUEST_INFO"
          ? `More information requested before refund decision: ${noteText}`
          : `Approved after review: ₹${formatInr(optimisticRefund)} credited to Twiggy Wallet. Note: ${noteText}`;

    // Instant 0ms optimistic update so Reject / Request Info / Approve feel immediate on Vercel!
    patchTicket({
      ...activeTicket,
      status: optimisticStatus,
      refundInr: optimisticRefund,
      alreadyRefundedInr: Math.round((activeTicket.alreadyRefundedInr + optimisticRefund) * 100) / 100,
      remainingRefundableInr: Math.max(0, Math.round((activeTicket.remainingRefundableInr - optimisticRefund) * 100) / 100),
      resolution: optimisticMsg,
      messages: [
        ...activeTicket.messages,
        {
          id: `opt_${Date.now()}`,
          senderRole: "SUPPORT_AGENT",
          senderName: "Twiggy Ops Specialist",
          body: optimisticMsg,
          photos: [],
          createdAt: new Date().toISOString(),
        },
      ],
    });
    if (optimisticRefund > 0 && wallet) {
      setWallet({ ...wallet, balanceInr: Math.round((wallet.balanceInr + optimisticRefund) * 100) / 100 });
    }
    setOpsNote("");
    setPartialAmt("");
    setBusy(true);
    try {
      const res = await api.reviewTicket(prevTicket.id, {
        decision,
        partialAmountInr: decision === "APPROVE_PARTIAL" ? amt : undefined,
        note: noteText,
      });
      if (res.ticket) patchTicket(res.ticket as unknown as Ticket);
      if (res.wallet) {
        setWallet((prev) => (prev ? { ...prev, balanceInr: res.wallet.balanceInr } : prev));
        if (decision === "APPROVE_FULL" || decision === "APPROVE_PARTIAL") {
          void api.getWallet().then((w) => {
            walletCacheByToken.set(tokenKey, w);
            setWallet(w);
          });
        }
      }
      flash(`Ops decision applied: ${decision} (Wallet: ₹${formatInr(res.wallet.balanceInr)})`);
    } catch (e) {
      // Roll back cleanly on error
      patchTicket(prevTicket);
      setWallet(prevWallet);
      const msg = e instanceof Error ? e.message : "Decision failed.";
      setPanelError(msg);
      flash(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto px-4 py-6 md:px-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <GenieMascot
              mood={activeTicket?.status === "UNDER_REVIEW" ? "detective" : "support"}
              size={58}
              showBadge
            />
            <div>
              <div className="mb-1 inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-emerald-800">
                <LifeBuoy className="h-3 w-3" />
                Verified Resolution &amp; Wallet
              </div>
              <h1 className="text-2xl font-extrabold tracking-tight text-stone-900">
                Help, Claims &amp; Wallet
              </h1>
              <p className="text-sm text-stone-500">
                1 ticket per order • Photo evidence review • Capped atomic wallet refunds.
              </p>
            </div>
          </div>
        </div>

        <div className="grid gap-5 lg:grid-cols-3">
          {/* Wallet Card */}
          <div className="rounded-2xl bg-gradient-to-br from-stone-900 via-stone-800 to-orange-950 p-5 text-white shadow-lg">
            <div className="flex items-center justify-between gap-2 text-xs text-stone-300">
              <span className="flex min-w-0 items-center gap-2 font-semibold">
                <Wallet className="h-4 w-4 shrink-0 text-orange-400" />
                <span>Twiggy Wallet</span>
              </span>
              <span className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[10px]">Capped Balance</span>
            </div>
            <div className="mt-3 text-3xl font-extrabold">
              ₹{wallet ? wallet.balanceInr.toFixed(2) : "0.00"}
            </div>
            <p className="mt-1 text-[11px] text-stone-300">
              Refunds are credited only after review approval or free pre-prep cancellation.
            </p>
            <div className="mt-4 max-h-40 space-y-1.5 overflow-y-auto border-t border-white/10 pt-3">
              {wallet && wallet.transactions.length > 0 ? (
                wallet.transactions.map((tx) => (
                  <div key={tx.id} className="flex items-start justify-between gap-2 text-[11px]">
                    <span className="truncate text-stone-200">{tx.reason}</span>
                    <span className="shrink-0 font-bold text-emerald-300">+₹{formatInr(tx.amountInr)}</span>
                  </div>
                ))
              ) : (
                <div className="text-[11px] text-stone-400">No verified refunds yet.</div>
              )}
            </div>
          </div>

          {/* Order Picker (shows Open Ticket vs Get Help cleanly!) */}
          <div className="rounded-2xl border border-stone-200/80 bg-white p-5 shadow-sm lg:col-span-2">
            <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-stone-900">
              <AlertCircle className="h-4 w-4 text-orange-500" />
              Recent Orders (1 ticket allowed per order)
            </h2>
            {orders.length === 0 ? (
              <p className="text-xs text-stone-400">Place an order first to test claims &amp; review.</p>
            ) : (
              <div className="grid gap-2.5 sm:grid-cols-2">
                {orders.slice(0, 6).map((o) => {
                  const existingTkt = ticketByOrder.get(o.orderId);
                  const expired = !existingTkt && isHelpWindowExpired(o);
                  if (expired) {
                    return (
                      <div
                        key={o.orderId}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 bg-stone-50/50 p-3 text-left opacity-85"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-bold text-stone-900">{o.restaurantName}</div>
                          <div className="text-[10.5px] text-stone-500">
                            ₹{formatInr(o.totalInr)} • {o.status} (&gt;3h ago)
                          </div>
                        </div>
                        <a
                          href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`Order Help: ${o.orderId}`)}`}
                          className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-[10.5px] font-bold text-stone-600 transition hover:border-orange-300 hover:text-orange-700"
                        >
                          <Mail className="h-3 w-3" />
                          Email Us
                        </a>
                      </div>
                    );
                  }
                  return (
                    <button
                      key={o.orderId}
                      onClick={() =>
                        existingTkt ? setActiveTicketId(existingTkt.id) : setSelectedOrder(o)
                      }
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 bg-stone-50/70 p-3 text-left transition hover:border-orange-300 hover:bg-orange-50/40"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-bold text-stone-900">{o.restaurantName}</div>
                        <div className="text-[10.5px] text-stone-500">
                          ₹{formatInr(o.totalInr)} • {o.status}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 whitespace-nowrap rounded-lg border px-2.5 py-1 text-[10.5px] font-bold ${
                          existingTkt
                            ? "border-indigo-200 bg-indigo-50 text-indigo-700"
                            : "border-stone-200 bg-white text-orange-700"
                        }`}
                      >
                        {existingTkt ? "Open Thread" : "Report Issue"}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Tickets List + Active Discussion Thread */}
        {tickets.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-stone-500">
              Support Tickets ({tickets.length})
            </h2>
            <div className="grid items-start gap-5 lg:grid-cols-5">
              <div className="space-y-2.5 lg:col-span-2">
                {tickets.map((t) => {
                const selected = activeTicketId === t.id;
                return (
                  <button
                    key={t.id}
                    onClick={() => setActiveTicketId(t.id)}
                    className={`w-full rounded-2xl border p-3.5 text-left transition ${
                      selected
                        ? "border-stone-900 bg-stone-900 text-white shadow-md"
                        : "border-stone-200/80 bg-white hover:border-orange-300"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold">{t.id}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[9.5px] font-bold ${
                          t.status === "APPROVED_REFUNDED" || t.status === "PARTIAL_REFUNDED"
                            ? "bg-emerald-100 text-emerald-800"
                            : t.status === "REJECTED"
                              ? "bg-red-100 text-red-700"
                              : t.status === "NEEDS_INFO"
                                ? "bg-indigo-100 text-indigo-800"
                                : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {t.status}
                      </span>
                    </div>
                    <div className={`mt-1 text-xs font-semibold ${selected ? "text-stone-200" : "text-stone-700"}`}>
                      {t.issueType.replace(/_/g, " ")} • {t.restaurantName}
                    </div>
                    <div className={`mt-1 flex justify-between text-[10.5px] ${selected ? "text-stone-300" : "text-stone-500"}`}>
                      <span>Order ₹{formatInr(t.orderTotalInr)}</span>
                      <span>
                        {t.refundInr > 0
                          ? `Refunded ₹${formatInr(t.refundInr)}`
                          : t.status === "REJECTED"
                            ? "Closed • ₹0.00"
                            : t.status === "AUTO_RESOLVED"
                              ? "Resolved • ₹0.00"
                              : t.requestedRefundInr > 0
                                ? `Pending ≤₹${formatInr(t.requestedRefundInr)}`
                                : "₹0.00 payout"}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="lg:col-span-3">
              {activeTicket ? (
                <div className="rounded-2xl border border-stone-200/80 bg-white p-5 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-stone-100 pb-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <MessageSquare className="h-4 w-4 text-orange-500" />
                        <span className="font-mono text-sm font-extrabold text-stone-900">
                          {activeTicket.id}
                        </span>
                        <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-bold text-stone-700">
                          {activeTicket.status}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-stone-500">
                        Paid <strong>₹{formatInr(activeTicket.orderTotalInr)}</strong> • Already refunded{" "}
                        <strong>₹{formatInr(activeTicket.alreadyRefundedInr)}</strong> • Remaining cap{" "}
                        <strong className="text-emerald-700">₹{formatInr(activeTicket.remainingRefundableInr)}</strong>
                      </p>
                    </div>
                  </div>

                  {/* Evidence Gallery */}
                  {activeTicket.evidencePhotos?.length > 0 && (
                    <div>
                      <div className="mb-1.5 text-[10.5px] font-bold uppercase tracking-wide text-stone-400">
                        Attached Evidence ({activeTicket.evidencePhotos.length})
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {activeTicket.evidencePhotos.map((p, i) => (
                          <img
                            key={i}
                            src={p.dataUrl}
                            alt={p.name}
                            className="h-16 w-16 rounded-lg border border-stone-200 object-cover"
                          />
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Two-Way Discussion Thread */}
                  <div className="max-h-56 space-y-2.5 overflow-y-auto rounded-xl bg-stone-50 p-3">
                    {activeTicket.messages.map((m) => (
                      <div
                        key={m.id}
                        className={`rounded-xl p-2.5 text-xs ${
                          m.senderRole === "USER"
                            ? "ml-6 bg-stone-900 text-white"
                            : "mr-6 border border-stone-200 bg-white text-stone-800"
                        }`}
                      >
                        <div className={`mb-0.5 text-[10px] font-bold ${m.senderRole === "USER" ? "text-stone-300" : "text-orange-700"}`}>
                          {m.senderName}
                        </div>
                        <div>{m.body}</div>
                      </div>
                    ))}
                  </div>

                  {/* Customer Follow-up Reply (hidden once ticket is closed!) */}
                  {["APPROVED_REFUNDED", "PARTIAL_REFUNDED", "REJECTED", "AUTO_RESOLVED"].includes(activeTicket.status) ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-xs text-stone-600">
                      <span>
                        This ticket is closed (<strong>{activeTicket.status}</strong>). Still need help?
                      </span>
                      <a
                        href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`Ticket ${activeTicket.id} Follow-up`)}`}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-orange-200 bg-orange-50 px-2.5 py-1 text-[11px] font-bold text-orange-700 hover:bg-orange-100"
                      >
                        <Mail className="h-3 w-3" />
                        {SUPPORT_EMAIL}
                      </a>
                    </div>
                  ) : (
                  <div className="flex items-center gap-2">
                    <label className="cursor-pointer rounded-xl border border-stone-200 bg-stone-50 p-2 text-stone-600 hover:bg-stone-100" title="Add extra photo">
                      <Camera className="h-4 w-4" />
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={async (e) => {
                          const f = await readFilesAsDataUrls(e.target.files).catch(() => []);
                          setReplyPhotos((p) => [...p, ...f].slice(0, 3));
                        }}
                      />
                    </label>
                    <input
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          void handleSendReply();
                        }
                      }}
                      placeholder={
                        replyPhotos.length > 0
                          ? `${replyPhotos.length} photo(s) attached — add message...`
                          : "Reply to support specialist..."
                      }
                      className="flex-1 rounded-xl border border-stone-200 px-3 py-2 text-xs outline-none focus:border-orange-500"
                    />
                    <button
                      disabled={busy || (!replyText.trim() && replyPhotos.length === 0)}
                      onClick={() => void handleSendReply()}
                      className="rounded-xl bg-stone-900 p-2 text-white hover:bg-orange-600 disabled:opacity-50"
                    >
                      <Send className="h-4 w-4" />
                    </button>
                  </div>
                  )}

                  {panelError && (
                    <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                      {panelError}
                    </div>
                  )}

                  {/* Demo Ops Review Simulator (only shown for open tickets!) */}
                  {!["APPROVED_REFUNDED", "PARTIAL_REFUNDED", "REJECTED", "AUTO_RESOLVED"].includes(activeTicket.status) && (
                    <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3.5 space-y-2.5">
                      <div className="text-[11px] font-extrabold uppercase tracking-wide text-indigo-900">
                        Ops Review Simulator (Demo Verification Step)
                      </div>
                      <input
                        value={opsNote}
                        onChange={(e) => setOpsNote(e.target.value)}
                        placeholder="Optional note (auto-fills a contextual message per action)..."
                        className="w-full rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-xs outline-none"
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          disabled={busy}
                          onClick={() => void handleOpsDecision("APPROVE_FULL")}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Approve ≤₹{formatInr(Math.min(activeTicket.requestedRefundInr || activeTicket.remainingRefundableInr, activeTicket.remainingRefundableInr))}
                        </button>
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            min={1}
                            max={activeTicket.remainingRefundableInr}
                            step="1"
                            placeholder={`₹1–${Math.floor(activeTicket.remainingRefundableInr)}`}
                            value={partialAmt}
                            onChange={(e) => {
                              setPanelError(null);
                              setPartialAmt(e.target.value);
                            }}
                            className="w-24 rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[11px]"
                          />
                          <button
                            disabled={
                              busy ||
                              !(Number(partialAmt) > 0 && Number(partialAmt) <= activeTicket.remainingRefundableInr)
                            }
                            onClick={() => void handleOpsDecision("APPROVE_PARTIAL")}
                            className="rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-50 disabled:opacity-45"
                          >
                            Partial
                          </button>
                        </div>
                        <button
                          disabled={busy}
                          onClick={() => void handleOpsDecision("REQUEST_INFO")}
                          className="rounded-lg border border-indigo-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-indigo-800 hover:bg-indigo-100 disabled:opacity-50"
                        >
                          Request Info
                        </button>
                        <button
                          disabled={busy}
                          onClick={() => void handleOpsDecision("REJECT")}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-red-700 hover:bg-red-50 disabled:opacity-50"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Reject
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex min-h-[112px] items-center justify-center rounded-2xl border border-dashed border-stone-200 bg-white p-8 text-xs text-stone-400">
                  Select a ticket on the left to inspect evidence, chat, or run Ops review.
                </div>
              )}
            </div>
            </div>
          </section>
        )}

        {/* Policies */}
        <section className="space-y-3">
          <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-stone-500">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            Real-World Anti-Abuse &amp; Resolution Policies
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {POLICIES.map((p) => (
              <div key={p.title} className="rounded-2xl border border-stone-200/80 bg-white p-4 shadow-sm">
                <div className="text-xs font-extrabold text-stone-900">{p.title}</div>
                <p className="mt-1 text-[11.5px] leading-relaxed text-stone-500">{p.detail}</p>
              </div>
            ))}
          </div>
        </section>
      </div>

      {selectedOrder && (
        <ReportIssueModal
          order={selectedOrder}
          onClose={() => setSelectedOrder(null)}
          onResolved={() => void load()}
        />
      )}
    </div>
  );
};
