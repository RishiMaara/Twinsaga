import type { CartState, ContextSuggestion, OrderSummary, PreferenceMemory, UserProfile } from "./types";

const TOKEN_KEY = "twiggy_genie_token";

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...((init.headers as Record<string, string>) ?? {}),
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(path, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.message ?? data.error ?? `Request failed (${res.status})`) as Error & {
      code?: string;
      status?: number;
      details?: Record<string, unknown> | null;
    };
    err.code = data.code ?? data.error;
    err.status = res.status;
    err.details = data.details ?? null;
    throw err;
  }
  return data as T;
}

export const api = {
  login: (email: string, password: string) =>
    apiFetch<{ token: string; user: UserProfile }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  signup: (payload: {
    name: string;
    email: string;
    password: string;
    diet: string;
    allergens: string[];
    defaultBudgetInr: number;
    city: string;
    addressText?: string;
  }) =>
    apiFetch<{ token: string; user: UserProfile }>("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  me: () => apiFetch<{ user: UserProfile; memory: PreferenceMemory }>("/api/auth/me"),
  logout: () => apiFetch<{ ok: boolean; revoked: boolean }>("/api/auth/logout", { method: "POST" }),
  updateProfile: (payload: Partial<UserProfile>) =>
    apiFetch<{ user: UserProfile }>("/api/auth/profile", {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  getSuggestions: (city: string) =>
    apiFetch<ContextSuggestion>(`/api/suggestions/context?city=${encodeURIComponent(city)}`),
  getCart: () => apiFetch<CartState>("/api/cart"),
  addToCart: (dishId: string, quantity = 1, replaceCart = false) =>
    apiFetch<CartState>("/api/cart/items", {
      method: "POST",
      body: JSON.stringify({ dishId, quantity, replaceCart }),
    }),
  updateCartItem: (dishId: string, quantity: number) =>
    apiFetch<CartState>(`/api/cart/items/${encodeURIComponent(dishId)}`, {
      method: "PATCH",
      body: JSON.stringify({ quantity }),
    }),
  clearCart: () => apiFetch<CartState>("/api/cart", { method: "DELETE" }),
  previewOrderDirect: () => apiFetch<Record<string, unknown>>("/api/orders/preview", { method: "POST" }),
  reorder: (orderId: string) =>
    apiFetch<{ added: number; skipped: Array<{ name: string; reason: string }>; cart: CartState }>(
      `/api/orders/${encodeURIComponent(orderId)}/reorder`,
      { method: "POST" }
    ),
  getOrders: () => apiFetch<{ orders: OrderSummary[] }>("/api/orders"),
  getOrder: (id: string) => apiFetch<OrderSummary>(`/api/orders/${encodeURIComponent(id)}`),
  getWallet: () =>
    apiFetch<{
      balanceInr: number;
      transactions: Array<{
        id: string;
        orderId: string | null;
        kind: string;
        amountInr: number;
        reason: string;
        createdAt: string;
      }>;
    }>("/api/wallet"),
  getSupportTickets: () =>
    apiFetch<{
      tickets: Array<{
        id: string;
        orderId: string;
        restaurantName: string;
        orderTotalInr: number;
        alreadyRefundedInr: number;
        remainingRefundableInr: number;
        issueType: string;
        severity: string;
        description: string;
        evidencePhotos: Array<{ name: string; dataUrl: string }>;
        requestedRefundInr: number;
        reviewNote: string | null;
        status: string;
        resolution: string;
        refundInr: number;
        createdAt: string;
        messages: Array<{
          id: string;
          senderRole: string;
          senderName: string;
          body: string;
          photos: Array<{ name: string; dataUrl: string }>;
          createdAt: string;
        }>;
      }>;
    }>("/api/support/tickets"),
  reportOrderIssue: (payload: {
    orderId: string;
    issueType: string;
    description?: string;
    affectedDishIds?: string[];
    evidencePhotos?: Array<{ name: string; dataUrl: string }>;
  }) =>
    apiFetch<{
      duplicate: boolean;
      ticket: {
        id: string;
        orderId: string;
        issueType: string;
        severity: string;
        status: string;
        resolution: string;
        refundInr: number;
        requestedRefundInr: number;
      };
      wallet: { balanceInr: number };
    }>("/api/support/tickets", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  addTicketMessage: (
    ticketId: string,
    payload: { body: string; photos?: Array<{ name: string; dataUrl: string }> }
  ) =>
    apiFetch<{ ticket: Record<string, unknown> }>(
      `/api/support/tickets/${encodeURIComponent(ticketId)}/messages`,
      { method: "POST", body: JSON.stringify(payload) }
    ),
  reviewTicket: (
    ticketId: string,
    payload: {
      decision: "APPROVE_FULL" | "APPROVE_PARTIAL" | "REQUEST_INFO" | "REJECT";
      partialAmountInr?: number;
      note: string;
    }
  ) =>
    apiFetch<{ ticket: Record<string, unknown>; wallet: { balanceInr: number } }>(
      `/api/support/tickets/${encodeURIComponent(ticketId)}/review`,
      { method: "POST", body: JSON.stringify(payload) }
    ),
  cancelOrder: (id: string, reason?: string) =>
    apiFetch<OrderSummary>(`/api/orders/${encodeURIComponent(id)}/cancel`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  getScheduledOrders: () =>
    apiFetch<{
      scheduled: Array<{
        id: string;
        restaurantId: string;
        restaurantName: string;
        items: Array<{ dishId: string; name: string; quantity: number; unitPriceInr: number; lineTotalInr: number }>;
        totalInr: number;
        addressText: string;
        scheduledFor: string;
        note: string | null;
        status: string;
        createdAt: string;
      }>;
    }>("/api/orders/scheduled"),
  scheduleOrder: (payload: { scheduledFor: string; note?: string; clearCart?: boolean }) =>
    apiFetch<{
      scheduled: {
        id: string;
        restaurantId: string;
        restaurantName: string;
        items: Array<{ dishId: string; name: string; quantity: number; unitPriceInr: number; lineTotalInr: number }>;
        totalInr: number;
        addressText: string;
        scheduledFor: string;
        note: string | null;
        status: string;
        createdAt: string;
      };
    }>("/api/orders/schedule", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  cancelScheduledOrder: (id: string) =>
    apiFetch<{ cancelled: boolean; id: string }>(`/api/orders/scheduled/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),
  advanceOrder: (id: string) =>
    apiFetch<{ advanced: boolean; order: OrderSummary }>(`/api/orders/${encodeURIComponent(id)}/advance`, {
      method: "POST",
    }),
  getSafetyStats: (city: string, diet: string, allergens: string[]) => {
    const qs = new URLSearchParams({ city, diet, allergens: allergens.join(",") });
    return apiFetch<{
      city: string;
      diet: string;
      allergens: string[];
      openRestaurants: number;
      totalDishes: number;
      safeDishes: number;
      blockedDishes: number;
      blockedByDiet: number;
      blockedByAllergen: number;
    }>(`/api/profile/safety-stats?${qs.toString()}`);
  },
  getArchitecture: () =>
    apiFetch<{
      runtime: {
        dbMode: string;
        nodeVersion: string;
        uptimeSec: number;
        llmActive: boolean;
        activeModel: string;
        geminiKeyCount?: number;
        geminiKeyPool?: Array<{
          id: string;
          masked: string;
          status: "healthy" | "cooldown";
          cooldownRemainingSec: number;
          totalSuccesses: number;
          totalFailures: number;
        }>;
        fallbackChain: string[];
        highValueThresholdInr: number;
        confirmationTtlMinutes: number;
        orderSimIntervalMs: number;
      };
      catalog: {
        restaurants: number;
        openRestaurants: number;
        closedRestaurants: number;
        dishes: number;
        cities: number;
        flaggedInjectionsInCatalog: number;
        flaggedRestaurants: number;
        flaggedDishes: number;
      };
      telemetry: {
        counters: {
          httpRequests: number;
          mcpCalls: number;
          mcpErrors: number;
          guardrailBlocks: number;
          allergenBlocks: number;
          dietBlocks: number;
          highValueGates: number;
          closedRestaurantBlocks: number;
          injectionsStripped: number;
          confirmationsMinted: number;
          confirmationsConsumed: number;
          confirmationsRejected: number;
          ordersPlaced: number;
          rateLimited: number;
          avgMcpLatencyMs: number;
        };
        recentEvents: Array<{
          id: string;
          ts: string;
          kind: string;
          severity: "info" | "warn" | "blocked";
          title: string;
          detail: string;
          latencyMs?: number;
        }>;
      };
      mcpTools: Array<{
        name: string;
        category: string;
        mandatory: boolean;
        guards: string[];
      }>;
    }>("/api/system/architecture"),
  listRestaurants: (
    city: string,
    opts?: { query?: string; cuisine?: string; maxPrice?: number; minSpice?: number; sortBy?: string; limit?: number; openOnly?: boolean }
  ) => {
    const qs = new URLSearchParams({ city, limit: String(opts?.limit ?? 20) });
    if (opts?.query) qs.set("query", opts.query);
    if (opts?.cuisine) qs.set("cuisine", opts.cuisine);
    if (opts?.maxPrice) qs.set("maxPrice", String(opts.maxPrice));
    if (opts?.minSpice !== undefined) qs.set("minSpice", String(opts.minSpice));
    if (opts?.sortBy) qs.set("sortBy", opts.sortBy);
    if (opts?.openOnly === false) qs.set("openOnly", "false");
    return apiFetch<{
      totalMatches: number;
      restaurants: Array<{
        id: string;
        name: string;
        area: string;
        city: string;
        cuisineTags: string[];
        description: string;
        isOpen: boolean;
        pureVeg: boolean;
        rating: number;
        etaMin: number;
        prepTimeMin: number;
        travelTimeMin: number;
        distanceKm: number;
        minPriceInr: number;
        deliveryFeeInr: number;
        safeMatchingDishCount: number;
        securityFlags: string[];
      }>;
    }>(`/api/restaurants?${qs.toString()}`);
  },
  getMenu: (restaurantId: string, opts?: { safeOnly?: boolean; query?: string }) => {
    const qs = new URLSearchParams();
    if (opts?.safeOnly) qs.set("safeOnly", "true");
    if (opts?.query) qs.set("query", opts.query);
    const s = qs.toString() ? `?${qs.toString()}` : "";
    return apiFetch<{
      restaurant: {
        id: string;
        name: string;
        city: string;
        area: string;
        cuisineTags: string[];
        description: string;
        rating: number;
        isOpen: boolean;
        openHours: string;
        deliveryFeeInr: number;
        pureVeg: boolean;
      };
      securityFlags: string[];
      dishes: Array<{
        id: string;
        name: string;
        description: string;
        category: string;
        priceInr: number;
        diet: string;
        spiceLevel: number;
        allergens: string[];
        jainFriendly: boolean;
        isAvailable: boolean;
        safeForUser: boolean;
        etaMin: number;
        prepTimeMin: number;
        travelTimeMin: number;
        distanceKm: number;
        blockedReasons: Array<{ code: string; message: string }>;
        securityFlags: string[];
      }>;
    }>(`/api/restaurants/${encodeURIComponent(restaurantId)}/menu${s}`);
  },
  listConversations: () =>
    apiFetch<{
      conversations: Array<{
        id: string;
        title: string;
        updatedAt: string;
      }>;
    }>("/api/conversations"),
  createConversation: (title?: string) =>
    apiFetch<{ id: string; title: string }>("/api/conversations", {
      method: "POST",
      body: JSON.stringify({ title: title?.trim() || "New Order Chat" }),
    }),
  getConversation: (id: string) =>
    apiFetch<{
      conversation: {
        id: string;
        title: string;
        pendingConfirmationId: string | null;
        pendingRequiresHighValue: boolean;
        pendingTotalInr: number | null;
      };
      messages: Array<{
        id: string;
        role: "user" | "assistant";
        content: string;
        toolTraces: unknown[];
        cards: unknown[];
        createdAt: string;
      }>;
    }>(`/api/conversations/${encodeURIComponent(id)}`),
  deleteConversation: (id: string) =>
    apiFetch<{ deleted: boolean; id: string }>(`/api/conversations/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),
  clearConversations: () =>
    apiFetch<{ deleted: boolean; count: number }>("/api/conversations", {
      method: "DELETE",
    }),
  createGroupOrder: (restaurantId: string, title: string) =>
    apiFetch<{ code: string; title: string }>("/api/group-orders", {
      method: "POST",
      body: JSON.stringify({ restaurantId, title }),
    }),
  getGroupOrder: (code: string) =>
    apiFetch<Record<string, unknown>>(`/api/group-orders/${encodeURIComponent(code)}`),
  getGroupOrderMenu: (code: string, diet?: string, allergens?: string) => {
    const qs = new URLSearchParams();
    if (diet) qs.set("diet", diet);
    if (allergens) qs.set("allergens", allergens);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return apiFetch<{
      restaurant: Record<string, unknown>;
      dishes: Array<{
        id: string;
        name: string;
        description: string;
        priceInr: number;
        diet: string;
        spiceLevel: number;
        allergens: string[];
        jainFriendly: boolean;
        isAvailable: boolean;
        safeForParticipant: boolean;
        blockedReason: string | null;
      }>;
    }>(`/api/group-orders/${encodeURIComponent(code)}/menu${suffix}`);
  },
  addGroupItem: (
    code: string,
    payload: {
      participantName: string;
      participantDiet: string;
      participantAllergens: string[];
      avatarId?: string;
      dishId: string;
      quantity: number;
    }
  ) =>
    apiFetch<Record<string, unknown>>(`/api/group-orders/${encodeURIComponent(code)}/items`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateGroupParticipant: (
    code: string,
    payload: {
      participantName: string;
      avatarId?: string;
      participantDiet?: string;
      participantAllergens?: string[];
    }
  ) =>
    apiFetch<Record<string, unknown>>(`/api/group-orders/${encodeURIComponent(code)}/participant`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  updateGroupItem: (code: string, itemId: string, quantity: number) =>
    apiFetch<Record<string, unknown>>(
      `/api/group-orders/${encodeURIComponent(code)}/items/${encodeURIComponent(itemId)}`,
      {
        method: "PATCH",
        body: JSON.stringify({ quantity }),
      }
    ),
  removeGroupItem: (code: string, itemId: string) =>
    apiFetch<Record<string, unknown>>(
      `/api/group-orders/${encodeURIComponent(code)}/items/${encodeURIComponent(itemId)}`,
      { method: "DELETE" }
    ),
  getGroupChat: (code: string) =>
    apiFetch<{
      messages: Array<{
        id: string;
        senderRole: "USER" | "GENIE" | "GENIE_AVATAR";
        senderName: string;
        avatarId?: string | null;
        mood?: string | null;
        body: string;
        createdAt: string;
      }>;
    }>(`/api/group-orders/${encodeURIComponent(code)}/chat`),
  sendGroupChat: (
    code: string,
    payload: { senderName: string; avatarId?: string; message: string; askGenie?: boolean }
  ) =>
    apiFetch<{
      message: {
        id: string;
        senderRole: "USER" | "GENIE";
        senderName: string;
        avatarId?: string | null;
        mood?: string | null;
        body: string;
        createdAt: string;
      };
      genieReply: {
        id: string;
        senderRole: "USER" | "GENIE";
        senderName: string;
        avatarId?: string | null;
        mood?: string | null;
        body: string;
        createdAt: string;
      } | null;
    }>(`/api/group-orders/${encodeURIComponent(code)}/chat`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  postGroupItemSummary: (
    code: string,
    payload: {
      participantName: string;
      avatarId?: string;
      items: Array<{ dishName: string; quantity: number }>;
    }
  ) =>
    apiFetch<{
      message: {
        id: string;
        senderRole: "GENIE";
        senderName: string;
        avatarId?: string | null;
        mood?: string | null;
        body: string;
        createdAt: string;
      };
    }>(`/api/group-orders/${encodeURIComponent(code)}/item-summary`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  announceGroupAvatar: (
    code: string,
    payload: { participantName: string; avatarId: string; avatarLabel?: string }
  ) =>
    apiFetch<{
      event: {
        id: string;
        senderRole: "GENIE_AVATAR";
        senderName: string;
        avatarId?: string | null;
        mood?: string | null;
        body: string;
        createdAt: string;
      };
    }>(`/api/group-orders/${encodeURIComponent(code)}/avatar-event`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  previewGroupOrder: (code: string, opts?: { clearExisting?: boolean }) =>
    apiFetch<{
      groupCode: string;
      conversationId?: string;
      hostSafetyWarnings?: Array<{ participantName: string; dishName: string; reason: string }>;
      preview: Record<string, unknown>;
    }>(`/api/group-orders/${encodeURIComponent(code)}/preview`, {
      method: "POST",
      body: JSON.stringify({ clearExisting: Boolean(opts?.clearExisting) }),
    }),
  getDineoutBookings: () =>
    apiFetch<{
      bookings: Array<{
        id: string;
        bookingCode: string;
        restaurantId: string;
        restaurantName: string;
        city: string;
        partySize: number;
        bookingDate: string;
        timeSlot: string;
        discountLabel: string;
        status: string;
        specialNote: string | null;
        createdAt: string;
      }>;
    }>("/api/dineout/bookings"),
  bookTable: (payload: {
    restaurantIdOrName: string;
    partySize: number;
    bookingDate?: string;
    timeSlot: string;
    specialNote?: string;
  }) =>
    apiFetch<{
      booking: {
        id: string;
        bookingCode: string;
        restaurantId: string;
        restaurantName: string;
        city: string;
        partySize: number;
        bookingDate: string;
        timeSlot: string;
        discountLabel: string;
        status: string;
        specialNote: string | null;
        createdAt: string;
      };
    }>("/api/dineout/bookings", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  cancelDineoutBooking: (id: string) =>
    apiFetch<{ booking: { id: string; status: string } }>(
      `/api/dineout/bookings/${encodeURIComponent(id)}`,
      { method: "DELETE" }
    ),
};

export async function streamGenieMessage(
  conversationId: string,
  payload: { message: string; uiAction?: "confirm_order" | "confirm_high_value" | null; incognito?: boolean },
  onEvent: (type: string, data: unknown) => void
) {
  const token = getStoredToken();
  const res = await fetch(`/api/conversations/${encodeURIComponent(conversationId)}/messages?stream=true`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "text/event-stream",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok || !res.body) {
    const err = await res.json().catch(() => ({ message: `HTTP ${res.status}` }));
    throw new Error(err.message ?? "Streaming request failed");
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const parts = buffer.split("\n\n");
    buffer = parts.pop() ?? "";

    for (const part of parts) {
      const lines = part.split("\n");
      let evType = "message";
      let dataStr = "";
      for (const line of lines) {
        if (line.startsWith("event:")) evType = line.slice(6).trim();
        else if (line.startsWith("data:")) dataStr += line.slice(5).trim();
      }
      if (!dataStr) continue;
      try {
        onEvent(evType, JSON.parse(dataStr));
      } catch {
        // ignore malformed chunk
      }
    }
  }
}
