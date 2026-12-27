export type Diet = "jain" | "veg" | "eggetarian" | "nonveg";

export interface UserProfile {
  id: string;
  name: string;
  email: string | null;
  diet: Diet;
  allergens: string[];
  defaultBudgetInr: number;
  city: string;
  addressText: string;
  isEvalUser: boolean;
}

export interface PreferenceMemory {
  orderCount: number;
  favoriteRestaurant: { id: string; name: string; count: number } | null;
  usualDish: { id: string; name: string; count: number; restaurantId: string; restaurantName: string } | null;
  avgSpendInr: number;
  preferredSpiceLevel: number;
  suggestionText: string | null;
}

export interface ContextSuggestion {
  city: string;
  temperatureC: number;
  condition: string;
  isRainy: boolean;
  timeOfDay: string;
  headline: string;
  suggestionPrompt: string;
  tags: string[];
  source: string;
}

export interface CartItem {
  dishId: string;
  name: string;
  quantity: number;
  unitPriceInr: number;
  lineTotalInr: number;
  diet: "veg" | "eggetarian" | "nonveg";
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  prepTimeMin: number;
  isAvailable: boolean;
  safeForUser: boolean;
}

export interface CartState {
  cartId: string;
  isEmpty: boolean;
  restaurant: {
    id: string;
    name: string;
    city: string;
    area: string;
    isOpen: boolean;
    rating: number;
    deliveryFeeInr: number;
    minOrderInr: number;
  } | null;
  items: CartItem[];
  subtotalInr: number;
  deliveryFeeInr: number;
  platformFeeInr: number;
  taxesInr: number;
  totalInr: number;
  etaMin: number;
  prepTimeMin?: number;
  travelTimeMin?: number;
  distanceKm: number;
  budgetInr: number;
  overBudget: boolean;
  overBudgetByInr: number;
  requiresHighValueConfirm: boolean;
  warnings: Array<{ code: string; message: string }>;
}

export interface ToolTrace {
  id: string;
  tool: string;
  args: Record<string, unknown>;
  status: "ok" | "blocked" | "error";
  latencyMs: number;
  summary: string;
  guardrailBadges: string[];
  errorCode?: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  toolTraces: ToolTrace[];
  cards: Array<Record<string, unknown>>;
  createdAt?: string;
  streaming?: boolean;
  activeTools?: string[];
}

export interface OrderSummary {
  orderId: string;
  restaurantId: string;
  restaurantName: string;
  status: string;
  totalInr: number;
  etaMin: number;
  etaMinRemaining?: number;
  isIncognito?: boolean;
  distanceKm?: number;
  cancellable?: boolean;
  isOverdue?: boolean;
  deliveryOtp?: string;
  riderName?: string;
  riderPhoneMasked?: string;
  kitchenDesk?: string;
  placedAt: string;
  items: Array<{
    dishId: string;
    name: string;
    quantity: number;
    unitPriceInr: number;
    lineTotalInr?: number;
  }>;
  timeline?: Array<{ status: string; message: string; timestamp: string }>;
}
