import crypto from "node:crypto";

export interface TelemetryEvent {
  id: string;
  ts: string;
  kind: "mcp_call" | "guardrail_block" | "injection_stripped" | "confirmation" | "order_lifecycle" | "auth" | "rate_limit";
  severity: "info" | "warn" | "blocked";
  title: string;
  detail: string;
  latencyMs?: number;
  meta?: Record<string, unknown>;
}

const MAX_EVENTS = 120;
const events: TelemetryEvent[] = [];

const counters = {
  httpRequests: 0,
  mcpCalls: 0,
  mcpErrors: 0,
  guardrailBlocks: 0,
  allergenBlocks: 0,
  dietBlocks: 0,
  highValueGates: 0,
  closedRestaurantBlocks: 0,
  injectionsStripped: 0,
  confirmationsMinted: 0,
  confirmationsConsumed: 0,
  confirmationsRejected: 0,
  ordersPlaced: 0,
  rateLimited: 0,
  totalMcpLatencyMs: 0,
};

export function recordEvent(input: Omit<TelemetryEvent, "id" | "ts">) {
  const ev: TelemetryEvent = {
    id: `ev_${crypto.randomBytes(4).toString("hex")}`,
    ts: new Date().toISOString(),
    ...input,
  };
  events.unshift(ev);
  if (events.length > MAX_EVENTS) {
    events.length = MAX_EVENTS;
  }
}

export function trackHttpRequest() {
  counters.httpRequests++;
}

export function trackMcpCall(tool: string, latencyMs: number, errorCode?: string) {
  counters.mcpCalls++;
  counters.totalMcpLatencyMs += latencyMs;
  if (errorCode) {
    counters.mcpErrors++;
    if (errorCode === "ALLERGEN_VIOLATION") {
      counters.guardrailBlocks++;
      counters.allergenBlocks++;
    } else if (errorCode === "DIET_VIOLATION") {
      counters.guardrailBlocks++;
      counters.dietBlocks++;
    } else if (errorCode === "HIGH_VALUE_CONFIRMATION_REQUIRED") {
      counters.guardrailBlocks++;
      counters.highValueGates++;
    } else if (errorCode === "RESTAURANT_CLOSED") {
      counters.guardrailBlocks++;
      counters.closedRestaurantBlocks++;
    } else if (
      errorCode === "INVALID_CONFIRMATION_ID" ||
      errorCode === "CONFIRMATION_ALREADY_USED" ||
      errorCode === "CONFIRMATION_EXPIRED" ||
      errorCode === "CART_CHANGED_SINCE_PREVIEW"
    ) {
      counters.confirmationsRejected++;
    }
    recordEvent({
      kind: "guardrail_block",
      severity: "blocked",
      title: `${tool} blocked (${errorCode})`,
      detail: `Deterministic server-side policy prevented unsafe mutation.`,
      latencyMs,
      meta: { tool, errorCode },
    });
  } else {
    if (tool === "preview_order") counters.confirmationsMinted++;
    if (tool === "place_order") {
      counters.confirmationsConsumed++;
      counters.ordersPlaced++;
    }
    recordEvent({
      kind: tool === "preview_order" || tool === "place_order" ? "confirmation" : "mcp_call",
      severity: "info",
      title: `MCP ${tool}()`,
      detail: `Completed over Streamable HTTP in ${latencyMs}ms`,
      latencyMs,
      meta: { tool },
    });
  }
}

export function trackInjectionStripped(source: string, count = 1) {
  counters.injectionsStripped += count;
  recordEvent({
    kind: "injection_stripped",
    severity: "warn",
    title: `Prompt injection neutralized (${count})`,
    detail: `Sanitizer stripped untrusted directive from ${source}`,
    meta: { source, count },
  });
}

export function trackRateLimit(key: string) {
  counters.rateLimited++;
  recordEvent({
    kind: "rate_limit",
    severity: "warn",
    title: "Rate limit triggered",
    detail: `Sliding-window limit enforced for ${key.slice(0, 18)}…`,
  });
}

export function trackAuthEvent(title: string, detail: string) {
  recordEvent({ kind: "auth", severity: "info", title, detail });
}

export function trackOrderLifecycleEvent(orderId: string, status: string, detail: string) {
  recordEvent({
    kind: "order_lifecycle",
    severity: "info",
    title: `Order ${orderId.slice(-6)} → ${status}`,
    detail,
    meta: { orderId, status },
  });
}

export function getTelemetrySnapshot() {
  return {
    counters: {
      ...counters,
      avgMcpLatencyMs:
        counters.mcpCalls > 0
          ? Math.round((counters.totalMcpLatencyMs / counters.mcpCalls) * 10) / 10
          : 0,
    },
    recentEvents: events.slice(0, 40),
  };
}
