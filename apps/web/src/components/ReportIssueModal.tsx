import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, Camera, CheckCircle2, Clock, CreditCard, PackageX, ShieldAlert, Trash2, UtensilsCrossed, X } from "lucide-react";
import { api } from "../api";
import type { OrderSummary } from "../types";

export const SUPPORT_EMAIL = "support@twiggy.demo";
export const HELP_WINDOW_HOURS = 3;

export function isHelpWindowExpired(order: { status: string; placedAt: string; etaMin?: number }): boolean {
  if (order.status !== "DELIVERED") return false;
  const placedMs = new Date(order.placedAt).getTime();
  if (!Number.isFinite(placedMs)) return false;
  const deliveredEstMs = placedMs + (order.etaMin ?? 0) * 60_000;
  return Date.now() - deliveredEstMs > HELP_WINDOW_HOURS * 3_600_000;
}

const inrFmt = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const formatInr = (n: number | string | null | undefined) => {
  const num = Number(n ?? 0);
  return Number.isFinite(num) ? inrFmt.format(num) : "0.00";
};

const ISSUES = [
  { key: "NOT_DELIVERED", label: "Order never arrived", sub: "GPS & OTP audit review (no blind instant payout)", icon: PackageX, photoReq: false, tone: "text-red-600 bg-red-50 border-red-200" },
  { key: "DELAYED", label: "Order severely delayed", sub: "Reviewed against promised ETA before credit", icon: Clock, photoReq: false, tone: "text-amber-700 bg-amber-50 border-amber-200" },
  { key: "MISSING_ITEM", label: "Missing item(s)", sub: "Photo of bill + bag required for review", icon: UtensilsCrossed, photoReq: true, tone: "text-orange-700 bg-orange-50 border-orange-200" },
  { key: "WRONG_ITEM", label: "Wrong item delivered", sub: "Photo of received dish required", icon: AlertTriangle, photoReq: true, tone: "text-orange-700 bg-orange-50 border-orange-200" },
  { key: "DAMAGED_FOOD", label: "Spilled / cold / damaged", sub: "Photo of damaged packaging required", icon: AlertTriangle, photoReq: true, tone: "text-amber-700 bg-amber-50 border-amber-200" },
  { key: "ALLERGEN_SAFETY", label: "Allergen or diet violation", sub: "CRITICAL: Photo required + safety desk paged", icon: ShieldAlert, photoReq: true, tone: "text-red-700 bg-red-100 border-red-300" },
  { key: "PAYMENT_ISSUE", label: "Payment / double-charge check", sub: "Read-only ledger reconciliation (₹0 payout)", icon: CreditCard, photoReq: false, tone: "text-indigo-700 bg-indigo-50 border-indigo-200" },
];

export function readFilesAsDataUrls(files: FileList | null): Promise<Array<{ name: string; dataUrl: string }>> {
  if (!files) return Promise.resolve([]);
  const list = Array.from(files).slice(0, 3);
  return Promise.all(
    list.map(
      (f) =>
        new Promise<{ name: string; dataUrl: string }>((resolve, reject) => {
          if (f.size > 10_000_000) {
            reject(new Error(`${f.name} exceeds 10 MB. Please choose a smaller photo.`));
            return;
          }
          const reader = new FileReader();
          reader.onload = () => {
            const rawDataUrl = String(reader.result ?? "");
            // Auto-compress photos via canvas (max 1024px, JPEG 0.72) so uploads stay ~50-90 KB
            // and submit in <1s instead of sending multi-MB raw base64 blobs!
            if (typeof Image === "undefined" || rawDataUrl.length < 120_000) {
              resolve({ name: f.name, dataUrl: rawDataUrl });
              return;
            }
            const img = new Image();
            img.onload = () => {
              const maxDim = 1024;
              const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
              const w = Math.max(1, Math.round(img.width * scale));
              const h = Math.max(1, Math.round(img.height * scale));
              const canvas = document.createElement("canvas");
              canvas.width = w;
              canvas.height = h;
              const ctx = canvas.getContext("2d");
              if (!ctx) {
                resolve({ name: f.name, dataUrl: rawDataUrl });
                return;
              }
              ctx.drawImage(img, 0, 0, w, h);
              const compressed = canvas.toDataURL("image/jpeg", 0.72);
              const baseName = f.name.replace(/\.(png|webp|jpeg|jpg)$/i, "") || "evidence";
              resolve({
                name: `${baseName}.jpg`,
                dataUrl: compressed.length < rawDataUrl.length ? compressed : rawDataUrl,
              });
            };
            img.onerror = () => resolve({ name: f.name, dataUrl: rawDataUrl });
            img.src = rawDataUrl;
          };
          reader.onerror = () => reject(new Error(`Could not read ${f.name}`));
          reader.readAsDataURL(f);
        })
    )
  );
}

export const ReportIssueModal: React.FC<{
  order: OrderSummary;
  onClose: () => void;
  onResolved: () => void;
}> = ({ order, onClose, onResolved }) => {
  const [issueType, setIssueType] = useState("MISSING_ITEM");
  const [selectedDishes, setSelectedDishes] = useState<string[]>(
    order.items?.[0]?.dishId ? [order.items[0].dishId] : []
  );
  const [photos, setPhotos] = useState<Array<{ name: string; dataUrl: string }>>([]);
  const [desc, setDesc] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    ticket: { id: string; status: string; resolution: string; requestedRefundInr: number };
  } | null>(null);

  const selectedSpec = ISSUES.find((i) => i.key === issueType) ?? ISSUES[0];
  const needsDishPicker = issueType === "MISSING_ITEM" || issueType === "WRONG_ITEM";

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const toggleDish = (id: string) =>
    setSelectedDishes((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  const handleFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    try {
      const added = await readFilesAsDataUrls(e.target.files);
      setPhotos((prev) => [...prev, ...added].slice(0, 3));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not attach photo.");
    }
    e.target.value = "";
  };

  const handleSubmit = async () => {
    setError(null);
    if (selectedSpec.photoReq && photos.length === 0) {
      setError(`Please upload at least 1 photo for ${selectedSpec.label}.`);
      return;
    }
    if (desc.trim().length < 10) {
      setError("Please describe what happened (at least 10 characters) so the support executive can verify your claim.");
      return;
    }
    setBusy(true);
    try {
      const res = await api.reportOrderIssue({
        orderId: order.orderId,
        issueType,
        description: desc.trim(),
        affectedDishIds: needsDishPicker ? selectedDishes : undefined,
        evidencePhotos: photos,
      });
      setResult(res);
      onResolved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not submit claim.");
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Submit Support Claim"
        className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky Header */}
        <div className="flex shrink-0 items-start justify-between gap-2 border-b border-stone-100 px-6 py-4">
          <div className="min-w-0">
            <h3 className="text-lg font-extrabold text-stone-900">Submit Support Claim</h3>
            <p className="break-words text-xs text-stone-500">
              {order.restaurantName} • ₹{formatInr(order.totalInr)} •{" "}
              <span className="font-mono">{order.orderId}</span>
            </p>
          </div>
          <button onClick={onClose} className="shrink-0 rounded-lg p-1 text-stone-400 hover:bg-stone-100">
            <X className="h-5 w-5" />
          </button>
        </div>

        {result ? (
          <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
              <div className="flex items-center gap-2 text-sm font-extrabold text-amber-950">
                <CheckCircle2 className="h-5 w-5 text-amber-600" />
                Ticket {result.ticket.id} — {result.ticket.status}
              </div>
              <p className="mt-2 text-xs leading-relaxed text-amber-900">
                {result.ticket.resolution}
              </p>
              <div className="mt-3 rounded-xl border border-amber-200 bg-white px-3 py-2 text-xs text-stone-700 flex justify-between">
                <span>Credited right now</span>
                <strong className="text-stone-900">₹0.00 (Pending Review)</strong>
              </div>
              {result.ticket.requestedRefundInr > 0 && (
                <div className="mt-1.5 rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs text-stone-700 flex justify-between">
                  <span>Eligible if verified</span>
                  <strong className="text-emerald-700">Up to ₹{formatInr(result.ticket.requestedRefundInr)}</strong>
                </div>
              )}
            </div>
            <p className="text-[11px] text-stone-500">
              Open <strong>Help &amp; Wallet</strong> to chat with the support agent, add follow-up photos, or test the Ops Review decision.
            </p>
            <button
              onClick={onClose}
              className="w-full rounded-xl bg-stone-900 py-2.5 text-sm font-bold text-white hover:bg-stone-800"
            >
              Done
            </button>
          </div>
        ) : (
          <>
          <div className="flex-1 space-y-4 overflow-y-auto px-6 py-4">
            <div className="rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-[11px] text-stone-600">
              <strong>Policy:</strong> Only <strong>1 support ticket per order</strong>. Refunds are issued <strong>only after verification</strong> (never blind instant payouts) and can never exceed what you paid.
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              {ISSUES.map((iss, idx) => {
                const Icon = iss.icon;
                const active = issueType === iss.key;
                const isLastOdd = idx === ISSUES.length - 1 && ISSUES.length % 2 === 1;
                return (
                  <button
                    key={iss.key}
                    type="button"
                    onClick={() => setIssueType(iss.key)}
                    className={`flex items-start gap-2.5 rounded-xl border p-2.5 text-left transition ${
                      isLastOdd ? "sm:col-span-2" : ""
                    } ${
                      active ? `${iss.tone} ring-2 ring-stone-900/10` : "border-stone-200 bg-stone-50/50 hover:bg-stone-100"
                    }`}
                  >
                    <Icon className="mt-0.5 h-4 w-4 shrink-0" />
                    <div>
                      <div className="text-xs font-bold text-stone-900">
                        {iss.label}
                        {iss.photoReq && <span className="ml-1 text-[9px] text-red-600">*Photo</span>}
                      </div>
                      <div className="text-[10px] text-stone-600">{iss.sub}</div>
                    </div>
                  </button>
                );
              })}
            </div>

            {needsDishPicker && order.items?.length > 0 && (
              <div className="rounded-xl border border-stone-200 bg-stone-50 p-3">
                <div className="mb-2 text-xs font-bold text-stone-700">Select affected item(s):</div>
                <div className="space-y-1.5">
                  {order.items.map((it) => (
                    <label
                      key={it.dishId}
                      className="flex cursor-pointer items-center justify-between rounded-lg border border-stone-100 bg-white px-2.5 py-2 text-xs"
                    >
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={selectedDishes.includes(it.dishId)}
                          onChange={() => toggleDish(it.dishId)}
                          className="accent-orange-600"
                        />
                        {it.name} ×{it.quantity}
                      </span>
                      <span className="shrink-0 font-semibold">₹{formatInr(it.lineTotalInr ?? it.unitPriceInr * it.quantity)}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            {/* Photo Evidence Upload */}
            <div className="rounded-xl border border-dashed border-stone-300 bg-stone-50/70 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-stone-700">
                  Evidence Photos ({photos.length}/3){" "}
                  {selectedSpec.photoReq && <span className="text-red-600">*Required</span>}
                </div>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-white border border-stone-200 px-2.5 py-1 text-[11px] font-bold text-stone-800 hover:bg-stone-100">
                  <Camera className="h-3.5 w-3.5 text-orange-600" />
                  Attach Photo
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    multiple
                    onChange={(e) => void handleFiles(e)}
                    className="hidden"
                  />
                </label>
              </div>
              {photos.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {photos.map((p, i) => (
                    <div key={i} className="relative h-16 w-16 overflow-hidden rounded-lg border border-stone-200">
                      <img src={p.dataUrl} alt={p.name} className="h-full w-full object-cover" />
                      <button
                        type="button"
                        onClick={() => setPhotos((prev) => prev.filter((_, idx) => idx !== i))}
                        className="absolute right-0.5 top-0.5 rounded-full bg-black/70 p-0.5 text-white"
                      >
                        <Trash2 className="h-2.5 w-2.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <p className="mt-1.5 text-[10px] text-stone-400">
                PNG/JPEG/WebP — auto-compressed for fast upload (max 3 photos).
              </p>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between text-xs font-semibold text-stone-700">
                <label>
                  Describe what happened <span className="text-red-600">*Required</span>
                </label>
                <span
                  className={`text-[10.5px] font-medium ${
                    desc.trim().length >= 10 ? "text-emerald-600" : "text-stone-400"
                  }`}
                >
                  {desc.trim().length}/10 min
                </span>
              </div>
              <textarea
                rows={3}
                value={desc}
                onChange={(e) => setDesc(e.target.value)}
                placeholder="e.g., Seal was broken, bill shows 2 items but only 1 was inside, OTP was never shared..."
                className="w-full resize-none rounded-xl border border-stone-200 px-3 py-2 text-xs outline-none focus:border-orange-500"
              />
            </div>
          </div>

          {/* Sticky Footer */}
          <div className="shrink-0 space-y-2.5 border-t border-stone-100 bg-white px-6 py-4">
            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                {error}
              </div>
            )}

            <button
              disabled={busy || desc.trim().length < 10 || (selectedSpec.photoReq && photos.length === 0)}
              onClick={() => void handleSubmit()}
              className="w-full rounded-xl bg-orange-600 py-2.5 text-sm font-bold text-white transition hover:bg-orange-700 disabled:opacity-45"
            >
              {busy ? "Submitting for review..." : "Submit Claim for Specialist Review"}
            </button>
          </div>
          </>
        )}
      </div>
    </div>,
    document.body
  );
};
