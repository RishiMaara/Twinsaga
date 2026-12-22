import { resolveCity, type EtaBreakdown } from "./types.js";

const EARTH_RADIUS_KM = 6371;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const rawKm = EARTH_RADIUS_KM * c;
  // Road network circuity factor (~1.25x straight-line distance in Indian metros)
  return Math.round(rawKm * 1.25 * 100) / 100;
}

export function calculateEta(params: {
  userLat: number;
  userLng: number;
  restaurantLat: number;
  restaurantLng: number;
  prepTimeMin: number;
  city?: string | null;
}): EtaBreakdown {
  const cityCfg = resolveCity(params.city);
  const distanceKm = haversineDistanceKm(
    params.userLat,
    params.userLng,
    params.restaurantLat,
    params.restaurantLng
  );
  const clampedDistance = Math.max(0.4, distanceKm);
  const travelTimeMin = Math.max(
    6,
    Math.ceil(clampedDistance * cityCfg.minPerKm + cityCfg.pickupBufferMin)
  );
  const prepTimeMin = Math.max(5, Math.ceil(params.prepTimeMin));
  return {
    distanceKm,
    travelTimeMin,
    prepTimeMin,
    etaMin: prepTimeMin + travelTimeMin,
  };
}

export function calculateOrderTotals(subtotalInr: number, deliveryFeeInr: number) {
  const subtotal = Math.round(subtotalInr * 100) / 100;
  const deliveryFee = subtotal > 0 ? Math.round(deliveryFeeInr * 100) / 100 : 0;
  const platformFee = subtotal > 0 ? 5 : 0;
  const taxes = Math.round(subtotal * 0.05 * 100) / 100; // 5% GST on food
  const total = Math.round((subtotal + deliveryFee + platformFee + taxes) * 100) / 100;
  return { subtotal, deliveryFee, platformFee, taxes, total };
}
