import crypto from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import type { Request, Response, NextFunction } from "express";
import {
  ErrorCodes,
  normalizeAllergens,
  normalizeDiet,
  resolveCity,
  TwiggyError,
  type EvalTokenRequest,
  type UserProfile,
} from "@twiggy/shared";
import { getDb, schema } from "../db/index.js";

const PEPPER = process.env.TOKEN_PEPPER ?? "twiggy-dev-pepper-change-in-production";
if (process.env.NODE_ENV === "production" && !process.env.TOKEN_PEPPER) {
  console.warn("[auth] WARNING: TOKEN_PEPPER is unset in production; using dev fallback pepper.");
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null): boolean {
  if (!storedHash || !storedHash.includes(":")) return false;
  const [salt, keyHex] = storedHash.split(":");
  const keyBuf = Buffer.from(keyHex, "hex");
  const derived = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derived.length) return false;
  return crypto.timingSafeEqual(keyBuf, derived);
}

export function hashToken(rawToken: string): string {
  return crypto.createHmac("sha256", PEPPER).update(rawToken).digest("hex");
}

export function generateOpaqueToken(prefix = "twg"): string {
  return `${prefix}_${crypto.randomBytes(24).toString("base64url")}`;
}

export function toPublicProfile(user: typeof schema.users.$inferSelect): UserProfile {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    diet: normalizeDiet(user.diet),
    allergens: normalizeAllergens(user.allergens ?? []),
    defaultBudgetInr: user.defaultBudgetInr,
    city: user.city,
    addressText: user.addressText,
    lat: user.lat,
    lng: user.lng,
    isEvalUser: user.isEvalUser,
  };
}

export async function issueAuthToken(
  userId: string,
  label = "session",
  ttlDays = 7
): Promise<{ token: string; expiresAt: Date }> {
  const db = getDb();
  const rawToken = generateOpaqueToken("twg");
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000);
  await db.insert(schema.authTokens).values({
    id: `tok_${crypto.randomBytes(10).toString("hex")}`,
    userId,
    tokenHash,
    label,
    expiresAt,
  });
  return { token: rawToken, expiresAt };
}

export async function createEvalUserWithToken(
  input: EvalTokenRequest
): Promise<{ token: string; userId: string; profile: UserProfile }> {
  const db = getDb();
  const cityCfg = resolveCity(input.city);
  const userId = `usr_eval_${crypto.randomBytes(8).toString("hex")}`;
  const diet = normalizeDiet(input.diet);
  const allergens = normalizeAllergens(input.allergens);
  const budget = Math.max(50, Math.round(input.budget));

  const [created] = await db
    .insert(schema.users)
    .values({
      id: userId,
      email: null,
      passwordHash: null,
      name: input.name?.trim() || `Eval User (${diet})`,
      diet,
      allergens,
      defaultBudgetInr: budget,
      city: cityCfg.name,
      addressText: input.address?.trim() || cityCfg.defaultAddress,
      lat: input.lat ?? cityCfg.lat,
      lng: input.lng ?? cityCfg.lng,
      isEvalUser: true,
    })
    .returning();

  const { token } = await issueAuthToken(userId, "eval", 2);
  return {
    token,
    userId,
    profile: toPublicProfile(created),
  };
}

export async function authenticateBearerToken(
  rawToken: string | undefined | null
): Promise<UserProfile | null> {
  if (!rawToken || typeof rawToken !== "string") return null;
  const cleaned = rawToken.trim();
  if (cleaned.length < 10) return null;

  const db = getDb();
  const tokenHash = hashToken(cleaned);
  const now = new Date();

  const rows = await db
    .select({ user: schema.users, token: schema.authTokens })
    .from(schema.authTokens)
    .innerJoin(schema.users, eq(schema.authTokens.userId, schema.users.id))
    .where(
      and(
        eq(schema.authTokens.tokenHash, tokenHash),
        isNull(schema.authTokens.revokedAt),
        gt(schema.authTokens.expiresAt, now)
      )
    )
    .limit(1);

  if (rows.length === 0) return null;
  return toPublicProfile(rows[0].user);
}

export async function revokeBearerToken(rawToken: string | undefined | null): Promise<boolean> {
  if (!rawToken || typeof rawToken !== "string") return false;
  const cleaned = rawToken.trim();
  if (cleaned.length < 10) return false;
  const db = getDb();
  const tokenHash = hashToken(cleaned);
  const updated = await db
    .update(schema.authTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(schema.authTokens.tokenHash, tokenHash), isNull(schema.authTokens.revokedAt)))
    .returning();
  return updated.length > 0;
}

export function extractBearerFromReq(req: Request): string | null {
  const header = req.headers.authorization;
  if (header && /^Bearer\s+/i.test(header)) {
    return header.replace(/^Bearer\s+/i, "").trim();
  }
  // Allow query token ONLY for EventSource SSE streams (browser EventSource cannot set headers)
  if (typeof req.query.token === "string" && req.path.includes("/stream")) {
    return req.query.token.trim();
  }
  return null;
}

export interface AuthedRequest extends Request {
  user?: UserProfile;
  bearerToken?: string;
}

export async function requireAuth(req: AuthedRequest, _res: Response, next: NextFunction) {
  try {
    const token = extractBearerFromReq(req);
    const user = await authenticateBearerToken(token);
    if (!user || !token) {
      return next(
        new TwiggyError(
          ErrorCodes.UNAUTHORIZED,
          "Missing or invalid Bearer token. Obtain one via /api/auth/login or POST /api/eval/token.",
          401
        )
      );
    }
    req.user = user;
    req.bearerToken = token;
    next();
  } catch (err) {
    next(err);
  }
}
