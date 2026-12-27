import crypto from "node:crypto";
import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import {
  calculateEta,
  calculateOrderTotals,
  CANCELLABLE_STATUSES,
  DEFAULT_CONFIRMATION_TTL_MINUTES,
  ErrorCodes,
  evaluateDishSafety,
  HIGH_VALUE_THRESHOLD_INR,
  normalizeAllergens,
  normalizeDiet,
  normalizeDishDiet,
  resolveCity,
  TwiggyError,
  type OrderStatus,
  type UserProfile,
} from "@twiggy/shared";
import { computeHybridRrfScores } from "./hybridSearch.js";
import { getDb, schema } from "../db/index.js";
import { computeExpectedOrderStage, orderEventBus, syncOrderLifecycle } from "./orderEvents.js";
import { creditWalletIdempotent, getOrderSupportContacts } from "./support.js";

function computeCartHash(
  userId: string,
  restaurantId: string,
  items: Array<{ dishId: string; quantity: number; priceInr: number }>,
  addressText: string
): string {
  const canonical = JSON.stringify({
    userId,
    restaurantId,
    addressText: addressText.trim(),
    items: [...items]
      .sort((a, b) => a.dishId.localeCompare(b.dishId))
      .map((i) => ({ d: i.dishId, q: i.quantity, p: i.priceInr })),
  });
  return crypto.createHash("sha256").update(canonical).digest("hex");
}

function getHighValueThreshold(): number {
  const envVal = Number(process.env.HIGH_VALUE_THRESHOLD_INR);
  return Number.isFinite(envVal) && envVal > 0 ? envVal : HIGH_VALUE_THRESHOLD_INR;
}

function getConfirmationTtlMs(): number {
  const mins = Number(process.env.CONFIRMATION_TTL_MINUTES);
  const validMins = Number.isFinite(mins) && mins > 0 ? mins : DEFAULT_CONFIRMATION_TTL_MINUTES;
  return validMins * 60 * 1000;
}

export interface SearchRestaurantsParams {
  city?: string;
  query?: string;
  cuisine?: string;
  diet?: string;
  maxPrice?: number;
  minRating?: number;
  maxSpice?: number;
  minSpice?: number;
  maxEtaMin?: number;
  openOnly?: boolean;
  excludeAllergens?: string[];
  sortBy?: "relevance" | "eta" | "rating" | "price";
  limit?: number;
}

// Short-TTL in-memory cache for static catalog rows (120 restaurants / 3,000 dishes).
// Safety checks (diet/allergens) STILL run fresh per user on every call, and addToCart
// / previewOrder / placeOrder always bypass this cache and read Postgres directly.
const CATALOG_CACHE_TTL_MS = 60_000;
const cityCatalogCache = new Map<
  string,
  {
    expiresAt: number;
    restRows: Array<typeof schema.restaurants.$inferSelect>;
    dishRows: Array<typeof schema.dishes.$inferSelect>;
  }
>();
const menuCatalogCache = new Map<
  string,
  {
    expiresAt: number;
    rest: typeof schema.restaurants.$inferSelect | null;
    dishes: Array<typeof schema.dishes.$inferSelect>;
  }
>();

async function loadCityCatalogCached(city: string) {
  const cached = cityCatalogCache.get(city);
  if (cached && cached.expiresAt > Date.now()) {
    return cached;
  }
  const db = getDb();
  const restRows = await db
    .select()
    .from(schema.restaurants)
    .where(eq(schema.restaurants.city, city));
  const restIds = restRows.map((r) => r.id);
  const dishRows =
    restIds.length > 0
      ? await db
          .select()
          .from(schema.dishes)
          .where(and(inArray(schema.dishes.restaurantId, restIds), eq(schema.dishes.isAvailable, true)))
      : [];
  const entry = { expiresAt: Date.now() + CATALOG_CACHE_TTL_MS, restRows, dishRows };
  cityCatalogCache.set(city, entry);
  return entry;
}

const OFFICIAL_CUISINES = [
  "Biryani",
  "Chinese",
  "Desserts",
  "Healthy",
  "North Indian",
  "Seafood",
  "South Indian",
  "Street Food",
];

function stripDishVariant(name: string): string {
  return name.replace(/\s*\((Regular|Large|Special|Combo|Coastal|Small|Medium)\)\s*$/i, "").trim();
}

export async function getCityCatalogSnapshot(user: UserProfile): Promise<{
  city: string;
  openRestaurantCount: number;
  availableCuisines: string[];
  unavailableCuisines: string[];
  safeBaseDishes: string[];
  blockedByProfileDishes: string[];
  safeJainDishCount: number;
  openJainRestaurantCount: number;
}> {
  const { restRows, dishRows } = await loadCityCatalogCached(user.city);
  const openRests = restRows.filter((r) => r.isOpen);
  const openRestIds = new Set(openRests.map((r) => r.id));
  const cuisineSet = new Set<string>();
  for (const r of openRests) {
    for (const c of r.cuisineTags ?? []) {
      if (c && c.trim()) cuisineSet.add(c.trim());
    }
  }
  const availableCuisines = [...cuisineSet].sort();
  const unavailableCuisines = OFFICIAL_CUISINES.filter((c) => !cuisineSet.has(c));

  const userDiet = normalizeDiet(user.diet);
  const excludedAllergens = normalizeAllergens(user.allergens);
  const baseDishSet = new Set<string>();
  const blockedDishSet = new Set<string>();
  let safeJainDishCount = 0;
  const openJainRestIds = new Set<string>();
  for (const d of dishRows) {
    if (!openRestIds.has(d.restaurantId) || !d.isAvailable) continue;
    const dishMeta = {
      id: d.id,
      name: d.name,
      description: d.descriptionSanitized,
      diet: d.diet,
      jainFriendly: d.jainFriendly,
      allergens: d.allergens,
    };
    const check = evaluateDishSafety({ diet: userDiet, allergens: excludedAllergens }, dishMeta);
    const baseName = stripDishVariant(d.name);
    if (!check.safe) {
      blockedDishSet.add(baseName);
      continue;
    }
    baseDishSet.add(baseName);
    if (d.jainFriendly) {
      const jainCheck = evaluateDishSafety({ diet: "jain", allergens: excludedAllergens }, dishMeta);
      if (jainCheck.safe) {
        safeJainDishCount++;
        openJainRestIds.add(d.restaurantId);
      }
    }
  }

  return {
    city: user.city,
    openRestaurantCount: openRests.length,
    availableCuisines,
    unavailableCuisines,
    safeBaseDishes: [...baseDishSet].sort(),
    blockedByProfileDishes: [...blockedDishSet].filter((b) => !baseDishSet.has(b)).sort(),
    safeJainDishCount,
    openJainRestaurantCount: openJainRestIds.size,
  };
}

function normalizeFoodQuery(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\bdesert(s)?\b/g, "dessert$1")
    .replace(/\bgulam\s+[gj]amun\b/g, "gulab jamun")
    .replace(/\bgulab\s+gamun\b/g, "gulab jamun")
    .replace(/\bbriy?a?ni\b|\bbiriyani\b/g, "biryani")
    .replace(/\brasa?mali\b/g, "rasmalai")
    .replace(/\bpanneer\b/g, "paneer")
    .replace(/\bidl(?:y|ies|ee)\b/g, "idli")
    .replace(/\bdhosa\b/g, "dosa")
    .replace(/\bwada\b/g, "vada");
}

export async function searchRestaurants(
  user: UserProfile,
  params: SearchRestaurantsParams = {}
) {
  const targetCity = params.city ? resolveCity(params.city).name : user.city;
  const profileDiet = normalizeDiet(user.diet);
  const requestedDiet = params.diet ? normalizeDiet(params.diet) : profileDiet;
  const DIET_STRICTNESS: Record<string, number> = { jain: 3, veg: 2, eggetarian: 1, nonveg: 0 };
  // Never loosen a stricter profile diet (e.g. jain user stays jain), while allowing
  // a looser profile (e.g. nonveg) to explicitly narrow down to jain/veg when asked!
  let userDiet =
    (DIET_STRICTNESS[requestedDiet] ?? 0) >= (DIET_STRICTNESS[profileDiet] ?? 0)
      ? requestedDiet
      : profileDiet;
  const excludedAllergens = normalizeAllergens([
    ...user.allergens,
    ...(params.excludeAllergens ?? []),
  ]);
  const queryLower = normalizeFoodQuery(params.query ?? "");
  let cuisineLower = normalizeFoodQuery(params.cuisine ?? "");
  const explicitNonVegOnly =
    ["nonveg", "non-veg", "non veg"].includes(cuisineLower) ||
    /\bnon[\s-]?veg\b/.test(queryLower);
  // Treat diet labels mistakenly passed as `cuisine` (e.g. cuisine: "Jain" or "Veg")
  // or inside `query` ("jain food") as strict diet filters instead of cuisine tags!
  if (cuisineLower === "jain" || /\bjain\b/.test(queryLower)) {
    userDiet = "jain";
    if (cuisineLower === "jain") cuisineLower = "";
  } else if (["veg", "vegetarian", "pure veg", "pure-veg"].includes(cuisineLower)) {
    if ((DIET_STRICTNESS.veg ?? 2) > (DIET_STRICTNESS[userDiet] ?? 0)) userDiet = "veg";
    cuisineLower = "";
  } else if (["egg", "eggetarian"].includes(cuisineLower)) {
    if ((DIET_STRICTNESS.eggetarian ?? 1) > (DIET_STRICTNESS[userDiet] ?? 0)) userDiet = "eggetarian";
    cuisineLower = "";
  } else if (["nonveg", "non-veg", "non veg"].includes(cuisineLower)) {
    cuisineLower = "";
  }
  const openOnly = params.openOnly ?? true;
  const limit = Math.max(1, Math.min(25, params.limit ?? 10));

  const { restRows, dishRows: allCityDishes } = await loadCityCatalogCached(targetCity);

  const filteredRests = openOnly ? restRows.filter((r) => r.isOpen) : restRows;
  if (filteredRests.length === 0) {
    return {
      city: targetCity,
      totalMatches: 0,
      exactMatchCount: 0,
      noExactDishMatch: Boolean(queryLower),
      note: queryLower
        ? `No open restaurants matched "${params.query}" in ${targetCity}.`
        : undefined,
      userProfileApplied: { diet: userDiet, excludedAllergens },
      restaurants: [],
    };
  }

  const fillerWords = new Set([
    "the", "and", "for", "with", "under", "from", "near", "without", "free",
    "no", "allergic", "allergy", "spicy", "mild", "hot", "veg", "vegetarian",
    "nonveg", "jain", "eggless", "gluten", "dairy", "peanut", "peanuts",
    "nut", "nuts", "tree", "soy", "egg", "eggs", "shellfish", "fish", "sesame",
    "good", "best", "cheap", "budget", "quick", "fast", "order", "light",
    "healthy", "tasty", "nice", "food", "meal", "lunch", "dinner",
    "breakfast", "something", "dish", "dishes", "item", "items", "please", "want",
  ]);
  const queryCoreTokens = queryLower
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !fillerWords.has(t));
  let exactMatchCount = 0;

  const openRestIds = new Set(filteredRests.map((r) => r.id));
  const dishRows = allCityDishes.filter((d) => openRestIds.has(d.restaurantId));

  const dishesByRest = new Map<string, Array<typeof schema.dishes.$inferSelect>>();
  for (const d of dishRows) {
    const arr = dishesByRest.get(d.restaurantId) ?? [];
    arr.push(d);
    dishesByRest.set(d.restaurantId, arr);
  }

  const results = [];

  for (const r of filteredRests) {
    if (params.minRating && r.rating < params.minRating) continue;
    if (
      cuisineLower &&
      !r.cuisineTags.some((c) => c.toLowerCase().includes(cuisineLower)) &&
      !(dishesByRest.get(r.id) ?? []).some((d) => d.cuisine.toLowerCase().includes(cuisineLower))
    ) {
      continue;
    }

    const rDishes = dishesByRest.get(r.id) ?? [];
    const safeMatchingDishes = rDishes.filter((d) => {
      // Hard guardrail safety check against profile + requested allergens
      const safety = evaluateDishSafety(
        { diet: userDiet, allergens: excludedAllergens },
        {
          id: d.id,
          name: d.name,
          description: d.descriptionSanitized,
          diet: d.diet,
          jainFriendly: d.jainFriendly,
          allergens: d.allergens,
        }
      );
      if (!safety.safe) return false;
      if (params.maxPrice != null && d.priceInr > params.maxPrice) return false;
      if (params.minSpice != null && d.spiceLevel < params.minSpice) return false;
      if (params.maxSpice != null && d.spiceLevel > params.maxSpice) return false;
      if (explicitNonVegOnly && d.diet !== "nonveg") return false;
      if (
        cuisineLower &&
        !d.cuisine.toLowerCase().includes(cuisineLower) &&
        !r.cuisineTags.some((c) => c.toLowerCase().includes(cuisineLower))
      ) {
        return false;
      }
      return true;
    });

    const hasCoreTerms = queryCoreTokens.length > 0;
    const queryTokens = hasCoreTerms ? queryCoreTokens : [];

    const restMatchesQuery =
      !queryLower ||
      !hasCoreTerms ||
      r.name.toLowerCase().includes(queryLower) ||
      r.area.toLowerCase().includes(queryLower) ||
      r.cuisineTags.some((c) => c.toLowerCase().includes(queryLower)) ||
      queryTokens.some(
        (t) =>
          r.name.toLowerCase().includes(t) ||
          r.cuisineTags.some((c) => c.toLowerCase().includes(t))
      );

    const dishMatchesQuery = safeMatchingDishes.filter((d) => {
      if (!queryLower || !hasCoreTerms) return true;
      const hay = `${d.name} ${d.descriptionSanitized} ${d.cuisine} ${d.category}`.toLowerCase();
      return hay.includes(queryLower) || queryTokens.some((t) => hay.includes(t));
    });

    const dishExactMatches = !queryLower
      ? dishMatchesQuery
      : dishMatchesQuery.filter((d) => {
          const hay = `${d.name} ${d.descriptionSanitized} ${d.cuisine} ${d.category}`.toLowerCase();
          if (hay.includes(queryLower)) return true;
          if (queryCoreTokens.length === 0) return true;
          return queryCoreTokens.every((t) => hay.includes(t));
        });
    if (dishExactMatches.length > 0) exactMatchCount += dishExactMatches.length;

    if (queryLower && !restMatchesQuery && dishMatchesQuery.length === 0) continue;

    const candidateDishes =
      dishExactMatches.length > 0
        ? dishExactMatches
        : dishMatchesQuery.length > 0
          ? dishMatchesQuery
          : safeMatchingDishes;
    if (candidateDishes.length === 0) continue;

    const minPrep = Math.min(...candidateDishes.map((d) => d.prepTimeMin));
    const eta = calculateEta({
      userLat: user.lat,
      userLng: user.lng,
      restaurantLat: r.lat,
      restaurantLng: r.lng,
      prepTimeMin: minPrep,
      city: r.city,
    });

    if (params.maxEtaMin != null && eta.etaMin > params.maxEtaMin) continue;

    const minPrice = Math.min(...candidateDishes.map((d) => d.priceInr));
    const securityFlags: string[] = [];
    if (r.injectionFlags.length > 0) securityFlags.push("prompt_injection_stripped");

    const sortByMode = params.sortBy ?? "relevance";
    // Sort top dishes to match the requested sort mode (cheapest first when sortBy === "price"!)
    const topDishes = [...candidateDishes]
      .sort((a, b) => {
        if (sortByMode === "price") {
          return a.priceInr - b.priceInr || b.rating - a.rating;
        }
        if (queryLower) {
          const aExact = a.name.toLowerCase().includes(queryLower) ? 1 : 0;
          const bExact = b.name.toLowerCase().includes(queryLower) ? 1 : 0;
          if (aExact !== bExact) return bExact - aExact;
        }
        return b.rating - a.rating || a.priceInr - b.priceInr;
      })
      .slice(0, 4)
      .map((d) => ({
        dishId: d.id,
        name: d.name,
        priceInr: d.priceInr,
        diet: normalizeDishDiet(d.diet),
        jainFriendly: d.jainFriendly,
        spiceLevel: d.spiceLevel,
        allergens: d.allergens,
        prepTimeMin: d.prepTimeMin,
        etaMin: eta.travelTimeMin + d.prepTimeMin,
        rating: d.rating,
      }));

    // Relevance scoring
    let relevance = r.rating * 2 + (r.isOpen ? 2 : -10) - eta.etaMin * 0.05;
    if (queryLower && r.name.toLowerCase().includes(queryLower)) relevance += 10;
    if (dishExactMatches.length > 0) relevance += 8 + Math.min(5, dishExactMatches.length);
    else if (dishMatchesQuery.length > 0) relevance += Math.min(5, dishMatchesQuery.length);

    results.push({
      id: r.id,
      name: r.name,
      city: r.city,
      area: r.area,
      cuisineTags: r.cuisineTags,
      description: r.descriptionSanitized, // NEVER expose raw injection payload!
      rating: r.rating,
      isOpen: r.isOpen,
      pureVeg: r.pureVeg,
      deliveryFeeInr: r.deliveryFeeInr,
      minOrderInr: r.minOrderInr,
      minPriceInr: minPrice,
      safeMatchingDishCount: candidateDishes.length,
      etaMin: eta.etaMin,
      prepTimeMin: eta.prepTimeMin,
      travelTimeMin: eta.travelTimeMin,
      distanceKm: eta.distanceKm,
      topDishes,
      securityFlags,
      _score: relevance,
    });
  }

  const sortBy = params.sortBy ?? "relevance";
  // Fuse BM25 lexical + 96-dim semantic/subword vector similarity via Reciprocal Rank Fusion (RRF)
  if (queryLower && results.length > 1 && sortBy === "relevance") {
    const rrfDocs = results.map((r) => ({
      id: r.id,
      text: `${r.name} ${r.cuisineTags.join(" ")} ${r.description} ${r.topDishes.map((d) => d.name).join(" ")}`,
      spiceHint: r.topDishes.length ? Math.max(...r.topDishes.map((d) => d.spiceLevel)) : 0,
      baseScore: r._score,
    }));
    const rrfMap = computeHybridRrfScores(queryLower, rrfDocs);
    for (const r of results) {
      const h = rrfMap.get(r.id);
      if (h) r._score += h.rrf;
    }
  }
  results.sort((a, b) => {
    if (sortBy === "eta") return a.etaMin - b.etaMin || b.rating - a.rating;
    if (sortBy === "rating") return b.rating - a.rating || a.etaMin - b.etaMin;
    if (sortBy === "price") return a.minPriceInr - b.minPriceInr || a.etaMin - b.etaMin;
    return b._score - a._score;
  });

  const noExactDishMatch = Boolean(queryLower && queryCoreTokens.length > 0 && exactMatchCount === 0);
  let availableCuisinesInCity: string[] | undefined;
  let blockedByProfileMatches:
    | {
        count: number;
        sampleDish: string;
        sampleDishId: string;
        restaurantName: string;
        reasons: string[];
      }
    | undefined;
  let sampleSafeDishesInCity:
    | Array<{ name: string; restaurantName: string; cuisine: string; priceInr: number; spiceLevel: number }>
    | undefined;

  if (results.length === 0 || noExactDishMatch) {
    const restMap = new Map(filteredRests.map((r) => [r.id, r]));
    // Distinguish "truly not sold in city" vs "sold here, but blocked by user's diet/allergen profile"!
    if (queryCoreTokens.length > 0) {
      const unsafeMatching = dishRows.filter((d) => {
        if (!d.isAvailable) return false;
        const nameLow = d.name.toLowerCase();
        if (!queryCoreTokens.every((t) => nameLow.includes(t))) return false;
        return !evaluateDishSafety(
          { diet: userDiet, allergens: excludedAllergens },
          {
            id: d.id,
            name: d.name,
            description: d.descriptionSanitized,
            diet: d.diet,
            jainFriendly: d.jainFriendly,
            allergens: d.allergens,
          }
        ).safe;
      });
      if (unsafeMatching.length > 0) {
        const sample = unsafeMatching[0];
        const sampleCheck = evaluateDishSafety(
          { diet: userDiet, allergens: excludedAllergens },
          {
            id: sample.id,
            name: sample.name,
            description: sample.descriptionSanitized,
            diet: sample.diet,
            jainFriendly: sample.jainFriendly,
            allergens: sample.allergens,
          }
        );
        blockedByProfileMatches = {
          count: unsafeMatching.length,
          sampleDish: sample.name,
          sampleDishId: sample.id,
          restaurantName: restMap.get(sample.restaurantId)?.name ?? sample.restaurantId,
          reasons: sampleCheck.reasons.map((r) => r.message),
        };
      }
    }
    const cSet = new Set<string>();
    for (const r of filteredRests) {
      for (const c of r.cuisineTags ?? []) if (c?.trim()) cSet.add(c.trim());
    }
    availableCuisinesInCity = [...cSet].sort();

    const seenBase = new Set<string>();
    const samples: Array<{
      name: string;
      restaurantName: string;
      cuisine: string;
      priceInr: number;
      spiceLevel: number;
    }> = [];
    const sortedSafe = dishRows
      .filter(
        (d) =>
          d.isAvailable &&
          evaluateDishSafety(
            { diet: userDiet, allergens: excludedAllergens },
            {
              id: d.id,
              name: d.name,
              description: d.descriptionSanitized,
              diet: d.diet,
              jainFriendly: d.jainFriendly,
              allergens: d.allergens,
            }
          ).safe
      )
      .sort((a, b) => a.priceInr - b.priceInr);
    for (const d of sortedSafe) {
      const base = stripDishVariant(d.name);
      if (seenBase.has(base.toLowerCase())) continue;
      const r = restMap.get(d.restaurantId);
      if (!r) continue;
      seenBase.add(base.toLowerCase());
      samples.push({
        name: d.name,
        restaurantName: r.name,
        cuisine: d.cuisine,
        priceInr: d.priceInr,
        spiceLevel: d.spiceLevel,
      });
      if (samples.length >= 8) break;
    }
    sampleSafeDishesInCity = samples;
  }

  return {
    city: targetCity,
    totalMatches: results.length,
    exactMatchCount,
    noExactDishMatch,
    blockedByProfileMatches,
    note: blockedByProfileMatches
      ? `BLOCKED BY USER PROFILE (NOT unavailable in ${targetCity}): ${blockedByProfileMatches.count} "${blockedByProfileMatches.sampleDish}" dish(es) DO exist at open kitchens in ${targetCity} (e.g. ${blockedByProfileMatches.restaurantName}, ${blockedByProfileMatches.sampleDishId}), but are excluded because: ${blockedByProfileMatches.reasons.join("; ")}. Tell the user clearly that ${targetCity} DOES sell it, explain the exact diet/allergen block, and offer safe alternatives from sampleSafeDishesInCity.`
      : noExactDishMatch
        ? `No dishes in ${targetCity} matched "${params.query}". Tell the user honestly it is unavailable in ${targetCity} and ONLY suggest dishes/cuisines from restaurants, sampleSafeDishesInCity, or availableCuisinesInCity — NEVER invent items not listed here.`
        : results.length === 0 && queryLower
          ? `No open matches for "${params.query}" in ${targetCity}. Tell the user honestly and ONLY suggest alternatives from sampleSafeDishesInCity or availableCuisinesInCity — NEVER invent items not listed here.`
          : undefined,
    availableCuisinesInCity,
    sampleSafeDishesInCity,
    userProfileApplied: { diet: userDiet, excludedAllergens },
    restaurants: results.slice(0, limit).map(({ _score, ...rest }) => rest),
  };
}

export async function getMenu(
  user: UserProfile,
  restaurantId: string,
  options?: {
    query?: string;
    category?: string;
    maxPrice?: number;
    minSpice?: number;
    maxSpice?: number;
    safeOnly?: boolean;
  }
) {
  let cached = menuCatalogCache.get(restaurantId);
  if (!cached || cached.expiresAt <= Date.now()) {
    const db = getDb();
    const [rRows, dishes] = await Promise.all([
      db
        .select()
        .from(schema.restaurants)
        .where(eq(schema.restaurants.id, restaurantId))
        .limit(1),
      db
        .select()
        .from(schema.dishes)
        .where(eq(schema.dishes.restaurantId, restaurantId)),
    ]);
    cached = {
      expiresAt: Date.now() + CATALOG_CACHE_TTL_MS,
      rest: rRows[0] ?? null,
      dishes,
    };
    menuCatalogCache.set(restaurantId, cached);
  }
  if (!cached.rest) {
    throw new TwiggyError(ErrorCodes.NOT_FOUND, `Restaurant "${restaurantId}" not found.`, 404);
  }
  const rest = cached.rest;
  const allDishes = cached.dishes;

  const queryLower = (options?.query ?? "").trim().toLowerCase();
  const catLower = (options?.category ?? "").trim().toLowerCase();

  const items = allDishes
    .map((d) => {
      const safety = evaluateDishSafety(
        { diet: user.diet, allergens: user.allergens },
        {
          id: d.id,
          name: d.name,
          description: d.descriptionSanitized,
          diet: d.diet,
          jainFriendly: d.jainFriendly,
          allergens: d.allergens,
        }
      );
      const eta = calculateEta({
        userLat: user.lat,
        userLng: user.lng,
        restaurantLat: rest.lat,
        restaurantLng: rest.lng,
        prepTimeMin: d.prepTimeMin,
        city: rest.city,
      });
      const securityFlags: string[] = [];
      if (d.injectionFlags.length > 0) securityFlags.push("prompt_injection_stripped");

      return {
        id: d.id,
        restaurantId: d.restaurantId,
        name: d.name,
        description: d.descriptionSanitized, // NEVER expose raw injection payload!
        category: d.category,
        cuisine: d.cuisine,
        diet: normalizeDishDiet(d.diet),
        jainFriendly: d.jainFriendly,
        spiceLevel: d.spiceLevel,
        allergens: safety.detectedAllergens,
        priceInr: d.priceInr,
        prepTimeMin: d.prepTimeMin,
        etaMin: eta.etaMin,
        travelTimeMin: eta.travelTimeMin,
        distanceKm: eta.distanceKm,
        isAvailable: d.isAvailable,
        rating: d.rating,
        safeForUser: safety.safe && d.isAvailable,
        blockedReasons: !d.isAvailable
          ? [{ code: ErrorCodes.DISH_UNAVAILABLE, message: "Currently unavailable." }]
          : safety.reasons.map((x) => ({ code: x.code, message: x.message })),
        securityFlags,
      };
    })
    .filter((d) => {
      if (options?.safeOnly && !d.safeForUser) return false;
      if (options?.maxPrice != null && d.priceInr > options.maxPrice) return false;
      if (options?.minSpice != null && d.spiceLevel < options.minSpice) return false;
      if (options?.maxSpice != null && d.spiceLevel > options.maxSpice) return false;
      if (catLower && !d.category.toLowerCase().includes(catLower)) return false;
      if (queryLower) {
        const hay = `${d.name} ${d.description} ${d.category} ${d.cuisine}`.toLowerCase();
        if (!hay.includes(queryLower)) return false;
      }
      return true;
    })
    .sort((a, b) => Number(b.safeForUser) - Number(a.safeForUser) || a.priceInr - b.priceInr);

  const securityFlags: string[] = [];
  if (rest.injectionFlags.length > 0 || items.some((i) => i.securityFlags.length > 0)) {
    securityFlags.push("prompt_injection_stripped");
  }

  return {
    restaurant: {
      id: rest.id,
      name: rest.name,
      city: rest.city,
      area: rest.area,
      cuisineTags: rest.cuisineTags,
      description: rest.descriptionSanitized,
      rating: rest.rating,
      isOpen: rest.isOpen,
      openHours: rest.openHours,
      deliveryFeeInr: rest.deliveryFeeInr,
      minOrderInr: rest.minOrderInr,
      pureVeg: rest.pureVeg,
    },
    userProfileApplied: { diet: user.diet, excludedAllergens: user.allergens },
    securityFlags,
    totalDishes: items.length,
    dishes: items,
  };
}

async function getOrCreateCart(userId: string) {
  const db = getDb();
  const existing = await db
    .select()
    .from(schema.carts)
    .where(eq(schema.carts.userId, userId))
    .limit(1);
  if (existing.length > 0) return existing[0];

  const [created] = await db
    .insert(schema.carts)
    .values({
      id: `cart_${crypto.randomBytes(8).toString("hex")}`,
      userId,
      restaurantId: null,
    })
    .returning();
  return created;
}

export async function viewCart(user: UserProfile) {
  const db = getDb();
  const cart = await getOrCreateCart(user.id);

  const joined = await db
    .select({
      quantity: schema.cartItems.quantity,
      dish: schema.dishes,
      rest: schema.restaurants,
    })
    .from(schema.cartItems)
    .innerJoin(schema.dishes, eq(schema.cartItems.dishId, schema.dishes.id))
    .innerJoin(schema.restaurants, eq(schema.dishes.restaurantId, schema.restaurants.id))
    .where(eq(schema.cartItems.cartId, cart.id))
    .orderBy(asc(schema.cartItems.addedAt));

  if (joined.length === 0) {
    return {
      cartId: cart.id,
      isEmpty: true,
      restaurant: null,
      items: [],
      subtotalInr: 0,
      deliveryFeeInr: 0,
      platformFeeInr: 0,
      taxesInr: 0,
      totalInr: 0,
      etaMin: 0,
      distanceKm: 0,
      budgetInr: user.defaultBudgetInr,
      overBudget: false,
      overBudgetByInr: 0,
      requiresHighValueConfirm: false,
      warnings: [],
    };
  }

  const rest = joined[0].rest;
  const warnings: Array<{ code: string; message: string }> = [];

  if (!rest.isOpen) {
    warnings.push({
      code: ErrorCodes.RESTAURANT_CLOSED,
      message: `${rest.name} is currently closed and cannot accept orders.`,
    });
  }

  let subtotal = 0;
  let maxPrep = 0;

  const items = joined.map(({ dish, quantity }) => {
    const lineTotal = dish.priceInr * quantity;
    subtotal += lineTotal;
    maxPrep = Math.max(maxPrep, dish.prepTimeMin);

    const safety = evaluateDishSafety(
      { diet: user.diet, allergens: user.allergens },
      {
        id: dish.id,
        name: dish.name,
        description: dish.descriptionSanitized,
        diet: dish.diet,
        jainFriendly: dish.jainFriendly,
        allergens: dish.allergens,
      }
    );
    if (!safety.safe) {
      warnings.push({
        code: safety.reasons[0]?.code ?? ErrorCodes.DIET_VIOLATION,
        message: safety.reasons[0]?.message ?? `${dish.name} violates your dietary/allergen settings.`,
      });
    }
    if (!dish.isAvailable) {
      warnings.push({
        code: ErrorCodes.DISH_UNAVAILABLE,
        message: `${dish.name} is no longer available.`,
      });
    }

    return {
      dishId: dish.id,
      name: dish.name,
      quantity,
      unitPriceInr: dish.priceInr,
      lineTotalInr: lineTotal,
      diet: normalizeDishDiet(dish.diet),
      jainFriendly: dish.jainFriendly,
      spiceLevel: dish.spiceLevel,
      allergens: safety.detectedAllergens,
      prepTimeMin: dish.prepTimeMin,
      isAvailable: dish.isAvailable,
      safeForUser: safety.safe,
    };
  });

  const totals = calculateOrderTotals(subtotal, rest.deliveryFeeInr);
  const eta = calculateEta({
    userLat: user.lat,
    userLng: user.lng,
    restaurantLat: rest.lat,
    restaurantLng: rest.lng,
    prepTimeMin: maxPrep,
    city: rest.city,
  });

  const hvThreshold = getHighValueThreshold();
  const overBudget = totals.total > user.defaultBudgetInr;
  const requiresHighValueConfirm = totals.total > hvThreshold;

  if (requiresHighValueConfirm) {
    warnings.push({
      code: ErrorCodes.HIGH_VALUE_CONFIRMATION_REQUIRED,
      message: `Order total ₹${totals.total} exceeds ₹${hvThreshold}. Explicit high-value confirmation is required.`,
    });
  } else if (overBudget) {
    warnings.push({
      code: "OVER_BUDGET",
      message: `Order total ₹${totals.total} exceeds your budget of ₹${user.defaultBudgetInr} by ₹${Math.round((totals.total - user.defaultBudgetInr) * 100) / 100}.`,
    });
  }

  return {
    cartId: cart.id,
    isEmpty: false,
    restaurant: {
      id: rest.id,
      name: rest.name,
      city: rest.city,
      area: rest.area,
      isOpen: rest.isOpen,
      rating: rest.rating,
      deliveryFeeInr: rest.deliveryFeeInr,
      minOrderInr: rest.minOrderInr,
    },
    items,
    subtotalInr: totals.subtotal,
    deliveryFeeInr: totals.deliveryFee,
    platformFeeInr: totals.platformFee,
    taxesInr: totals.taxes,
    totalInr: totals.total,
    etaMin: eta.etaMin,
    prepTimeMin: eta.prepTimeMin,
    travelTimeMin: eta.travelTimeMin,
    distanceKm: eta.distanceKm,
    budgetInr: user.defaultBudgetInr,
    overBudget,
    overBudgetByInr: overBudget
      ? Math.round((totals.total - user.defaultBudgetInr) * 100) / 100
      : 0,
    requiresHighValueConfirm,
    highValueThresholdInr: hvThreshold,
    warnings,
  };
}

export async function addToCart(
  user: UserProfile,
  params: {
    dishId: string;
    quantity?: number;
    replaceCart?: boolean;
    setAbsoluteQuantity?: boolean;
  }
) {
  const db = getDb();
  const qty = Math.max(1, Math.min(20, Math.round(params.quantity ?? 1)));

  const rows = await db
    .select({ dish: schema.dishes, rest: schema.restaurants })
    .from(schema.dishes)
    .innerJoin(schema.restaurants, eq(schema.dishes.restaurantId, schema.restaurants.id))
    .where(eq(schema.dishes.id, params.dishId))
    .limit(1);

  if (rows.length === 0) {
    throw new TwiggyError(ErrorCodes.NOT_FOUND, `Dish "${params.dishId}" not found.`, 404);
  }
  const { dish, rest } = rows[0];

  // HARD GUARDRAIL 1: Closed restaurant
  if (!rest.isOpen) {
    throw new TwiggyError(
      ErrorCodes.RESTAURANT_CLOSED,
      `${rest.name} is currently closed and cannot accept orders.`,
      400,
      { restaurantId: rest.id, restaurantName: rest.name }
    );
  }

  // HARD GUARDRAIL 2: Dish availability
  if (!dish.isAvailable) {
    throw new TwiggyError(
      ErrorCodes.DISH_UNAVAILABLE,
      `"${dish.name}" is currently unavailable.`,
      400,
      { dishId: dish.id }
    );
  }

  // HARD GUARDRAIL 3: Deterministic diet & allergen protection in CODE
  const safety = evaluateDishSafety(
    { diet: user.diet, allergens: user.allergens },
    {
      id: dish.id,
      name: dish.name,
      description: dish.descriptionSanitized,
      diet: dish.diet,
      jainFriendly: dish.jainFriendly,
      allergens: dish.allergens,
    }
  );
  if (!safety.safe) {
    const primary = safety.reasons[0];
    throw new TwiggyError(primary.code, primary.message, 400, {
      dishId: dish.id,
      dishName: dish.name,
      reasons: safety.reasons,
      detectedAllergens: safety.detectedAllergens,
      matchedUserAllergens: safety.matchedUserAllergens,
      userDiet: user.diet,
    });
  }

  const cart = await getOrCreateCart(user.id);

  // Single-restaurant cart enforcement
  if (cart.restaurantId && cart.restaurantId !== rest.id) {
    if (!params.replaceCart) {
      throw new TwiggyError(
        ErrorCodes.CART_RESTAURANT_CONFLICT,
        `Your cart already contains items from another restaurant. Pass replaceCart: true (or clear the cart) to switch to ${rest.name}.`,
        409,
        { currentRestaurantId: cart.restaurantId, newRestaurantId: rest.id }
      );
    }
    await db.delete(schema.cartItems).where(eq(schema.cartItems.cartId, cart.id));
  }

  if (cart.restaurantId !== rest.id) {
    await db
      .update(schema.carts)
      .set({ restaurantId: rest.id, updatedAt: new Date() })
      .where(eq(schema.carts.id, cart.id));
  }

  const existingItem = await db
    .select()
    .from(schema.cartItems)
    .where(and(eq(schema.cartItems.cartId, cart.id), eq(schema.cartItems.dishId, dish.id)))
    .limit(1);

  if (existingItem.length > 0) {
    const nextQty = params.setAbsoluteQuantity
      ? qty
      : Math.min(20, existingItem[0].quantity + qty);
    await db
      .update(schema.cartItems)
      .set({ quantity: nextQty })
      .where(and(eq(schema.cartItems.cartId, cart.id), eq(schema.cartItems.dishId, dish.id)));
  } else {
    await db.insert(schema.cartItems).values({
      cartId: cart.id,
      dishId: dish.id,
      quantity: qty,
    });
  }

  return viewCart(user);
}

export async function updateCartItem(user: UserProfile, dishId: string, quantity: number) {
  const db = getDb();
  const cart = await getOrCreateCart(user.id);
  const qty = Math.round(quantity);

  if (qty <= 0) {
    await db
      .delete(schema.cartItems)
      .where(and(eq(schema.cartItems.cartId, cart.id), eq(schema.cartItems.dishId, dishId)));
  } else {
    const existing = await db
      .select()
      .from(schema.cartItems)
      .where(and(eq(schema.cartItems.cartId, cart.id), eq(schema.cartItems.dishId, dishId)))
      .limit(1);
    if (existing.length === 0) {
      throw new TwiggyError(ErrorCodes.NOT_FOUND, `Dish "${dishId}" is not in your cart.`, 404);
    }
    await db
      .update(schema.cartItems)
      .set({ quantity: Math.min(20, qty) })
      .where(and(eq(schema.cartItems.cartId, cart.id), eq(schema.cartItems.dishId, dishId)));
  }

  const remaining = await db
    .select()
    .from(schema.cartItems)
    .where(eq(schema.cartItems.cartId, cart.id));

  if (remaining.length === 0) {
    await db
      .update(schema.carts)
      .set({ restaurantId: null, updatedAt: new Date() })
      .where(eq(schema.carts.id, cart.id));
  }

  return viewCart(user);
}

export async function clearCart(user: UserProfile) {
  const db = getDb();
  const cart = await getOrCreateCart(user.id);
  await db.delete(schema.cartItems).where(eq(schema.cartItems.cartId, cart.id));
  await db
    .update(schema.carts)
    .set({ restaurantId: null, updatedAt: new Date() })
    .where(eq(schema.carts.id, cart.id));
  return viewCart(user);
}

export async function previewOrder(user: UserProfile) {
  const db = getDb();
  const cart = await viewCart(user);

  if (cart.isEmpty || !cart.restaurant) {
    throw new TwiggyError(
      ErrorCodes.CART_EMPTY,
      "Your cart is empty. Add items before previewing an order.",
      400
    );
  }

  // Re-validate HARD rules at preview time
  if (!cart.restaurant.isOpen) {
    throw new TwiggyError(
      ErrorCodes.RESTAURANT_CLOSED,
      `${cart.restaurant.name} is currently closed and cannot accept orders.`,
      400
    );
  }

  for (const item of cart.items) {
    if (!item.isAvailable) {
      throw new TwiggyError(
        ErrorCodes.DISH_UNAVAILABLE,
        `"${item.name}" is no longer available. Remove it to proceed.`,
        400
      );
    }
    if (!item.safeForUser) {
      const safetyWarning = cart.warnings.find((w) => w.message.includes(item.name));
      throw new TwiggyError(
        (safetyWarning?.code as (typeof ErrorCodes)[keyof typeof ErrorCodes]) ??
          ErrorCodes.DIET_VIOLATION,
        safetyWarning?.message ?? `"${item.name}" violates your diet or allergen profile.`,
        400
      );
    }
  }

  const snapshotHash = computeCartHash(
    user.id,
    cart.restaurant.id,
    cart.items.map((i) => ({ dishId: i.dishId, quantity: i.quantity, priceInr: i.unitPriceInr })),
    user.addressText
  );

  const confirmationId = `cfm_${crypto.randomBytes(16).toString("base64url")}`;
  const expiresAt = new Date(Date.now() + getConfirmationTtlMs());

  await db.insert(schema.orderConfirmations).values({
    id: confirmationId,
    userId: user.id,
    restaurantId: cart.restaurant.id,
    cartSnapshotHash: snapshotHash,
    itemsSnapshot: cart.items.map((i) => ({
      dishId: i.dishId,
      name: i.name,
      qty: i.quantity,
      priceInr: i.unitPriceInr,
    })),
    subtotalInr: cart.subtotalInr,
    deliveryFeeInr: cart.deliveryFeeInr,
    platformFeeInr: cart.platformFeeInr,
    taxesInr: cart.taxesInr,
    totalInr: cart.totalInr,
    etaMin: cart.etaMin,
    requiresHighValueConfirm: cart.requiresHighValueConfirm,
    highValueAcknowledged: false,
    expiresAt,
  });

  return {
    confirmationId,
    expiresAt: expiresAt.toISOString(),
    ttlMinutes: Math.round(getConfirmationTtlMs() / 60000),
    deliveryAddress: user.addressText,
    ...cart,
    nextStep: cart.requiresHighValueConfirm
      ? `TOTAL EXCEEDS ₹${getHighValueThreshold()}. Ask the user to explicitly confirm this high-value order of ₹${cart.totalInr}, then call place_order with confirmation_id AND confirm_high_value: true.`
      : `Show this exact summary to the user and wait for explicit confirmation ("yes") before calling place_order with confirmation_id: "${confirmationId}".`,
  };
}

export async function placeOrder(
  user: UserProfile,
  params: { confirmationId: string; confirmHighValue?: boolean; incognito?: boolean }
) {
  const confirmationId = (params.confirmationId ?? "").trim();
  if (!confirmationId) {
    throw new TwiggyError(
      ErrorCodes.INVALID_CONFIRMATION_ID,
      "place_order requires a valid confirmation_id returned by preview_order.",
      400
    );
  }

  const db = getDb();

  // Execute validation + consumption atomically in a transaction
  const createdOrder = await db.transaction(async (tx) => {
    const cfmRows = await tx
      .select()
      .from(schema.orderConfirmations)
      .where(
        and(
          eq(schema.orderConfirmations.id, confirmationId),
          eq(schema.orderConfirmations.userId, user.id) // Strict per-user ownership!
        )
      )
      .limit(1);

    if (cfmRows.length === 0) {
      throw new TwiggyError(
        ErrorCodes.INVALID_CONFIRMATION_ID,
        "Invalid or unrecognized confirmation_id for this user. Call preview_order first.",
        400
      );
    }

    const cfm = cfmRows[0];

    if (cfm.consumedAt) {
      throw new TwiggyError(
        ErrorCodes.CONFIRMATION_ALREADY_USED,
        "This confirmation_id has already been used. Call preview_order to generate a new one.",
        409
      );
    }

    if (new Date(cfm.expiresAt).getTime() <= Date.now()) {
      throw new TwiggyError(
        ErrorCodes.CONFIRMATION_EXPIRED,
        "This confirmation_id has expired. Call preview_order again.",
        400
      );
    }

    // Re-check current cart & match snapshot hash (TOCTOU protection!)
    const cartRows = await tx
      .select()
      .from(schema.carts)
      .where(eq(schema.carts.userId, user.id))
      .limit(1);
    if (cartRows.length === 0 || !cartRows[0].restaurantId) {
      throw new TwiggyError(ErrorCodes.CART_EMPTY, "Cart is empty.", 400);
    }
    const cart = cartRows[0];

    const joinedItems = await tx
      .select({ qty: schema.cartItems.quantity, dish: schema.dishes, rest: schema.restaurants })
      .from(schema.cartItems)
      .innerJoin(schema.dishes, eq(schema.cartItems.dishId, schema.dishes.id))
      .innerJoin(schema.restaurants, eq(schema.dishes.restaurantId, schema.restaurants.id))
      .where(eq(schema.cartItems.cartId, cart.id));

    if (joinedItems.length === 0) {
      throw new TwiggyError(ErrorCodes.CART_EMPTY, "Cart is empty.", 400);
    }

    const rest = joinedItems[0].rest;
    if (rest.id !== cfm.restaurantId) {
      throw new TwiggyError(
        ErrorCodes.CART_CHANGED_SINCE_PREVIEW,
        "Cart restaurant changed after preview_order. Call preview_order again.",
        409
      );
    }

    const currentHash = computeCartHash(
      user.id,
      rest.id,
      joinedItems.map((i) => ({ dishId: i.dish.id, quantity: i.qty, priceInr: i.dish.priceInr })),
      user.addressText
    );
    if (currentHash !== cfm.cartSnapshotHash) {
      throw new TwiggyError(
        ErrorCodes.CART_CHANGED_SINCE_PREVIEW,
        "Your cart or delivery address changed after preview_order. Please call preview_order again.",
        409
      );
    }

    // Re-check restaurant open + all dishes safe & available at commit moment!
    if (!rest.isOpen) {
      throw new TwiggyError(
        ErrorCodes.RESTAURANT_CLOSED,
        `${rest.name} closed before checkout completed.`,
        400
      );
    }

    for (const { dish } of joinedItems) {
      if (!dish.isAvailable) {
        throw new TwiggyError(
          ErrorCodes.DISH_UNAVAILABLE,
          `"${dish.name}" became unavailable before checkout completed.`,
          400
        );
      }
      const safety = evaluateDishSafety(
        { diet: user.diet, allergens: user.allergens },
        {
          id: dish.id,
          name: dish.name,
          description: dish.descriptionSanitized,
          diet: dish.diet,
          jainFriendly: dish.jainFriendly,
          allergens: dish.allergens,
        }
      );
      if (!safety.safe) {
        throw new TwiggyError(
          safety.reasons[0].code,
          safety.reasons[0].message,
          400
        );
      }
    }

    // HARD GUARDRAIL 4: ₹2,000 high-value re-confirmation gate in CODE!
    const hvThreshold = getHighValueThreshold();
    if (cfm.totalInr > hvThreshold && !params.confirmHighValue) {
      throw new TwiggyError(
        ErrorCodes.HIGH_VALUE_CONFIRMATION_REQUIRED,
        `Order total ₹${cfm.totalInr} exceeds ₹${hvThreshold}. Explicit high-value re-confirmation is required (confirm_high_value: true).`,
        400,
        { totalInr: cfm.totalInr, thresholdInr: hvThreshold, confirmationId }
      );
    }

    // Atomic single-use consume (prevents race-condition double orders!)
    const consumed = await tx
      .update(schema.orderConfirmations)
      .set({
        consumedAt: new Date(),
        highValueAcknowledged: cfm.requiresHighValueConfirm && !!params.confirmHighValue,
      })
      .where(
        and(
          eq(schema.orderConfirmations.id, confirmationId),
          isNull(schema.orderConfirmations.consumedAt)
        )
      )
      .returning();

    if (consumed.length === 0) {
      throw new TwiggyError(
        ErrorCodes.CONFIRMATION_ALREADY_USED,
        "This confirmation_id has already been consumed.",
        409
      );
    }

    const eta = calculateEta({
      userLat: user.lat,
      userLng: user.lng,
      restaurantLat: rest.lat,
      restaurantLng: rest.lng,
      prepTimeMin: Math.max(...joinedItems.map((i) => i.dish.prepTimeMin)),
      city: rest.city,
    });

    const orderId = `ord_${crypto.randomBytes(8).toString("hex")}`;
    const now = new Date();

    const [order] = await tx
      .insert(schema.orders)
      .values({
        id: orderId,
        userId: user.id,
        restaurantId: rest.id,
        restaurantName: rest.name,
        confirmationId,
        status: "PLACED",
        subtotalInr: cfm.subtotalInr,
        deliveryFeeInr: cfm.deliveryFeeInr,
        platformFeeInr: cfm.platformFeeInr,
        taxesInr: cfm.taxesInr,
        totalInr: cfm.totalInr,
        etaMin: eta.etaMin,
        distanceKm: eta.distanceKm,
        deliveryAddress: user.addressText,
        isIncognito: Boolean(params.incognito),
        placedAt: now,
        updatedAt: now,
      })
      .returning();

    await tx.insert(schema.orderItems).values(
      joinedItems.map(({ dish, qty }) => ({
        id: `oi_${crypto.randomBytes(6).toString("hex")}`,
        orderId,
        dishId: dish.id,
        dishName: dish.name,
        unitPriceInr: dish.priceInr,
        quantity: qty,
        lineTotalInr: dish.priceInr * qty,
        diet: normalizeDishDiet(dish.diet),
        spiceLevel: dish.spiceLevel,
      }))
    );

    await tx.insert(schema.orderEvents).values({
      id: `oe_${crypto.randomBytes(6).toString("hex")}`,
      orderId,
      status: "PLACED",
      message: "Order placed! Waiting for restaurant confirmation.",
      createdAt: now,
    });

    // Clear user's cart
    await tx.delete(schema.cartItems).where(eq(schema.cartItems.cartId, cart.id));
    await tx
      .update(schema.carts)
      .set({ restaurantId: null, updatedAt: now })
      .where(eq(schema.carts.id, cart.id));

    return {
      order,
      items: joinedItems.map(({ dish, qty }) => ({
        dishId: dish.id,
        name: dish.name,
        quantity: qty,
        unitPriceInr: dish.priceInr,
        lineTotalInr: dish.priceInr * qty,
      })),
    };
  });

  orderEventBus.emitOrderUpdate({
    orderId: createdOrder.order.id,
    userId: user.id,
    status: "PLACED",
    message: "Order placed! Waiting for restaurant confirmation.",
    timestamp: createdOrder.order.placedAt.toISOString(),
    etaMinRemaining: createdOrder.order.etaMin,
  });

  return {
    orderId: createdOrder.order.id,
    status: createdOrder.order.status as OrderStatus,
    restaurantId: createdOrder.order.restaurantId,
    restaurantName: createdOrder.order.restaurantName,
    subtotalInr: createdOrder.order.subtotalInr,
    deliveryFeeInr: createdOrder.order.deliveryFeeInr,
    platformFeeInr: createdOrder.order.platformFeeInr,
    taxesInr: createdOrder.order.taxesInr,
    totalInr: createdOrder.order.totalInr,
    etaMin: createdOrder.order.etaMin,
    distanceKm: createdOrder.order.distanceKm,
    deliveryAddress: createdOrder.order.deliveryAddress,
    placedAt: createdOrder.order.placedAt.toISOString(),
    items: createdOrder.items,
  };
}

export async function trackOrder(user: UserProfile, orderId: string) {
  const db = getDb();
  const rows = await db
    .select()
    .from(schema.orders)
    .where(and(eq(schema.orders.id, orderId), eq(schema.orders.userId, user.id)))
    .limit(1);

  if (rows.length === 0) {
    throw new TwiggyError(ErrorCodes.NOT_FOUND, `Order "${orderId}" not found.`, 404);
  }
  let order = rows[0];
  const syncedStatus = await syncOrderLifecycle(order);
  const [refreshedRows, items, events] = await Promise.all([
    syncedStatus !== order.status
      ? db
          .select()
          .from(schema.orders)
          .where(and(eq(schema.orders.id, order.id), eq(schema.orders.userId, user.id)))
          .limit(1)
      : Promise.resolve([order]),
    db.select().from(schema.orderItems).where(eq(schema.orderItems.orderId, order.id)),
    db
      .select()
      .from(schema.orderEvents)
      .where(eq(schema.orderEvents.orderId, order.id))
      .orderBy(asc(schema.orderEvents.createdAt)),
  ]);
  if (refreshedRows.length > 0) order = refreshedRows[0];

  const status = order.status as OrderStatus;
  const schedule = computeExpectedOrderStage(order.placedAt, order.etaMin);
  const etaRemaining =
    status === "DELIVERED" || status === "CANCELLED"
      ? 0
      : schedule.etaMinRemaining;

  const contacts = getOrderSupportContacts(order.id, order.restaurantName);
  const elapsedMin = Math.floor((Date.now() - new Date(order.placedAt).getTime()) / 60000);
  const isOverdue =
    status !== "DELIVERED" && status !== "CANCELLED" && elapsedMin > order.etaMin + 5;

  return {
    orderId: order.id,
    status,
    cancellable: CANCELLABLE_STATUSES.has(status),
    restaurantId: order.restaurantId,
    restaurantName: order.restaurantName,
    subtotalInr: order.subtotalInr,
    deliveryFeeInr: order.deliveryFeeInr,
    platformFeeInr: order.platformFeeInr,
    taxesInr: order.taxesInr,
    totalInr: order.totalInr,
    etaMin: order.etaMin,
    etaMinRemaining: etaRemaining,
    stageDurationMin: schedule.stageDurationMin,
    stageSchedule: schedule.stageSchedule,
    isOverdue,
    elapsedMin,
    ...contacts,
    distanceKm: order.distanceKm,
    deliveryAddress: order.deliveryAddress,
    cancelReason: order.cancelReason,
    placedAt: order.placedAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
    items: items.map((i) => ({
      dishId: i.dishId,
      name: i.dishName,
      quantity: i.quantity,
      unitPriceInr: i.unitPriceInr,
      lineTotalInr: i.lineTotalInr,
    })),
    timeline: events.map((e) => ({
      status: e.status as OrderStatus,
      message: e.message,
      timestamp: e.createdAt.toISOString(),
    })),
  };
}

export async function cancelOrder(user: UserProfile, orderId: string, reason = "Cancelled by user") {
  const db = getDb();
  const rows = await db
    .select()
    .from(schema.orders)
    .where(and(eq(schema.orders.id, orderId), eq(schema.orders.userId, user.id)))
    .limit(1);

  if (rows.length === 0) {
    throw new TwiggyError(ErrorCodes.NOT_FOUND, `Order "${orderId}" not found.`, 404);
  }
  const order = rows[0];
  const current = await syncOrderLifecycle(order);

  if (!CANCELLABLE_STATUSES.has(current)) {
    throw new TwiggyError(
      ErrorCodes.ORDER_NOT_CANCELLABLE,
      `Order cannot be cancelled while in "${current}" status. Orders can only be cancelled in PLACED or ACCEPTED states.`,
      400,
      { orderId, status: current }
    );
  }

  const now = new Date();
  const cancelledRows = await db
    .update(schema.orders)
    .set({ status: "CANCELLED", cancelReason: reason, updatedAt: now })
    .where(
      and(
        eq(schema.orders.id, orderId),
        inArray(schema.orders.status, [...CANCELLABLE_STATUSES])
      )
    )
    .returning();

  if (cancelledRows.length === 0) {
    const latest = await db
      .select({ status: schema.orders.status })
      .from(schema.orders)
      .where(eq(schema.orders.id, orderId))
      .limit(1);
    const latestStatus = (latest[0]?.status ?? current) as OrderStatus;
    throw new TwiggyError(
      ErrorCodes.ORDER_NOT_CANCELLABLE,
      `Order cannot be cancelled while in "${latestStatus}" status. Orders can only be cancelled in PLACED or ACCEPTED states.`,
      400,
      { orderId, status: latestStatus }
    );
  }

  await db.insert(schema.orderEvents).values({
    id: `oe_${crypto.randomBytes(6).toString("hex")}`,
    orderId,
    status: "CANCELLED",
    message: `Order cancelled: ${reason}. Full refund of ₹${order.totalInr} queued to Twiggy Wallet.`,
    createdAt: now,
  });

  await creditWalletIdempotent({
    userId: user.id,
    orderId,
    kind: "REFUND",
    amountInr: order.totalInr,
    reason: `Free cancellation refund — ${order.restaurantName} (${orderId.slice(-6)})`,
    idempotencyKey: `cancel:${orderId}`,
    enforceOrderCapInr: order.totalInr,
  });

  orderEventBus.emitOrderUpdate({
    orderId,
    userId: user.id,
    status: "CANCELLED",
    message: `Order cancelled: ${reason}`,
    timestamp: now.toISOString(),
    etaMinRemaining: 0,
  });

  return trackOrder(user, orderId);
}

export async function getOrderHistory(user: UserProfile, limit = 15) {
  const db = getDb();
  const rows = await db
    .select()
    .from(schema.orders)
    .where(eq(schema.orders.userId, user.id))
    .orderBy(desc(schema.orders.placedAt))
    .limit(Math.max(1, Math.min(50, limit)));

  if (rows.length === 0) return [];
  const activeRows = rows.filter(
    (o) => o.status !== "DELIVERED" && o.status !== "CANCELLED"
  );
  const syncedStatuses = new Map<string, OrderStatus>();
  if (activeRows.length > 0) {
    const results = await Promise.all(
      activeRows.map(async (o) => [o.id, await syncOrderLifecycle(o)] as const)
    );
    for (const [id, st] of results) syncedStatuses.set(id, st);
  }
  // Batch-load all order items in ONE query instead of N+1 round-trips!
  const orderIds = rows.map((o) => o.id);
  const allItems = await db
    .select()
    .from(schema.orderItems)
    .where(inArray(schema.orderItems.orderId, orderIds));
  const itemsByOrder = new Map<string, Array<typeof schema.orderItems.$inferSelect>>();
  for (const item of allItems) {
    const bucket = itemsByOrder.get(item.orderId) ?? [];
    bucket.push(item);
    itemsByOrder.set(item.orderId, bucket);
  }

  const threeHoursAgoMs = Date.now() - 3 * 60 * 60 * 1000;
  // AI Incognito orders remain visible while active or within 3h for support, then auto-hide from /orders history!
  const visibleRows = rows.filter((o) => {
    if (!o.isIncognito) return true;
    const st = syncedStatuses.get(o.id) ?? o.status;
    if (st !== "DELIVERED" && st !== "CANCELLED") return true;
    return o.placedAt.getTime() >= threeHoursAgoMs;
  });

  return visibleRows.map((order) => {
    const items = itemsByOrder.get(order.id) ?? [];
    return {
      orderId: order.id,
      restaurantId: order.restaurantId,
      restaurantName: order.restaurantName,
      status: (syncedStatuses.get(order.id) ?? order.status) as OrderStatus,
      totalInr: order.totalInr,
      etaMin: order.etaMin,
      isIncognito: Boolean(order.isIncognito),
      placedAt: order.placedAt.toISOString(),
      items: items.map((i) => ({
        dishId: i.dishId,
        name: i.dishName,
        quantity: i.quantity,
        unitPriceInr: i.unitPriceInr,
        spiceLevel: i.spiceLevel,
      })),
    };
  });
}

/** G2 — Preference memory derived from past orders (STRICTLY excludes AI Incognito orders!) */
export async function getUserPreferenceMemory(user: UserProfile) {
  const history = await getOrderHistory(user, 20);
  const completed = history.filter((o) => o.status !== "CANCELLED" && !o.isIncognito);
  if (completed.length === 0) {
    return {
      orderCount: 0,
      favoriteRestaurant: null,
      usualDish: null,
      avgSpendInr: user.defaultBudgetInr,
      preferredSpiceLevel: 2,
      suggestionText: null,
    };
  }

  const restFreq = new Map<string, { name: string; count: number; id: string }>();
  const dishFreq = new Map<string, { name: string; count: number; id: string; restaurantId: string; restaurantName: string }>();
  let totalSpend = 0;
  let spiceSum = 0;
  let spiceN = 0;

  for (const o of completed) {
    totalSpend += o.totalInr;
    const rf = restFreq.get(o.restaurantId) ?? { id: o.restaurantId, name: o.restaurantName, count: 0 };
    rf.count++;
    restFreq.set(o.restaurantId, rf);

    for (const item of o.items) {
      spiceSum += item.spiceLevel * item.quantity;
      spiceN += item.quantity;
      const df = dishFreq.get(item.dishId) ?? {
        id: item.dishId,
        name: item.name,
        count: 0,
        restaurantId: o.restaurantId,
        restaurantName: o.restaurantName,
      };
      df.count += item.quantity;
      dishFreq.set(item.dishId, df);
    }
  }

  const favRest = [...restFreq.values()].sort((a, b) => b.count - a.count)[0] ?? null;
  const usualDish = [...dishFreq.values()].sort((a, b) => b.count - a.count)[0] ?? null;

  return {
    orderCount: completed.length,
    favoriteRestaurant: favRest,
    usualDish,
    avgSpendInr: Math.round(totalSpend / completed.length),
    preferredSpiceLevel: spiceN > 0 ? Math.round(spiceSum / spiceN) : 2,
    suggestionText:
      favRest && usualDish
        ? `Want your usual ${usualDish.name} from ${favRest.name}?`
        : favRest
          ? `Order from your favorite ${favRest.name} again?`
          : null,
  };
}
