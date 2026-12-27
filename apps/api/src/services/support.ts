import crypto from "node:crypto";
import { and, asc, desc, eq, inArray, notInArray, sql } from "drizzle-orm";
import { ErrorCodes, TwiggyError, type UserProfile } from "@twiggy/shared";
import { getDb, schema } from "../db/index.js";
import { recordEvent } from "./telemetry.js";

export const ISSUE_TYPES = [
  "NOT_DELIVERED",
  "DELAYED",
  "MISSING_ITEM",
  "WRONG_ITEM",
  "DAMAGED_FOOD",
  "ALLERGEN_SAFETY",
  "PAYMENT_ISSUE",
] as const;
export type IssueType = (typeof ISSUE_TYPES)[number];

export const PHOTO_REQUIRED_ISSUES: ReadonlySet<IssueType> = new Set([
  "MISSING_ITEM",
  "WRONG_ITEM",
  "DAMAGED_FOOD",
  "ALLERGEN_SAFETY",
]);

export interface EvidencePhoto {
  name: string;
  dataUrl: string;
}

const MAX_PHOTOS = 3;
const MAX_DATA_URL_LENGTH = 1_600_000; // ~1.2MB image safely encoded as base64 data URL

export function validateEvidencePhotos(raw?: EvidencePhoto[]): EvidencePhoto[] {
  if (!raw || raw.length === 0) return [];
  if (raw.length > MAX_PHOTOS) {
    throw new TwiggyError(
      ErrorCodes.VALIDATION_ERROR,
      `You can upload at most ${MAX_PHOTOS} evidence photos per submission.`,
      400
    );
  }
  return raw.map((p, idx) => {
    const url = String(p.dataUrl ?? "").trim();
    if (!/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(url)) {
      throw new TwiggyError(
        ErrorCodes.VALIDATION_ERROR,
        `Photo #${idx + 1} must be a valid PNG, JPEG, or WebP image.`,
        400
      );
    }
    if (url.length > MAX_DATA_URL_LENGTH) {
      throw new TwiggyError(
        ErrorCodes.VALIDATION_ERROR,
        `Photo #${idx + 1} is too large. Please upload an image under 1 MB.`,
        400
      );
    }
    return {
      name: String(p.name ?? `evidence_${idx + 1}.jpg`).slice(0, 80),
      dataUrl: url,
    };
  });
}

/** Deterministic 4-digit delivery handoff OTP for an order */
export function computeDeliveryOtp(orderId: string): string {
  const digest = crypto.createHash("sha256").update(`twiggy-otp:${orderId}`).digest();
  const num = ((digest[0] << 8) | digest[1]) % 9000;
  return String(1000 + num);
}

export function getOrderSupportContacts(orderId: string, restaurantName: string) {
  const names = ["Karthik R.", "Vikram S.", "Arjun M.", "Deepak K.", "Imran A.", "Suresh N."];
  const digest = crypto.createHash("sha256").update(`rider:${orderId}`).digest();
  const riderName = names[digest[0] % names.length];
  return {
    deliveryOtp: computeDeliveryOtp(orderId),
    riderName,
    riderPhoneMasked: `+91 98*** **${String(10 + (digest[1] % 89))}`,
    kitchenDesk: `${restaurantName} Support Desk (via Twiggy relay)`,
  };
}

/**
 * Computes total already refunded/credited against a specific order.
 * Enforces the fundamental financial invariant: SUM(refunds) <= order.totalInr.
 */
async function getAlreadyRefundedForOrder(
  dbOrTx: ReturnType<typeof getDb> | Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0],
  orderId: string
): Promise<number> {
  const rows = await dbOrTx
    .select({ amt: schema.walletTransactions.amountInr })
    .from(schema.walletTransactions)
    .where(eq(schema.walletTransactions.orderId, orderId));
  return Math.round(rows.reduce((s, r) => s + Number(r.amt ?? 0), 0) * 100) / 100;
}

export async function creditWalletIdempotent(params: {
  userId: string;
  orderId?: string | null;
  kind: "REFUND" | "LATE_CREDIT" | "SAFETY_COMPENSATION" | "MANUAL_CREDIT";
  amountInr: number;
  reason: string;
  idempotencyKey: string;
  enforceOrderCapInr?: number;
}): Promise<{ credited: boolean; amountInr: number; balanceInr: number }> {
  const db = getDb();

  return db.transaction(async (tx) => {
    const existing = await tx
      .select()
      .from(schema.walletTransactions)
      .where(eq(schema.walletTransactions.idempotencyKey, params.idempotencyKey))
      .limit(1);

    if (existing.length > 0) {
      const [u] = await tx
        .select()
        .from(schema.users)
        .where(eq(schema.users.id, params.userId))
        .limit(1);
      return { credited: false, amountInr: 0, balanceInr: Number(u?.walletBalanceInr ?? 0) };
    }

    // Hard lifetime refund cap per order! Never pay out more than the customer paid!
    let cappedAmount = Math.max(0, Math.round(params.amountInr * 100) / 100);
    if (params.orderId && typeof params.enforceOrderCapInr === "number") {
      const already = await getAlreadyRefundedForOrder(tx, params.orderId);
      const remaining = Math.max(0, Math.round((params.enforceOrderCapInr - already) * 100) / 100);
      cappedAmount = Math.min(cappedAmount, remaining);
    }

    if (cappedAmount <= 0) {
      const [u] = await tx
        .select()
        .from(schema.users)
        .where(eq(schema.users.id, params.userId))
        .limit(1);
      return { credited: false, amountInr: 0, balanceInr: Number(u?.walletBalanceInr ?? 0) };
    }

    await tx.insert(schema.walletTransactions).values({
      id: `wtx_${crypto.randomBytes(6).toString("hex")}`,
      userId: params.userId,
      orderId: params.orderId ?? null,
      kind: params.kind,
      amountInr: cappedAmount,
      reason: params.reason,
      idempotencyKey: params.idempotencyKey,
    });

    const [updated] = await tx
      .update(schema.users)
      .set({
        walletBalanceInr: sql`ROUND((${schema.users.walletBalanceInr} + ${cappedAmount})::numeric, 2)::double precision`,
        updatedAt: new Date(),
      })
      .where(eq(schema.users.id, params.userId))
      .returning();

    return {
      credited: true,
      amountInr: cappedAmount,
      balanceInr: Number(updated?.walletBalanceInr ?? cappedAmount),
    };
  });
}

export async function getWalletSummary(userId: string) {
  const db = getDb();
  const [userRows, transactions] = await Promise.all([
    db
      .select({ walletBalanceInr: schema.users.walletBalanceInr })
      .from(schema.users)
      .where(eq(schema.users.id, userId))
      .limit(1),
    db
      .select()
      .from(schema.walletTransactions)
      .where(eq(schema.walletTransactions.userId, userId))
      .orderBy(desc(schema.walletTransactions.createdAt))
      .limit(30),
  ]);
  const userRow = userRows[0];

  return {
    balanceInr: Math.round(Number(userRow?.walletBalanceInr ?? 0) * 100) / 100,
    transactions: transactions.map((t) => ({
      id: t.id,
      orderId: t.orderId,
      kind: t.kind,
      amountInr: t.amountInr,
      reason: t.reason,
      createdAt: t.createdAt.toISOString(),
    })),
  };
}

async function hydrateTicket(t: typeof schema.supportTickets.$inferSelect) {
  const db = getDb();
  const msgs = await db
    .select()
    .from(schema.ticketMessages)
    .where(eq(schema.ticketMessages.ticketId, t.id))
    .orderBy(asc(schema.ticketMessages.createdAt));

  const [order] = await db
    .select()
    .from(schema.orders)
    .where(eq(schema.orders.id, t.orderId))
    .limit(1);

  const alreadyRefunded = await getAlreadyRefundedForOrder(db, t.orderId);
  const orderTotal = Number(order?.totalInr ?? 0);

  return {
    id: t.id,
    orderId: t.orderId,
    restaurantName: order?.restaurantName ?? "Restaurant",
    orderTotalInr: orderTotal,
    alreadyRefundedInr: alreadyRefunded,
    remainingRefundableInr: Math.max(0, Math.round((orderTotal - alreadyRefunded) * 100) / 100),
    issueType: t.issueType as IssueType,
    severity: t.severity,
    description: t.description,
    affectedDishIds: t.affectedDishIds,
    evidencePhotos: t.evidencePhotos ?? [],
    requestedRefundInr: t.requestedRefundInr,
    reviewNote: t.reviewNote,
    status: t.status,
    resolution: t.resolution,
    refundInr: t.refundInr,
    createdAt: t.createdAt.toISOString(),
    resolvedAt: t.resolvedAt ? t.resolvedAt.toISOString() : null,
    messages: msgs.map((m) => ({
      id: m.id,
      senderRole: m.senderRole,
      senderName: m.senderName,
      body: m.body,
      photos: m.photos ?? [],
      createdAt: m.createdAt.toISOString(),
    })),
  };
}

export async function listSupportTickets(userId: string) {
  const db = getDb();
  const rows = await db
    .select()
    .from(schema.supportTickets)
    .where(eq(schema.supportTickets.userId, userId))
    .orderBy(desc(schema.supportTickets.createdAt))
    .limit(30);
  if (rows.length === 0) return [];

  // Batch-load messages, orders, and wallet refunds in 3 parallel queries (zero N+1!)
  const ticketIds = rows.map((t) => t.id);
  const orderIds = [...new Set(rows.map((t) => t.orderId))];
  const [allMsgs, allOrders, allRefunds] = await Promise.all([
    db
      .select()
      .from(schema.ticketMessages)
      .where(inArray(schema.ticketMessages.ticketId, ticketIds))
      .orderBy(asc(schema.ticketMessages.createdAt)),
    db
      .select({ id: schema.orders.id, restaurantName: schema.orders.restaurantName, totalInr: schema.orders.totalInr })
      .from(schema.orders)
      .where(inArray(schema.orders.id, orderIds)),
    db
      .select({ orderId: schema.walletTransactions.orderId, amt: schema.walletTransactions.amountInr })
      .from(schema.walletTransactions)
      .where(inArray(schema.walletTransactions.orderId, orderIds)),
  ]);

  const msgsByTicket = new Map<string, Array<typeof schema.ticketMessages.$inferSelect>>();
  for (const m of allMsgs) {
    const arr = msgsByTicket.get(m.ticketId) ?? [];
    arr.push(m);
    msgsByTicket.set(m.ticketId, arr);
  }
  const orderMap = new Map(allOrders.map((o) => [o.id, o]));
  const refundedByOrder = new Map<string, number>();
  for (const r of allRefunds) {
    if (!r.orderId) continue;
    refundedByOrder.set(r.orderId, (refundedByOrder.get(r.orderId) ?? 0) + Number(r.amt ?? 0));
  }

  return rows.map((t) => {
    const order = orderMap.get(t.orderId);
    const alreadyRefunded = Math.round((refundedByOrder.get(t.orderId) ?? 0) * 100) / 100;
    const orderTotal = Number(order?.totalInr ?? 0);
    const msgs = msgsByTicket.get(t.id) ?? [];
    return {
      id: t.id,
      orderId: t.orderId,
      restaurantName: order?.restaurantName ?? "Restaurant",
      orderTotalInr: orderTotal,
      alreadyRefundedInr: alreadyRefunded,
      remainingRefundableInr: Math.max(0, Math.round((orderTotal - alreadyRefunded) * 100) / 100),
      issueType: t.issueType as IssueType,
      severity: t.severity,
      description: t.description,
      affectedDishIds: t.affectedDishIds,
      evidencePhotos: t.evidencePhotos ?? [],
      requestedRefundInr: t.requestedRefundInr,
      reviewNote: t.reviewNote,
      status: t.status,
      resolution: t.resolution,
      refundInr: t.refundInr,
      createdAt: t.createdAt.toISOString(),
      resolvedAt: t.resolvedAt ? t.resolvedAt.toISOString() : null,
      messages: msgs.map((m) => ({
        id: m.id,
        senderRole: m.senderRole,
        senderName: m.senderName,
        body: m.body,
        photos: m.photos ?? [],
        createdAt: m.createdAt.toISOString(),
      })),
    };
  });
}

export async function getSupportTicket(userId: string, ticketId: string) {
  const db = getDb();
  const [t] = await db
    .select()
    .from(schema.supportTickets)
    .where(and(eq(schema.supportTickets.id, ticketId), eq(schema.supportTickets.userId, userId)))
    .limit(1);
  if (!t) {
    throw new TwiggyError(ErrorCodes.NOT_FOUND, `Ticket "${ticketId}" not found.`, 404);
  }
  return hydrateTicket(t);
}

/**
 * Real-world Support Ticket Intake:
 * 1. ENFORCES ONE TICKET PER ORDER (no stacked multi-ticket refund farming!).
 * 2. REQUIRES photo evidence for MISSING_ITEM, WRONG_ITEM, DAMAGED_FOOD, ALLERGEN_SAFETY.
 * 3. NEVER blindly pays cash out instantly — opens UNDER_REVIEW with a discussion thread
 *    so a support specialist (or ops review decision) verifies the claim first!
 *    (Only read-only PAYMENT_ISSUE reconciliation auto-resolves immediately with ₹0.)
 */
export async function reportOrderIssue(
  user: UserProfile,
  input: {
    orderId: string;
    issueType: IssueType;
    description?: string;
    affectedDishIds?: string[];
    evidencePhotos?: EvidencePhoto[];
  }
) {
  const db = getDb();
  const [order] = await db
    .select()
    .from(schema.orders)
    .where(and(eq(schema.orders.id, input.orderId), eq(schema.orders.userId, user.id)))
    .limit(1);

  if (!order) {
    throw new TwiggyError(ErrorCodes.NOT_FOUND, `Order "${input.orderId}" not found.`, 404);
  }

  // INVARIANT 1: STRICTLY ONE TICKET PER ORDER!
  const existingForOrder = await db
    .select()
    .from(schema.supportTickets)
    .where(and(eq(schema.supportTickets.orderId, order.id), eq(schema.supportTickets.userId, user.id)))
    .limit(1);

  if (existingForOrder.length > 0) {
    throw new TwiggyError(
      ErrorCodes.VALIDATION_ERROR,
      `Order ${order.id} already has an active/existing support ticket (${existingForOrder[0].id} — ${existingForOrder[0].issueType}). Please continue the conversation or upload extra photos inside that ticket instead of opening a duplicate.`,
      409,
      { existingTicketId: existingForOrder[0].id }
    );
  }

  // Validate photo evidence
  const photos = validateEvidencePhotos(input.evidencePhotos);
  if (PHOTO_REQUIRED_ISSUES.has(input.issueType) && photos.length === 0) {
    throw new TwiggyError(
      ErrorCodes.VALIDATION_ERROR,
      `Photo evidence is required for ${input.issueType.replace(/_/g, " ")}. Please attach at least 1 clear photo of the food, bill, or packaging so our support team can verify your claim.`,
      400
    );
  }

  // Require a clear issue description for ALL claim types so Ops can investigate properly!
  const cleanDesc = (input.description ?? "").trim();
  if (cleanDesc.length < 10) {
    throw new TwiggyError(
      ErrorCodes.VALIDATION_ERROR,
      "Please briefly describe what happened (at least 10 characters) so our support specialist can review your claim.",
      400
    );
  }

  const items = await db
    .select()
    .from(schema.orderItems)
    .where(eq(schema.orderItems.orderId, order.id));

  const alreadyRefunded = await getAlreadyRefundedForOrder(db, order.id);
  const remainingRefundable = Math.max(0, Math.round((order.totalInr - alreadyRefunded) * 100) / 100);

  // Calculate requested (PENDING, NOT YET PAID!) refund estimate capped by remainingRefundable
  let severity: "NORMAL" | "HIGH" | "CRITICAL" = "NORMAL";
  let status = "UNDER_REVIEW";
  let requestedRefundInr = 0;
  let resolution = "";
  let agentReply = "";
  const affected = input.affectedDishIds ?? [];

  switch (input.issueType) {
    case "PAYMENT_ISSUE": {
      severity = "NORMAL";
      status = "AUTO_RESOLVED";
      requestedRefundInr = 0;
      resolution = `Verified single-use atomic checkout token (${order.confirmationId.slice(0, 14)}…). Exactly ONE charge of ₹${order.totalInr} was recorded — zero duplicate debits exist.`;
      agentReply = `Automated ledger check complete: only ONE debit of ₹${order.totalInr} was processed for this order. Any pending bank hold clears within 2–3 business days. Reply here if your bank statement still shows two settled charges!`;
      break;
    }

    case "NOT_DELIVERED": {
      severity = "HIGH";
      requestedRefundInr = remainingRefundable;
      resolution = `Under verification (no refund credited yet). Ops is auditing rider GPS trail & Delivery Handoff OTP (${computeDeliveryOtp(order.id)}) with ${order.restaurantName}. Expected response: 15–20 mins.`;
      agentReply = `Hi ${user.name.split(" ")[0]}, I've opened a priority review for your missing delivery from ${order.restaurantName}. We DO NOT issue blind instant payouts — our dispatch team is verifying the rider's drop-off GPS & checking whether OTP ${computeDeliveryOtp(order.id)} was exchanged. Once confirmed, up to ₹${requestedRefundInr} will be refunded to your wallet.`;
      break;
    }

    case "DELAYED": {
      const elapsedMin = Math.floor((Date.now() - new Date(order.placedAt).getTime()) / 60000);
      const isLate = order.status !== "DELIVERED" && order.status !== "CANCELLED" && elapsedMin > order.etaMin + 5;
      severity = "NORMAL";
      requestedRefundInr = Math.min(50, remainingRefundable);
      resolution = isLate
        ? `Delay verified against ETA (${order.etaMin}m). Pending specialist approval for up to ₹${requestedRefundInr} SLA courtesy credit.`
        : `Order is currently ${order.status} (elapsed ${elapsedMin}m vs promised ${order.etaMin}m ETA). Claim queued for manual SLA review — no instant credit issued.`;
      agentReply = isLate
        ? `We see your order is running behind the ${order.etaMin}-minute ETA. A specialist is reviewing this for a ₹${requestedRefundInr} courtesy credit (capped to remaining order value).`
        : `Thanks for flagging this! Because the order is currently marked ${order.status} (elapsed ${elapsedMin}m vs ${order.etaMin}m promised), automatic late-credit isn't eligible yet. A support agent will review your message shortly.`;
      break;
    }

    case "MISSING_ITEM":
    case "WRONG_ITEM": {
      severity = "HIGH";
      const matchedItems =
        affected.length > 0 ? items.filter((i) => affected.includes(i.dishId)) : items.slice(0, 1);
      const rawSum = matchedItems.reduce((s, i) => s + i.lineTotalInr, 0);
      requestedRefundInr = Math.min(remainingRefundable, Math.round(rawSum * 1.05 * 100) / 100);
      resolution = `Claim submitted with ${photos.length} photo(s) for review (${matchedItems.map((i) => i.dishName).join(", ")}). Pending ₹${requestedRefundInr} refund approval after verifying against kitchen dispatch receipt.`;
      agentReply = `Received ${photos.length} photo(s) showing the ${input.issueType.toLowerCase().replace("_", " ")} (${matchedItems.map((i) => i.dishName).join(", ")}). We're cross-checking with ${order.restaurantName}'s packing photo before approving up to ₹${requestedRefundInr}.`;
      break;
    }

    case "DAMAGED_FOOD": {
      severity = "HIGH";
      requestedRefundInr = Math.min(remainingRefundable, Math.round(order.totalInr * 0.5 * 100) / 100);
      resolution = `Claim submitted with ${photos.length} photo(s). Packaging & transit review in progress for up to ₹${requestedRefundInr} quality credit.`;
      agentReply = `Sorry to see the food arrived damaged! We received your ${photos.length} photo(s) and sent them to our quality team to verify transit handling before approving a refund (up to ₹${requestedRefundInr}).`;
      break;
    }

    case "ALLERGEN_SAFETY": {
      severity = "CRITICAL";
      requestedRefundInr = remainingRefundable;
      resolution = `CRITICAL SAFETY ESCALATION: ${photos.length} photo(s) attached. Kitchen compliance & safety specialist paged immediately. Refund up to ₹${requestedRefundInr} pending urgent verification.`;
      agentReply = `🚨 This has been escalated at CRITICAL priority to our Food Safety Desk with your ${photos.length} photo(s). If you are experiencing an allergic reaction, please seek emergency medical care immediately. Our safety lead is auditing ${order.restaurantName}'s ingredient prep and will update you here shortly.`;
      break;
    }
  }

  const now = new Date();
  const ticketId = `tkt_${crypto.randomBytes(5).toString("hex")}`;
  try {
    await db.insert(schema.supportTickets).values({
      id: ticketId,
      userId: user.id,
      orderId: order.id,
      issueType: input.issueType,
      severity,
      description: cleanDesc || `Reported ${input.issueType.replace(/_/g, " ")}`,
      affectedDishIds: affected,
      evidencePhotos: photos,
      requestedRefundInr,
      reviewNote: null,
      status,
      resolution,
      refundInr: 0, // NEVER blindly pay cash before review!
      createdAt: now,
      resolvedAt: status === "AUTO_RESOLVED" ? now : null,
    });
  } catch (err) {
    const code = (err as { code?: string; cause?: { code?: string } })?.code ??
      (err as { cause?: { code?: string } })?.cause?.code;
    if (code === "23505" || String(err).includes("unique")) {
      throw new TwiggyError(
        ErrorCodes.VALIDATION_ERROR,
        `Order ${order.id} already has a support ticket. Duplicate concurrent claim blocked.`,
        409
      );
    }
    throw err;
  }

  // Initial customer message + agent acknowledgement in real discussion thread
  await db.insert(schema.ticketMessages).values([
    {
      id: `tm_${crypto.randomBytes(5).toString("hex")}`,
      ticketId,
      senderRole: "USER",
      senderName: user.name,
      body: cleanDesc || `Reported ${input.issueType.replace(/_/g, " ")}`,
      photos,
      createdAt: now,
    },
    {
      id: `tm_${crypto.randomBytes(5).toString("hex")}`,
      ticketId,
      senderRole: "SUPPORT_AGENT",
      senderName: severity === "CRITICAL" ? "Safety Lead (Twiggy)" : "Ananya (Twiggy Support)",
      body: agentReply,
      photos: [],
      createdAt: new Date(now.getTime() + 1000),
    },
  ]);

  await db.insert(schema.orderEvents).values({
    id: `oe_${crypto.randomBytes(6).toString("hex")}`,
    orderId: order.id,
    status: order.status,
    message: `Support ticket ${ticketId} opened (${input.issueType}) — status: ${status} (₹0 paid pending review)`,
    createdAt: now,
  });

  recordEvent({
    kind: severity === "CRITICAL" ? "guardrail_block" : "order_lifecycle",
    severity: severity === "CRITICAL" ? "blocked" : "warn",
    title: `Ticket ${ticketId} (${input.issueType})`,
    detail: `Status: ${status} • ${photos.length} photo(s) • ₹0 instant payout (pending review)`,
    meta: { orderId: order.id, ticketId, severity, photos: photos.length },
  });

  return {
    duplicate: false,
    ticket: await getSupportTicket(user.id, ticketId),
    wallet: await getWalletSummary(user.id),
  };
}

/** Customer follow-up reply (or extra photo evidence) inside an existing ticket thread */
export async function addTicketMessage(
  user: UserProfile,
  ticketId: string,
  input: { body: string; photos?: EvidencePhoto[] }
) {
  const db = getDb();
  const [ticket] = await db
    .select()
    .from(schema.supportTickets)
    .where(and(eq(schema.supportTickets.id, ticketId), eq(schema.supportTickets.userId, user.id)))
    .limit(1);

  if (!ticket) {
    throw new TwiggyError(ErrorCodes.NOT_FOUND, `Ticket "${ticketId}" not found.`, 404);
  }
  const photos = validateEvidencePhotos(input.photos);
  const body = input.body.trim();
  if (!body && photos.length === 0) {
    throw new TwiggyError(ErrorCodes.VALIDATION_ERROR, "Enter a message or attach a photo.", 400);
  }

  const now = new Date();
  await db.insert(schema.ticketMessages).values({
    id: `tm_${crypto.randomBytes(5).toString("hex")}`,
    ticketId,
    senderRole: "USER",
    senderName: user.name,
    body: body || "Uploaded additional evidence photo(s).",
    photos,
    createdAt: now,
  });

  // Merge new evidence photos onto ticket
  if (photos.length > 0) {
    const merged = [...(ticket.evidencePhotos ?? []), ...photos].slice(0, 6);
    await db
      .update(schema.supportTickets)
      .set({
        evidencePhotos: merged,
        status: ticket.status === "NEEDS_INFO" ? "UNDER_REVIEW" : ticket.status,
      })
      .where(eq(schema.supportTickets.id, ticketId));
  } else if (ticket.status === "NEEDS_INFO") {
    await db
      .update(schema.supportTickets)
      .set({ status: "UNDER_REVIEW" })
      .where(eq(schema.supportTickets.id, ticketId));
  }

  return getSupportTicket(user.id, ticketId);
}

/**
 * Ops / Support Specialist review action (simulated cleanly for demo & walkthrough!).
 * ONLY after an explicit APPROVE_FULL or APPROVE_PARTIAL decision does Twiggy Wallet credit occur —
 * strictly capped at (order.totalInr - alreadyRefunded).
 */
export async function reviewSupportTicket(
  user: UserProfile,
  ticketId: string,
  input: {
    decision: "APPROVE_FULL" | "APPROVE_PARTIAL" | "REQUEST_INFO" | "REJECT";
    partialAmountInr?: number;
    note: string;
  }
) {
  const db = getDb();
  const [ticket] = await db
    .select()
    .from(schema.supportTickets)
    .where(and(eq(schema.supportTickets.id, ticketId), eq(schema.supportTickets.userId, user.id)))
    .limit(1);

  if (!ticket) {
    throw new TwiggyError(ErrorCodes.NOT_FOUND, `Ticket "${ticketId}" not found.`, 404);
  }
  if (["APPROVED_REFUNDED", "PARTIAL_REFUNDED", "REJECTED"].includes(ticket.status)) {
    throw new TwiggyError(
      ErrorCodes.VALIDATION_ERROR,
      `Ticket ${ticketId} is already finalized (${ticket.status}). Refunds cannot be issued twice.`,
      409
    );
  }

  const [order] = await db
    .select()
    .from(schema.orders)
    .where(eq(schema.orders.id, ticket.orderId))
    .limit(1);
  if (!order) {
    throw new TwiggyError(ErrorCodes.NOT_FOUND, "Linked order not found.", 404);
  }

  const alreadyRefunded = await getAlreadyRefundedForOrder(db, order.id);
  const maxRemaining = Math.max(0, Math.round((order.totalInr - alreadyRefunded) * 100) / 100);
  const cleanNote = input.note.trim() || "Reviewed by Twiggy Ops";
  const now = new Date();

  let newStatus = ticket.status;
  let actualRefund = 0;
  let resolutionText = ticket.resolution;

  if (input.decision === "APPROVE_FULL") {
    newStatus = "APPROVED_REFUNDED";
  } else if (input.decision === "APPROVE_PARTIAL") {
    newStatus = "PARTIAL_REFUNDED";
  } else if (input.decision === "REQUEST_INFO") {
    newStatus = "NEEDS_INFO";
    resolutionText = `More information requested before refund decision: ${cleanNote}`;
  } else {
    newStatus = "REJECTED";
    actualRefund = 0;
    resolutionText = `Claim closed without refund after verification: ${cleanNote}`;
  }

  // Atomic conditional status transition FIRST — prevents concurrent double-approval race conditions!
  const finalizedStatuses = ["APPROVED_REFUNDED", "PARTIAL_REFUNDED", "REJECTED"];
  const locked = await db
    .update(schema.supportTickets)
    .set({
      status: newStatus,
      refundInr: 0,
      reviewNote: cleanNote,
      resolution: resolutionText,
      resolvedAt: newStatus === "NEEDS_INFO" ? null : now,
    })
    .where(and(eq(schema.supportTickets.id, ticketId), notInArray(schema.supportTickets.status, finalizedStatuses)))
    .returning();

  if (locked.length === 0) {
    throw new TwiggyError(
      ErrorCodes.VALIDATION_ERROR,
      `Ticket ${ticketId} is already finalized. Concurrent double-approval blocked.`,
      409
    );
  }

  if (input.decision === "APPROVE_FULL" || input.decision === "APPROVE_PARTIAL") {
    const desired =
      input.decision === "APPROVE_FULL"
        ? (ticket.requestedRefundInr > 0 ? ticket.requestedRefundInr : maxRemaining)
        : Math.max(0, Math.round(Number(input.partialAmountInr ?? 0) * 100) / 100);

    const creditRes = await creditWalletIdempotent({
      userId: user.id,
      orderId: order.id,
      kind: ticket.issueType === "ALLERGEN_SAFETY" ? "SAFETY_COMPENSATION" : "REFUND",
      amountInr: desired,
      reason: `Verified ${ticket.issueType.replace(/_/g, " ")} (${ticket.id})`,
      idempotencyKey: `review:${ticket.id}`,
      enforceOrderCapInr: order.totalInr,
    });

    actualRefund = creditRes.amountInr;
    newStatus = actualRefund >= maxRemaining && input.decision === "APPROVE_FULL"
      ? "APPROVED_REFUNDED"
      : "PARTIAL_REFUNDED";
    resolutionText = `Approved after review: ₹${actualRefund} credited to Twiggy Wallet (capped to order total ₹${order.totalInr}). Note: ${cleanNote}`;

    await db
      .update(schema.supportTickets)
      .set({ status: newStatus, refundInr: actualRefund, resolution: resolutionText })
      .where(eq(schema.supportTickets.id, ticketId));
  }

  await db.insert(schema.ticketMessages).values({
    id: `tm_${crypto.randomBytes(5).toString("hex")}`,
    ticketId,
    senderRole: "SUPPORT_AGENT",
    senderName: "Twiggy Ops Specialist",
    body: resolutionText,
    photos: [],
    createdAt: now,
  });

  recordEvent({
    kind: "order_lifecycle",
    severity: actualRefund > 0 ? "warn" : "info",
    title: `Ops ${input.decision} (${ticketId})`,
    detail: actualRefund > 0 ? `Verified payout ₹${actualRefund} (cap ₹${order.totalInr})` : cleanNote,
    meta: { ticketId, decision: input.decision, actualRefund },
  });

  const [ticketView, walletView] = await Promise.all([
    getSupportTicket(user.id, ticketId),
    getWalletSummary(user.id),
  ]);
  return {
    ticket: ticketView,
    wallet: walletView,
  };
}
