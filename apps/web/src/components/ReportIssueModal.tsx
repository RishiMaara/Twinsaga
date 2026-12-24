import React, { useState } from "react";
import { AlertTriangle, Camera, CheckCircle2, Clock, CreditCard, PackageX, ShieldAlert, Trash2, UtensilsCrossed, X } from "lucide-react";
import { api } from "../api";
import type { OrderSummary } from "../types";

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
          if (f.size > 1_100_000) {
            reject(new Error(`${f.name} exceeds 1 MB. Please choose a smaller photo.`));
            return;
          }
          const reader = new FileReader();
          reader.onload = () => resolve({ name: f.name, dataUrl: String(reader.result ?? "") });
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
    if (issueType === "NOT_DELIVERED" && desc.trim().length < 10) {
      setError("Please describe what happened (at least 10 characters) so Ops can investigate.");
      return;
    }
    setBusy(true);
    try {
      const res = await api.reportOrderIssue({
        orderId: order.orderId,
        issueType,
        description: desc.trim() || undefined,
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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
        <div className="mb-4 flex items-start justify-between gap-2">
          <div>
            <h3 className="text-lg font-extrabold text-stone-900">Submit Support Claim</h3>
            <p className="text-xs text-stone-500">
              {order.restaurantName} • ₹{order.totalInr} •{" "}
              <span className="font-mono">{order.orderId}</span>
            </p>
          </div>
          <button onClick={onClose} className="rounded-lg p-1 text-stone-400 hover:bg-stone-100">
            <X className="h-5 w-5" />
          </button>
        </div>

        {result ? (
          <div className="space-y-4">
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
                  <strong className="text-emerald-700">Up to ₹{result.ticket.requestedRefundInr}</strong>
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
          <div className="space-y-4">
            <div className="rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-[11px] text-stone-600">
              <strong>Policy:</strong> Only <strong>1 support ticket per order</strong>. Refunds are issued <strong>only after verification</strong> (never blind instant payouts) and can never exceed what you paid.
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              {ISSUES.map((iss) => {
                const Icon = iss.icon;
                const active = issueType === iss.key;
                return (
                  <button
                    key={iss.key}
                    type="button"
                    onClick={() => setIssueType(iss.key)}
                    className={`flex items-start gap-2.5 rounded-xl border p-2.5 text-left transition ${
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
                      <span className="font-semibold">₹{it.lineTotalInr ?? it.unitPriceInr * it.quantity}</span>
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
                PNG/JPEG/WebP, max 1 MB each. Uploaded securely to the ticket for Ops verification.
              </p>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-600">
                Describe what happened {issueType === "NOT_DELIVERED" && <span className="text-red-600">*</span>}
              </label>
              <textarea
                rows={2}
                value={desc}
                onChange={(e) => setDesc(e.target.value)}
                placeholder="e.g., Seal was broken, bill shows 2 items but only 1 was inside, OTP was never shared..."
                className="w-full resize-none rounded-xl border border-stone-200 px-3 py-2 text-xs outline-none focus:border-orange-500"
              />
            </div>

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                {error}
              </div>
            )}

            <button
              disabled={busy}
              onClick={() => void handleSubmit()}
              className="w-full rounded-xl bg-orange-600 py-2.5 text-sm font-bold text-white hover:bg-orange-700 disabled:opacity-50"
            >
              {busy ? "Submitting for review..." : "Submit Claim for Specialist Review"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
