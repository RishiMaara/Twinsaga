import crypto from "node:crypto";

/**
 * Upstash QStash delayed webhook publisher + HMAC-SHA256 JWT signature verifier.
 * Zero extra npm deps; falls back seamlessly to atomic on-read + timer dispatch
 * when QSTASH_TOKEN / PUBLIC_BASE_URL are not configured.
 */

export type SchedulerBackend = "upstash-qstash" | "on-read-poll";

export interface QStashPublishResult {
  queued: boolean;
  backend: SchedulerBackend;
  messageId?: string;
  reason?: string;
}

function getPublicBaseUrl(): string | null {
  const explicit = process.env.PUBLIC_BASE_URL?.trim().replace(/\/+$/, "");
  if (explicit && /^https?:\/\//i.test(explicit)) return explicit;
  const vercel = process.env.VERCEL_URL?.trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  if (vercel) return `https://${vercel}`;
  return null;
}

export function getSchedulerBackend(): SchedulerBackend {
  return process.env.QSTASH_TOKEN?.trim() && getPublicBaseUrl() ? "upstash-qstash" : "on-read-poll";
}

export async function scheduleQStashDispatch(
  scheduledOrderId: string,
  scheduledFor: Date,
  fetchImpl: typeof fetch = fetch
): Promise<QStashPublishResult> {
  const token = process.env.QSTASH_TOKEN?.trim();
  const baseUrl = getPublicBaseUrl();
  if (!token || !baseUrl) {
    return {
      queued: false,
      backend: "on-read-poll",
      reason: "QSTASH_TOKEN or PUBLIC_BASE_URL not configured — using atomic on-read dispatcher.",
    };
  }

  const qstashBase = (process.env.QSTASH_URL?.trim() || "https://qstash.upstash.io").replace(/\/+$/, "");
  const delaySec = Math.max(0, Math.ceil((scheduledFor.getTime() - Date.now()) / 1000));
  const targetUrl = `${baseUrl}/api/internal/scheduled-dispatch`;

  try {
    const res = await fetchImpl(`${qstashBase}/v2/publish/${encodeURIComponent(targetUrl)}`, {
      method: "POST",
      signal: AbortSignal.timeout(4000),
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "Upstash-Delay": `${delaySec}s`,
        "Upstash-Deduplication-Id": `sch_${scheduledOrderId}`,
        "Upstash-Retries": "3",
      },
      body: JSON.stringify({ scheduledOrderId }),
    });
    if (!res.ok) {
      return {
        queued: false,
        backend: "on-read-poll",
        reason: `QStash publish returned HTTP ${res.status} — atomic on-read dispatcher remains active.`,
      };
    }
    const json = (await res.json()) as { messageId?: string };
    return { queued: true, backend: "upstash-qstash", messageId: json.messageId };
  } catch (err) {
    return {
      queued: false,
      backend: "on-read-poll",
      reason: `QStash unreachable (${err instanceof Error ? err.message : "network error"}) — atomic on-read fallback active.`,
    };
  }
}

function base64UrlToBuffer(input: string): Buffer {
  const pad = input.length % 4 === 0 ? "" : "=".repeat(4 - (input.length % 4));
  return Buffer.from(input.replace(/-/g, "+").replace(/_/g, "/") + pad, "base64");
}

function verifyJwtHs256(token: string, signingKey: string, rawBody: string): { ok: boolean; error?: string } {
  const parts = token.split(".");
  if (parts.length !== 3) return { ok: false, error: "Malformed JWT signature." };
  const [headerB64, payloadB64, sigB64] = parts;

  let header: { alg?: string };
  let payload: { iss?: string; exp?: number; nbf?: number; body?: string };
  try {
    header = JSON.parse(base64UrlToBuffer(headerB64).toString("utf8"));
    payload = JSON.parse(base64UrlToBuffer(payloadB64).toString("utf8"));
  } catch {
    return { ok: false, error: "Invalid JWT JSON." };
  }
  if (header.alg !== "HS256") return { ok: false, error: "Unsupported signature algorithm." };

  const expected = crypto
    .createHmac("sha256", signingKey)
    .update(`${headerB64}.${payloadB64}`)
    .digest();
  const actual = base64UrlToBuffer(sigB64);
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    return { ok: false, error: "Signature mismatch." };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp === "number" && payload.exp < nowSec) {
    return { ok: false, error: "Signature expired." };
  }
  if (typeof payload.nbf === "number" && payload.nbf > nowSec + 5) {
    return { ok: false, error: "Signature not yet valid." };
  }
  if (payload.iss && payload.iss !== "Upstash") {
    return { ok: false, error: "Invalid issuer." };
  }
  if (typeof payload.body === "string") {
    const bodyHash = crypto.createHash("sha256").update(rawBody).digest("base64url");
    const claimNorm = payload.body.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    if (bodyHash !== claimNorm) {
      return { ok: false, error: "Body hash mismatch." };
    }
  }
  return { ok: true };
}

/**
 * Verifies Upstash QStash webhook signature (supports current + rotated next key).
 * Fails closed whenever signing keys are configured and signature is missing/invalid.
 */
export function verifyQStashSignature(
  signatureHeader: string | undefined,
  rawBody: string,
  keys?: { current?: string; next?: string }
): { ok: boolean; error?: string } {
  const current = keys?.current ?? process.env.QSTASH_CURRENT_SIGNING_KEY?.trim();
  const next = keys?.next ?? process.env.QSTASH_NEXT_SIGNING_KEY?.trim();
  const candidates = [current, next].filter((k): k is string => Boolean(k && k.length > 0));
  if (candidates.length === 0) {
    return { ok: false, error: "QStash signing keys not configured." };
  }
  if (!signatureHeader?.trim()) {
    return { ok: false, error: "Missing Upstash-Signature header." };
  }
  for (const key of candidates) {
    const check = verifyJwtHs256(signatureHeader.trim(), key, rawBody);
    if (check.ok) return { ok: true };
  }
  return { ok: false, error: "Invalid Upstash-Signature." };
}
