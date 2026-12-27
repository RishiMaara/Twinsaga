import crypto from "node:crypto";
import { and, desc, eq, or } from "drizzle-orm";
import { ErrorCodes, TwiggyError, type UserProfile } from "@twiggy/shared";
import { getDb, schema } from "../db/index.js";

export interface TableBookingSummary {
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
}

function toSummary(row: typeof schema.tableBookings.$inferSelect): TableBookingSummary {
  return {
    id: row.id,
    bookingCode: row.bookingCode,
    restaurantId: row.restaurantId,
    restaurantName: row.restaurantName,
    city: row.city,
    partySize: row.partySize,
    bookingDate: row.bookingDate,
    timeSlot: row.timeSlot,
    discountLabel: row.discountLabel,
    status: row.status,
    specialNote: row.specialNote ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function bookTable(
  user: UserProfile,
  params: {
    restaurantIdOrName: string;
    partySize: number;
    bookingDate?: string;
    timeSlot: string;
    specialNote?: string;
  }
): Promise<TableBookingSummary> {
  const db = getDb();
  const q = params.restaurantIdOrName.trim();
  if (!q) {
    throw new TwiggyError(ErrorCodes.VALIDATION_ERROR, "Please specify a restaurant to book.", 400);
  }
  const partySize = Math.round(Number(params.partySize));
  if (!Number.isFinite(partySize) || partySize < 1 || partySize > 12) {
    throw new TwiggyError(ErrorCodes.VALIDATION_ERROR, "Party size must be between 1 and 12 guests.", 400);
  }
  const timeSlot = params.timeSlot.trim() || "8:00 PM";
  const bookingDate = (params.bookingDate?.trim() || new Date().toISOString().slice(0, 10)).slice(0, 10);

  const allRests = await db.select().from(schema.restaurants);
  const qLow = q.toLowerCase();
  const target =
    allRests.find((r) => r.id.toLowerCase() === qLow) ??
    allRests.find((r) => r.name.toLowerCase() === qLow) ??
    allRests.find((r) => r.city.toLowerCase() === user.city.toLowerCase() && r.name.toLowerCase().includes(qLow)) ??
    allRests.find((r) => r.name.toLowerCase().includes(qLow));

  if (!target) {
    throw new TwiggyError(ErrorCodes.NOT_FOUND, `Restaurant "${q}" not found in Twiggy catalog.`, 404);
  }
  if (!target.isOpen) {
    throw new TwiggyError(
      ErrorCodes.RESTAURANT_CLOSED,
      `${target.name} (${target.id}) is currently closed and not accepting table reservations.`,
      400
    );
  }

  // Prevent double-booking ANY restaurant (same or different) at the same date + time slot!
  const normSlot = timeSlot.toLowerCase().replace(/\s+/g, " ");
  const existing = await db
    .select()
    .from(schema.tableBookings)
    .where(
      and(
        eq(schema.tableBookings.userId, user.id),
        eq(schema.tableBookings.status, "CONFIRMED"),
        eq(schema.tableBookings.bookingDate, bookingDate)
      )
    );
  const clash = existing.find((b) => b.timeSlot.trim().toLowerCase().replace(/\s+/g, " ") === normSlot);
  if (clash) {
    throw new TwiggyError(
      ErrorCodes.VALIDATION_ERROR,
      `You already have a table booked at ${clash.restaurantName} (${clash.bookingCode}) on ${bookingDate} at ${clash.timeSlot}. Cancel it first or pick another time slot.`,
      409
    );
  }

  const bookingCode = `DIN-${1000 + (crypto.randomBytes(2).readUInt16BE(0) % 9000)}`;
  const id = `tb_${crypto.randomBytes(6).toString("hex")}`;
  const [created] = await db
    .insert(schema.tableBookings)
    .values({
      id,
      bookingCode,
      userId: user.id,
      restaurantId: target.id,
      restaurantName: target.name,
      city: target.city,
      partySize,
      bookingDate,
      timeSlot,
      discountLabel: "20% Off Bill Pass",
      status: "CONFIRMED",
      specialNote: params.specialNote?.trim().slice(0, 200) || null,
    })
    .returning();

  return toSummary(created);
}

export async function listTableBookings(user: UserProfile): Promise<TableBookingSummary[]> {
  const db = getDb();
  const rows = await db
    .select()
    .from(schema.tableBookings)
    .where(eq(schema.tableBookings.userId, user.id))
    .orderBy(desc(schema.tableBookings.createdAt))
    .limit(20);
  return rows.map(toSummary);
}

export async function cancelTableBooking(user: UserProfile, idOrCode: string): Promise<TableBookingSummary> {
  const db = getDb();
  const key = idOrCode.trim();
  const rows = await db
    .select()
    .from(schema.tableBookings)
    .where(
      and(
        eq(schema.tableBookings.userId, user.id),
        or(eq(schema.tableBookings.id, key), eq(schema.tableBookings.bookingCode, key.toUpperCase()))
      )
    )
    .limit(1);
  if (rows.length === 0) {
    throw new TwiggyError(ErrorCodes.NOT_FOUND, "Table booking not found.", 404);
  }
  const [updated] = await db
    .update(schema.tableBookings)
    .set({ status: "CANCELLED" })
    .where(and(eq(schema.tableBookings.id, rows[0].id), eq(schema.tableBookings.userId, user.id)))
    .returning();
  return toSummary(updated);
}
