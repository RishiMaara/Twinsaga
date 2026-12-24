import { z } from "zod";

export const DIETS = ["jain", "veg", "eggetarian", "nonveg"] as const;
export type Diet = (typeof DIETS)[number];

export const DISH_DIETS = ["veg", "eggetarian", "nonveg"] as const;
export type DishDiet = (typeof DISH_DIETS)[number];

export const ORDER_STATUSES = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_PROGRESSION: OrderStatus[] = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
];

export const CANCELLABLE_STATUSES: ReadonlySet<OrderStatus> = new Set([
  "PLACED",
  "ACCEPTED",
]);

export const HIGH_VALUE_THRESHOLD_INR = 2000;
export const DEFAULT_CONFIRMATION_TTL_MINUTES = 10;

export interface CityConfig {
  name: string;
  aliases: string[];
  lat: number;
  lng: number;
  minPerKm: number;
  pickupBufferMin: number;
  defaultAddress: string;
}

export const CITIES: Record<string, CityConfig> = {
  bengaluru: {
    name: "Bengaluru",
    aliases: ["bangalore", "blr", "bengaluru"],
    lat: 12.9716,
    lng: 77.5946,
    minPerKm: 4.5,
    pickupBufferMin: 6,
    defaultAddress: "100 Feet Road, Indiranagar, Bengaluru 560038",
  },
  mumbai: {
    name: "Mumbai",
    aliases: ["bombay", "bom", "mumbai"],
    lat: 19.076,
    lng: 72.8777,
    minPerKm: 4.8,
    pickupBufferMin: 6,
    defaultAddress: "Linking Road, Bandra West, Mumbai 400050",
  },
  delhi: {
    name: "Delhi",
    aliases: ["new delhi", "del", "ncr", "delhi"],
    lat: 28.6139,
    lng: 77.209,
    minPerKm: 4.0,
    pickupBufferMin: 5,
    defaultAddress: "Hauz Khas Village, New Delhi 110016",
  },
  hyderabad: {
    name: "Hyderabad",
    aliases: ["hyd", "secunderabad", "hyderabad"],
    lat: 17.385,
    lng: 78.4867,
    minPerKm: 3.8,
    pickupBufferMin: 5,
    defaultAddress: "Road No. 36, Jubilee Hills, Hyderabad 500033",
  },
  chennai: {
    name: "Chennai",
    aliases: ["madras", "maa", "chennai"],
    lat: 13.0827,
    lng: 80.2707,
    minPerKm: 4.0,
    pickupBufferMin: 5,
    defaultAddress: "Khader Nawaz Khan Road, Nungambakkam, Chennai 600006",
  },
  pune: {
    name: "Pune",
    aliases: ["pnq", "pune"],
    lat: 18.5204,
    lng: 73.8567,
    minPerKm: 3.6,
    pickupBufferMin: 5,
    defaultAddress: "Lane 7, Koregaon Park, Pune 411001",
  },
};

export function resolveCity(input?: string | null): CityConfig {
  if (!input) return CITIES.bengaluru;
  const key = input.trim().toLowerCase();
  for (const cfg of Object.values(CITIES)) {
    if (cfg.name.toLowerCase() === key || cfg.aliases.includes(key)) {
      return cfg;
    }
  }
  for (const cfg of Object.values(CITIES)) {
    if (key.includes(cfg.name.toLowerCase()) || cfg.aliases.some((a) => key.includes(a))) {
      return cfg;
    }
  }
  return CITIES.bengaluru;
}

export const ErrorCodes = {
  UNAUTHORIZED: "UNAUTHORIZED",
  FORBIDDEN: "FORBIDDEN",
  NOT_FOUND: "NOT_FOUND",
  VALIDATION_ERROR: "VALIDATION_ERROR",
  DIET_VIOLATION: "DIET_VIOLATION",
  ALLERGEN_VIOLATION: "ALLERGEN_VIOLATION",
  RESTAURANT_CLOSED: "RESTAURANT_CLOSED",
  DISH_UNAVAILABLE: "DISH_UNAVAILABLE",
  CART_EMPTY: "CART_EMPTY",
  CART_RESTAURANT_CONFLICT: "CART_RESTAURANT_CONFLICT",
  INVALID_CONFIRMATION_ID: "INVALID_CONFIRMATION_ID",
  CONFIRMATION_EXPIRED: "CONFIRMATION_EXPIRED",
  CONFIRMATION_ALREADY_USED: "CONFIRMATION_ALREADY_USED",
  CART_CHANGED_SINCE_PREVIEW: "CART_CHANGED_SINCE_PREVIEW",
  HIGH_VALUE_CONFIRMATION_REQUIRED: "HIGH_VALUE_CONFIRMATION_REQUIRED",
  ORDER_NOT_CANCELLABLE: "ORDER_NOT_CANCELLABLE",
  PROMPT_INJECTION_BLOCKED: "PROMPT_INJECTION_BLOCKED",
  CONFIRMATION_GATE_BLOCKED: "CONFIRMATION_GATE_BLOCKED",
  MIN_ORDER_NOT_MET: "MIN_ORDER_NOT_MET",
} as const;
export type ErrorCode = (typeof ErrorCodes)[keyof typeof ErrorCodes];

export class TwiggyError extends Error {
  public readonly code: ErrorCode;
  public readonly statusCode: number;
  public readonly details?: Record<string, unknown>;

  constructor(
    code: ErrorCode,
    message: string,
    statusCode = 400,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "TwiggyError";
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

export const EvalTokenRequestSchema = z.object({
  diet: z.string().default("veg"),
  allergens: z.array(z.string()).default([]),
  city: z.string().default("Bengaluru"),
  budget: z.coerce.number().positive().max(100000).default(500),
  name: z.string().optional(),
  address: z.string().optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
});
export type EvalTokenRequest = z.infer<typeof EvalTokenRequestSchema>;

export const SignupRequestSchema = z.object({
  name: z.string().min(1).max(100),
  email: z.string().email(),
  password: z.string().min(6).max(128),
  diet: z.string().default("veg"),
  allergens: z.array(z.string()).default([]),
  defaultBudgetInr: z.coerce.number().positive().max(100000).default(500),
  city: z.string().default("Bengaluru"),
  addressText: z.string().optional(),
});

export const LoginRequestSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export const UpdateProfileSchema = z.object({
  name: z.string().trim().min(1, "Name cannot be empty").max(100).optional(),
  diet: z.string().optional(),
  allergens: z.array(z.string()).optional(),
  defaultBudgetInr: z.coerce.number().positive().max(100000).optional(),
  city: z.string().optional(),
  addressText: z.string().trim().min(1, "Address cannot be empty").max(300).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
});

export interface UserProfile {
  id: string;
  name: string;
  email: string | null;
  diet: Diet;
  allergens: string[];
  defaultBudgetInr: number;
  city: string;
  addressText: string;
  lat: number;
  lng: number;
  isEvalUser: boolean;
}

export interface EtaBreakdown {
  distanceKm: number;
  travelTimeMin: number;
  prepTimeMin: number;
  etaMin: number;
}

export interface GuardrailEvaluation {
  safe: boolean;
  reasons: Array<{
    code: ErrorCode;
    message: string;
    detail?: string;
  }>;
  detectedAllergens: string[];
  matchedUserAllergens: string[];
  dietCompatible: boolean;
  jainCompatible: boolean;
}

export interface ToolTraceEntry {
  id: string;
  tool: string;
  args: Record<string, unknown>;
  status: "ok" | "blocked" | "error";
  latencyMs: number;
  summary: string;
  guardrailBadges: string[];
  resultPreview?: unknown;
  errorCode?: string;
}
