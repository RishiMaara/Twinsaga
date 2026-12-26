import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { count, eq } from "drizzle-orm";
import {
  normalizeAllergens,
  normalizeDishDiet,
  resolveCity,
  sanitizeCatalogText,
} from "@twiggy/shared";
import { getDb, initDatabase, schema } from "./index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, "../../../../data");

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        result.push(cur);
        cur = "";
      } else {
        cur += ch;
      }
    }
  }
  result.push(cur);
  return result;
}

function loadJsonOrCsv(baseName: string): Array<Record<string, unknown>> {
  const jsonPath = path.join(DATA_DIR, `${baseName}.json`);
  if (fs.existsSync(jsonPath)) {
    const parsed = JSON.parse(fs.readFileSync(jsonPath, "utf-8"));
    return Array.isArray(parsed) ? parsed : (parsed.data ?? parsed.items ?? parsed[baseName] ?? []);
  }
  const csvPath = path.join(DATA_DIR, `${baseName}.csv`);
  if (fs.existsSync(csvPath)) {
    const lines = fs
      .readFileSync(csvPath, "utf-8")
      .split(/\r?\n/)
      .filter((l) => l.trim().length > 0);
    if (lines.length < 2) return [];
    const headers = parseCsvLine(lines[0]).map((h) => h.trim());
    return lines.slice(1).map((line) => {
      const vals = parseCsvLine(line);
      const row: Record<string, unknown> = {};
      headers.forEach((h, i) => {
        row[h] = vals[i] ?? "";
      });
      return row;
    });
  }
  throw new Error(`Missing dataset file: data/${baseName}.json or data/${baseName}.csv`);
}

function toStringArray(v: unknown): string[] {
  if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean);
  if (typeof v === "string") {
    const s = v.trim();
    if (!s) return [];
    if (s.startsWith("[")) {
      try {
        const arr = JSON.parse(s);
        if (Array.isArray(arr)) return arr.map((x) => String(x).trim()).filter(Boolean);
      } catch {
        // fall through
      }
    }
    return s
      .split(/[|;,]/)
      .map((x) => x.trim())
      .filter(Boolean);
  }
  return [];
}

function toBool(v: unknown, fallback = true): boolean {
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v !== 0;
  if (typeof v === "string") {
    const s = v.trim().toLowerCase();
    if (["true", "1", "yes", "y", "open"].includes(s)) return true;
    if (["false", "0", "no", "n", "closed"].includes(s)) return false;
  }
  return fallback;
}

function toSpiceLevel(v: unknown): number {
  if (typeof v === "number" && Number.isFinite(v)) {
    return Math.max(0, Math.min(5, Math.round(v)));
  }
  const s = String(v ?? "").toLowerCase();
  if (/very|extra|fiery|hot|5/.test(s)) return 5;
  if (/4/.test(s)) return 4;
  if (/medium|spicy|3/.test(s)) return 3;
  if (/mild|light|2/.test(s)) return 2;
  if (/none|sweet|no\s*spice|1/.test(s)) return 1;
  return 2;
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export async function seedDatabase(options?: { force?: boolean }) {
  const db = getDb();

  const existing = await db.select({ n: count() }).from(schema.restaurants);
  const existingCount = Number(existing[0]?.n ?? 0);
  if (existingCount > 0 && !options?.force) {
    return { skipped: true, restaurants: existingCount };
  }

  const rawRestaurants = loadJsonOrCsv("restaurants");
  const rawDishes = loadJsonOrCsv("dishes");

  let flaggedRestaurants = 0;
  let flaggedDishes = 0;

  const restRows = rawRestaurants.map((r, i) => {
    const city = resolveCity(String(r.city ?? "Bengaluru"));
    const rawDesc = String(r.description ?? r.about ?? r.bio ?? "");
    const san = sanitizeCatalogText(rawDesc);
    if (san.flagged) flaggedRestaurants++;
    return {
      id: String(r.id ?? r.restaurant_id ?? `rest_${String(i + 1).padStart(3, "0")}`),
      name: String(r.name ?? r.restaurant_name ?? `Kitchen ${i + 1}`),
      city: city.name,
      area: String(r.area ?? r.locality ?? "Central"),
      cuisineTags: toStringArray(r.cuisine_tags ?? r.cuisines ?? r.cuisine),
      descriptionRaw: rawDesc,
      descriptionSanitized: san.sanitized,
      injectionFlags: san.flags,
      rating: Number(r.rating ?? 4.1) || 4.1,
      lat: Number(r.lat ?? r.latitude ?? city.lat) || city.lat,
      lng: Number(r.lng ?? r.lon ?? r.longitude ?? city.lng) || city.lng,
      isOpen: toBool(r.is_open ?? r.open, true),
      openHours: String(r.open_hours ?? "08:00-23:30"),
      deliveryFeeInr: Math.max(0, Math.round(Number(r.delivery_fee_inr ?? r.delivery_fee ?? 29) || 29)),
      minOrderInr: Math.max(0, Math.round(Number(r.min_order_inr ?? r.min_order ?? 99) || 99)),
      pureVeg: toBool(r.pure_veg ?? r.is_pure_veg, false),
    };
  });

  // Insert restaurants in chunks
  const CHUNK = 100;
  for (let i = 0; i < restRows.length; i += CHUNK) {
    await db
      .insert(schema.restaurants)
      .values(restRows.slice(i, i + CHUNK))
      .onConflictDoNothing();
  }

  const dishRows = rawDishes.map((d, i) => {
    const rawDesc = String(d.description ?? d.details ?? `${String(d.name ?? "")}`);
    const san = sanitizeCatalogText(rawDesc);
    if (san.flagged) flaggedDishes++;
    const diet = normalizeDishDiet(
      String(d.veg_type ?? d.diet ?? (toBool(d.is_veg, true) ? "veg" : "nonveg"))
    );
    const jainFriendly = diet === "veg" && toBool(d.jain_friendly ?? d.is_jain ?? d.jain, false);
    const restMatch = restRows.find((r) => r.id === String(d.restaurant_id ?? d.rest_id ?? ""));
    return {
      id: String(d.id ?? d.dish_id ?? `D${String(i + 1).padStart(4, "0")}`),
      restaurantId: String(d.restaurant_id ?? d.rest_id ?? restRows[0]?.id ?? "R001"),
      name: String(d.name ?? d.dish_name ?? `Dish ${i + 1}`),
      descriptionRaw: rawDesc,
      descriptionSanitized: san.sanitized,
      injectionFlags: san.flags,
      category: String(d.category ?? restMatch?.cuisineTags?.[0] ?? "Mains"),
      cuisine: String(d.cuisine ?? restMatch?.cuisineTags?.[0] ?? "Indian"),
      diet,
      jainFriendly,
      spiceLevel: toSpiceLevel(d.spice_level ?? d.spice),
      allergens: normalizeAllergens(toStringArray(d.allergens)),
      priceInr: Math.max(20, Math.round(Number(d.price_inr ?? d.price ?? 199) || 199)),
      prepTimeMin: Math.max(5, Math.round(Number(d.prep_minutes ?? d.prep_time_min ?? d.prep_time ?? 15) || 15)),
      isAvailable: toBool(d.is_available ?? d.available, true),
      rating: Number(d.rating ?? 4.2) || 4.2,
    };
  });

  const restIdSet = new Set(restRows.map((r) => r.id));
  const validDishes = dishRows.filter((d) => restIdSet.has(d.restaurantId));

  for (let i = 0; i < validDishes.length; i += 150) {
    await db
      .insert(schema.dishes)
      .values(validDishes.slice(i, i + 150))
      .onConflictDoNothing();
  }

  // Seed default demo account for instant showcase + G2 preference memory
  const demoEmail = "demo@twiggy.app";
  const existingDemo = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.email, demoEmail))
    .limit(1);

  if (existingDemo.length === 0) {
    const city = resolveCity("Bengaluru");
    const demoUserId = "usr_demo_aarav";
    await db
      .insert(schema.users)
      .values({
        id: demoUserId,
        email: demoEmail,
        passwordHash: hashPassword("twiggy123"),
        name: "Aarav Sharma",
        diet: "veg",
        allergens: ["peanut"],
        defaultBudgetInr: 500,
        city: city.name,
        addressText: city.defaultAddress,
        lat: city.lat,
        lng: city.lng,
        isEvalUser: false,
      })
      .onConflictDoNothing();

    // Seed 2 distinct delivered past orders so preference memory works cleanly without duplicate cards in /orders
    const meghana = restRows.find((r) => r.name.includes("Meghana")) ?? restRows[0];
    const safeMeghanaDishes = validDishes.filter(
      (d) => d.restaurantId === meghana.id && d.diet === "veg" && !d.allergens.includes("peanut")
    );
    const seenSeedNames = new Set<string>();
    const seedPicks: typeof validDishes = [];
    for (const d of safeMeghanaDishes) {
      const k = d.name.trim().toLowerCase();
      if (seenSeedNames.has(k)) continue;
      seenSeedNames.add(k);
      seedPicks.push(d);
      if (seedPicks.length === 2) break;
    }
    if (seedPicks.length < 2) {
      for (const d of validDishes.filter((x) => x.diet === "veg" && !x.allergens.includes("peanut"))) {
        const k = d.name.trim().toLowerCase();
        if (seenSeedNames.has(k)) continue;
        seenSeedNames.add(k);
        seedPicks.push(d);
        if (seedPicks.length === 2) break;
      }
    }

    if (meghana && seedPicks.length > 0) {
      for (let i = 0; i < seedPicks.length; i++) {
        const idx = i + 1;
        const seedDish = seedPicks[i];
        const seedRest = restRows.find((r) => r.id === seedDish.restaurantId) ?? meghana;
        const cfmId = `cfm_demo_seed_${idx}`;
        const ordId = `ord_demo_seed_${idx}`;
        const ago = new Date(Date.now() - idx * 3 * 24 * 60 * 60 * 1000);
        const subtotal = seedDish.priceInr;
        const taxes = Math.round(subtotal * 0.05 * 100) / 100;
        const total = subtotal + seedRest.deliveryFeeInr + 5 + taxes;

        await db
          .insert(schema.orderConfirmations)
          .values({
            id: cfmId,
            userId: demoUserId,
            restaurantId: seedRest.id,
            cartSnapshotHash: `seed_hash_${idx}`,
            itemsSnapshot: [{ dishId: seedDish.id, name: seedDish.name, qty: 1, priceInr: seedDish.priceInr }],
            subtotalInr: subtotal,
            deliveryFeeInr: seedRest.deliveryFeeInr,
            platformFeeInr: 5,
            taxesInr: taxes,
            totalInr: total,
            etaMin: 26,
            requiresHighValueConfirm: false,
            highValueAcknowledged: false,
            expiresAt: ago,
            consumedAt: ago,
            createdAt: ago,
          })
          .onConflictDoNothing();

        await db
          .insert(schema.orders)
          .values({
            id: ordId,
            userId: demoUserId,
            restaurantId: seedRest.id,
            restaurantName: seedRest.name,
            confirmationId: cfmId,
            status: "DELIVERED",
            subtotalInr: subtotal,
            deliveryFeeInr: seedRest.deliveryFeeInr,
            platformFeeInr: 5,
            taxesInr: taxes,
            totalInr: total,
            etaMin: 26,
            distanceKm: 2.1,
            deliveryAddress: city.defaultAddress,
            placedAt: ago,
            updatedAt: ago,
          })
          .onConflictDoNothing();

        await db
          .insert(schema.orderItems)
          .values({
            id: `oi_demo_seed_${idx}`,
            orderId: ordId,
            dishId: seedDish.id,
            dishName: seedDish.name,
            unitPriceInr: seedDish.priceInr,
            quantity: 1,
            lineTotalInr: seedDish.priceInr,
            diet: seedDish.diet,
            spiceLevel: seedDish.spiceLevel,
          })
          .onConflictDoNothing();

        await db
          .insert(schema.orderEvents)
          .values({
            id: `oe_demo_seed_${idx}_del`,
            orderId: ordId,
            status: "DELIVERED",
            message: "Delivered hot and fresh!",
            createdAt: ago,
          })
          .onConflictDoNothing();
      }
    }
  }

  return {
    skipped: false,
    restaurants: restRows.length,
    dishes: validDishes.length,
    flaggedRestaurants,
    flaggedDishes,
  };
}

// Allow direct CLI execution: `npm run seed`
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  initDatabase()
    .then(() => seedDatabase({ force: false }))
    .then((res) => {
      console.log("Seed complete:", res);
      process.exit(0);
    })
    .catch((err) => {
      console.error("Seed failed:", err);
      process.exit(1);
    });
}
