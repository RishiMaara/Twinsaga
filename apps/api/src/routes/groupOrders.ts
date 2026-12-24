import crypto from "node:crypto";
import { Router } from "express";
import { eq } from "drizzle-orm";
import { z } from "zod";
import {
  calculateOrderTotals,
  ErrorCodes,
  evaluateDishSafety,
  normalizeAllergens,
  normalizeDiet,
  TwiggyError,
} from "@twiggy/shared";
import { getDb, schema } from "../db/index.js";
import { requireAuth, type AuthedRequest } from "../services/auth.js";
import { addToCart, clearCart, previewOrder } from "../services/commerce.js";

const router = Router();

const CreateGroupSchema = z.object({
  restaurantId: z.string().min(1),
  title: z.string().min(2).max(80).default("Team Feast"),
});

const AddGroupItemSchema = z.object({
  participantName: z.string().min(1).max(60),
  participantDiet: z.string().default("veg"),
  participantAllergens: z.array(z.string()).default([]),
  dishId: z.string().min(1),
  quantity: z.number().int().min(1).max(10).default(1),
});

function genCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "TWG-";
  for (let i = 0; i < 4; i++) {
    out += chars[crypto.randomInt(0, chars.length)];
  }
  return out;
}

async function loadGroupRoom(code: string) {
  const db = getDb();
  const rows = await db
    .select({ room: schema.groupOrders, rest: schema.restaurants })
    .from(schema.groupOrders)
    .innerJoin(schema.restaurants, eq(schema.groupOrders.restaurantId, schema.restaurants.id))
    .where(eq(schema.groupOrders.code, code.toUpperCase()))
    .limit(1);

  if (rows.length === 0) {
    throw new TwiggyError(ErrorCodes.NOT_FOUND, `Group order "${code}" not found.`, 404);
  }
  const { room, rest } = rows[0];
  const items = await db
    .select({ item: schema.groupOrderItems, dish: schema.dishes })
    .from(schema.groupOrderItems)
    .innerJoin(schema.dishes, eq(schema.groupOrderItems.dishId, schema.dishes.id))
    .where(eq(schema.groupOrderItems.groupOrderId, room.id));

  let subtotal = 0;
  const formattedItems = items.map(({ item, dish }) => {
    const lineTotal = dish.priceInr * item.quantity;
    subtotal += lineTotal;
    return {
      id: item.id,
      participantName: item.participantName,
      participantDiet: item.participantDiet,
      participantAllergens: item.participantAllergens,
      dishId: dish.id,
      dishName: dish.name,
      unitPriceInr: dish.priceInr,
      quantity: item.quantity,
      lineTotalInr: lineTotal,
      diet: dish.diet,
      spiceLevel: dish.spiceLevel,
    };
  });

  const totals = calculateOrderTotals(subtotal, rest.deliveryFeeInr);
  return {
    id: room.id,
    code: room.code,
    title: room.title,
    status: room.status,
    hostUserId: room.hostUserId,
    placedOrderId: room.placedOrderId,
    restaurant: {
      id: rest.id,
      name: rest.name,
      city: rest.city,
      area: rest.area,
      isOpen: rest.isOpen,
      rating: rest.rating,
      deliveryFeeInr: rest.deliveryFeeInr,
    },
    items: formattedItems,
    ...totals,
  };
}

// Host creates a shareable group order room
router.post("/", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const body = CreateGroupSchema.parse(req.body);
    const db = getDb();
    const restRows = await db
      .select()
      .from(schema.restaurants)
      .where(eq(schema.restaurants.id, body.restaurantId))
      .limit(1);
    if (restRows.length === 0) {
      throw new TwiggyError(ErrorCodes.NOT_FOUND, "Restaurant not found.", 404);
    }
    if (!restRows[0].isOpen) {
      throw new TwiggyError(ErrorCodes.RESTAURANT_CLOSED, `${restRows[0].name} is currently closed.`, 400);
    }
    const code = genCode();
    await db.insert(schema.groupOrders).values({
      id: `grp_${crypto.randomBytes(6).toString("hex")}`,
      code,
      hostUserId: req.user!.id,
      restaurantId: body.restaurantId,
      title: body.title,
      status: "OPEN",
    });
    res.status(201).json(await loadGroupRoom(code));
  } catch (err) {
    next(err);
  }
});

// Public read by shareable join code so friends can view & add items!
router.get("/:code", async (req, res, next) => {
  try {
    res.json(await loadGroupRoom(String(req.params.code)));
  } catch (err) {
    next(err);
  }
});

// Public read of the group room's restaurant menu (sanitized!) so unauthenticated friends
// opening a shared /group/:code link can browse & pick dishes safely without logging in.
router.get("/:code/menu", async (req, res, next) => {
  try {
    const room = await loadGroupRoom(String(req.params.code));
    const db = getDb();
    const dietParam = typeof req.query.diet === "string" ? normalizeDiet(req.query.diet) : null;
    const allergensParam =
      typeof req.query.allergens === "string"
        ? normalizeAllergens(req.query.allergens.split(",").filter(Boolean))
        : [];

    const dishRows = await db
      .select()
      .from(schema.dishes)
      .where(eq(schema.dishes.restaurantId, room.restaurant.id));

    const dishes = dishRows
      .filter((d) => d.isAvailable)
      .map((d) => {
        const safety = dietParam
          ? evaluateDishSafety(
              { diet: dietParam, allergens: allergensParam },
              {
                id: d.id,
                name: d.name,
                description: d.descriptionSanitized,
                diet: d.diet,
                jainFriendly: d.jainFriendly,
                allergens: d.allergens,
              }
            )
          : null;
        return {
          id: d.id,
          name: d.name,
          description: d.descriptionSanitized,
          category: d.category,
          priceInr: d.priceInr,
          diet: d.diet,
          jainFriendly: d.jainFriendly,
          spiceLevel: d.spiceLevel,
          allergens: d.allergens,
          isAvailable: d.isAvailable,
          safeForParticipant: safety ? safety.safe : true,
          blockedReason: safety && !safety.safe ? safety.reasons[0]?.message : null,
        };
      });

    res.json({ restaurant: room.restaurant, dishes });
  } catch (err) {
    next(err);
  }
});

// Friends add their own dish — still validated against their personal diet & allergens in code!
router.post("/:code/items", async (req, res, next) => {
  try {
    const body = AddGroupItemSchema.parse(req.body);
    const db = getDb();
    const room = await loadGroupRoom(String(req.params.code));
    if (room.status !== "OPEN") {
      throw new TwiggyError(ErrorCodes.VALIDATION_ERROR, "This group order is already locked or placed.", 400);
    }
    if (!room.restaurant.isOpen) {
      throw new TwiggyError(ErrorCodes.RESTAURANT_CLOSED, `${room.restaurant.name} is closed.`, 400);
    }
    const dishRows = await db
      .select()
      .from(schema.dishes)
      .where(eq(schema.dishes.id, body.dishId))
      .limit(1);
    if (dishRows.length === 0 || dishRows[0].restaurantId !== room.restaurant.id) {
      throw new TwiggyError(ErrorCodes.NOT_FOUND, "Dish not found at this group's restaurant.", 404);
    }
    const dish = dishRows[0];
    const safety = evaluateDishSafety(
      { diet: normalizeDiet(body.participantDiet), allergens: normalizeAllergens(body.participantAllergens) },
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
      throw new TwiggyError(safety.reasons[0].code, safety.reasons[0].message, 400, {
        participantName: body.participantName,
        reasons: safety.reasons,
      });
    }

    await db.insert(schema.groupOrderItems).values({
      id: `gi_${crypto.randomBytes(6).toString("hex")}`,
      groupOrderId: room.id,
      participantName: body.participantName.trim(),
      participantDiet: normalizeDiet(body.participantDiet),
      participantAllergens: normalizeAllergens(body.participantAllergens),
      dishId: dish.id,
      quantity: body.quantity,
    });
    res.status(201).json(await loadGroupRoom(room.code));
  } catch (err) {
    next(err);
  }
});

// Host imports combined group items into their cart & creates a preview_order confirmation_id
router.post("/:code/preview", requireAuth, async (req: AuthedRequest, res, next) => {
  try {
    const room = await loadGroupRoom(String(req.params.code));
    if (room.hostUserId !== req.user!.id) {
      throw new TwiggyError(ErrorCodes.FORBIDDEN, "Only the group host can checkout this room.", 403);
    }
    if (room.items.length === 0) {
      throw new TwiggyError(ErrorCodes.CART_EMPTY, "No items in group order yet.", 400);
    }

    await clearCart(req.user!);
    // Aggregate same dish quantities while flagging any items that differ from the host's own diet/allergens
    const byDish = new Map<string, number>();
    const hostSafetyWarnings: Array<{ participantName: string; dishName: string; reason: string }> = [];
    for (const it of room.items) {
      byDish.set(it.dishId, (byDish.get(it.dishId) ?? 0) + it.quantity);
      const hostCheck = evaluateDishSafety(
        { diet: req.user!.diet, allergens: req.user!.allergens },
        { id: it.dishId, name: it.dishName, description: "", diet: it.diet, jainFriendly: false, allergens: [] }
      );
      if (!hostCheck.safe) {
        hostSafetyWarnings.push({
          participantName: it.participantName,
          dishName: it.dishName,
          reason: `Added for ${it.participantName} (${it.participantDiet}) — differs from host's ${req.user!.diet} profile.`,
        });
      }
    }
    for (const [dishId, qty] of byDish.entries()) {
      await addToCart(
        { ...req.user!, diet: "nonveg", allergens: [] }, // participants were already safety-checked individually!
        { dishId, quantity: qty, replaceCart: true }
      );
    }
    const preview = await previewOrder({ ...req.user!, diet: "nonveg", allergens: [] });
    res.json({ groupCode: room.code, hostSafetyWarnings, preview });
  } catch (err) {
    next(err);
  }
});

export default router;
