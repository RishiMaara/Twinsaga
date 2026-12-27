import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ArrowUpDown, CalendarClock, Check, ChevronDown, Clock, Eye, EyeOff, Flame, IndianRupee, Lock, Plus, Search, ShieldAlert, ShieldCheck, Sparkles, Star, UtensilsCrossed, X, Zap } from "lucide-react";
import { api } from "../api";
import { FoodImage, getDishImageUrl, getDishVariantInfo, getRestaurantImageUrl } from "../lib/foodImages";
import { playAvatarSound, playBudgetTierSound, playSound } from "../lib/sounds";
import { GenieMascot, pickVariedLine, triggerGenieReaction } from "./GenieMascot";
import type { CartState, UserProfile } from "../types";

const DISH_TIERS = ["Classic", "Deluxe", "Chef's Pick", "Royal Cut"] as const;

const DESSERT_NAME_RE =
  /\b(dessert|desserts|rasmalai|custard|gulab|jamun|halwa|kheer|ice\s*cream|brownie|cake|pastry|sweet|mithai|ladoo|laddu|jalebi|barfi|payasam|pudding|mousse|tiramisu|donut|cookie|waffle|pancake)\b/i;

function isDessertDish(name: string, category?: string): boolean {
  return DESSERT_NAME_RE.test(`${name} ${category ?? ""}`);
}

function buildAppetizingTagline(d: {
  name: string;
  category?: string;
  spiceLevel: number;
  jainFriendly?: boolean;
}): string {
  const n = d.name.toLowerCase();
  const c = (d.category || "").toLowerCase();
  if (isDessertDish(n, c)) return "Freshly finished sweet indulgence, packed with care.";
  if (n.includes("dosa")) return "Crisp golden roast, served hot with fresh chutneys.";
  if (n.includes("idli")) return "Steamed pillowy-soft & paired with warm sambar.";
  if (n.includes("upma") || n.includes("pongal")) return "Comforting roasted grains tempered with aromatic ghee.";
  if (n.includes("biryani")) return d.spiceLevel >= 4 ? "Slow-dum fragrant layers with fiery house masala." : "Slow-dum aromatic rice layered with tender spices.";
  if (n.includes("crab") || n.includes("prawn") || n.includes("fish") || c.includes("seafood")) return "Coastal-spiced catch cooked fresh to order.";
  if (n.includes("paneer")) return d.spiceLevel >= 3 ? "Char-seared soft paneer tossed in bold masala." : "Creamy, soft paneer simmered in rich house gravy.";
  if (n.includes("manchurian") || n.includes("noodle") || n.includes("fried rice") || n.includes("chilli") || c.includes("chinese")) return "Wok-tossed smoky crunch with zesty Indo-Chinese glaze.";
  if (n.includes("puri") || n.includes("bhaji") || n.includes("chaat") || n.includes("samosa") || c.includes("street")) return "Tangy, crunchy street-style favorite packed fresh.";
  if (n.includes("thali")) return "Balanced platter of house curries, bread & sides.";
  if (n.includes("salad") || n.includes("bowl") || c.includes("healthy")) return "Fresh, crisp greens tossed in zingy house dressing.";
  if (n.includes("paratha") || n.includes("chole") || n.includes("naan") || n.includes("roti")) return "Warm, flaky comfort paired with rich slow-cooked masala.";
  if (d.jainFriendly) return "Clean, sattvik preparation with zero onion or garlic.";
  if (d.spiceLevel >= 4) return "Bold fiery spices balanced with fresh aromatic herbs.";
  if (d.spiceLevel >= 2) return "Warmly spiced house favorite cooked fresh to order.";
  return "Freshly prepared kitchen classic ready to enjoy.";
}

const SORT_OPTIONS: Array<{
  id: "relevance" | "eta" | "rating" | "price";
  label: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
  mood: "greeting" | "delivery" | "celebrate" | "money";
  lines: string[];
}> = [
  {
    id: "relevance",
    label: "Best Match",
    desc: "Tailored to your tastes",
    icon: Sparkles,
    mood: "greeting",
    lines: ["Sorted by best match for you!", "Showing your top tailored picks!", "Magic relevance sort ON!"],
  },
  {
    id: "eta",
    label: "Fastest ETA",
    desc: "Arrives soonest",
    icon: Clock,
    mood: "delivery",
    lines: ["Zoom! Fastest kitchens up top!", "Hungry now? Quickest delivery first!", "Speed mode engaged!"],
  },
  {
    id: "rating",
    label: "Top Rated",
    desc: "Crowd favorites first",
    icon: Star,
    mood: "celebrate",
    lines: ["Only the tastiest legends first!", "Highest-rated stars coming right up!", "Top-rated kitchens front and center!"],
  },
  {
    id: "price",
    label: "Lowest Price",
    desc: "Best wallet deals",
    icon: IndianRupee,
    mood: "money",
    lines: ["Wallet-happy deals right up top!", "Smart saver mode: cheapest first!", "Maximum yum, minimum rupees!"],
  },
];

const ADD_LINES = [
  (d: string) => `Ooh, great taste! Tossed ${d} into your bag!`,
  (d: string) => `Chef's kiss! ${d} is locked and safe in your bag.`,
  (d: string) => `Yum! ${d} just jumped into your bag!`,
  (d: string) => `Banger pick — ${d} added! Need something spicy with it?`,
  (d: string) => `Added ${d}! My mouth is already watering.`,
  (d: string) => `Boom! ${d} is safely in your bag!`,
];

const BLOCK_LINES = [
  (d: string) => `Whoa! Stopped ${d} at the door to keep you safe!`,
  (d: string) => `Not today! ${d} breaks your safety rules — blocked!`,
  (d: string) => `Shields up! Kept ${d} out of your bag.`,
  (d: string) => `Saved you a tummy ache — ${d} was blocked automatically!`,
];

const CUISINES = ["All", "South Indian", "North Indian", "Biryani", "Chinese", "Street Food", "Healthy", "Desserts", "Seafood"];

// Official twiggy_genie_v1 dataset city availability (exact dataset IDs & cuisines preserved untouched!)
const CUISINE_CITY_COVERAGE: Record<string, string[]> = {
  "South Indian": ["Bengaluru", "Mumbai", "Hyderabad", "Pune", "Chennai"],
  "North Indian": ["Bengaluru", "Delhi", "Pune", "Chennai"],
  Biryani: ["Mumbai", "Hyderabad", "Chennai"],
  Chinese: ["Bengaluru", "Mumbai", "Delhi", "Pune", "Chennai"],
  "Street Food": ["Bengaluru", "Mumbai", "Delhi", "Pune"],
  Healthy: ["Mumbai", "Delhi", "Hyderabad", "Chennai"],
  Desserts: ["Bengaluru", "Delhi", "Pune"],
  Seafood: ["Mumbai", "Delhi", "Hyderabad", "Chennai"],
};

const CUISINE_SEARCH_KEYWORDS = [
  "south indian",
  "north indian",
  "biryani",
  "chinese",
  "street food",
  "healthy",
  "dessert",
  "desserts",
  "seafood",
];

const CUISINE_THEMES: Record<
  string,
  {
    icon: string;
    particles: string[];
    activeClass: string;
    iconClass?: string;
    tagline: string;
    mood: "greeting" | "spicy" | "delicious" | "celebrate" | "cooking";
  }
> = {
  All: {
    icon: "✨",
    particles: ["✨", "🍽️", "🌟", "🎉", "✨"],
    activeClass: "bg-orange-500 text-white border-orange-500 shadow-md shadow-orange-500/30",
    tagline: "Showing every safe kitchen nearby!",
    mood: "greeting",
  },
  "South Indian": {
    icon: "🌿",
    particles: ["🌿", "🍃", "🥥", "🌿", "🍃"],
    activeClass: "bg-gradient-to-r from-emerald-700 via-green-600 to-lime-600 text-white border-emerald-500 shadow-md shadow-emerald-600/35",
    iconClass: "leaf-sway",
    tagline: "Fresh banana-leaf vibes & crispy dosas!",
    mood: "delicious",
  },
  "North Indian": {
    icon: "🍛",
    particles: ["🍛", "🫓", "🧈", "✨", "🥘"],
    activeClass: "bg-gradient-to-r from-amber-600 via-orange-600 to-red-600 text-white border-amber-500 shadow-md shadow-amber-600/35",
    tagline: "Royal tandoor, butter naan & rich curries!",
    mood: "cooking",
  },
  Biryani: {
    icon: "🍲",
    particles: ["🍚", "🔥", "✨", "🌿", "🍲"],
    activeClass: "bg-gradient-to-r from-yellow-600 via-amber-600 to-orange-700 text-white border-amber-400 shadow-md shadow-amber-500/40",
    tagline: "Dum-cooked saffron aroma rising hot!",
    mood: "celebrate",
  },
  Chinese: {
    icon: "🍜",
    particles: ["🍜", "🥢", "🔥", "🥟", "✨"],
    activeClass: "bg-gradient-to-r from-red-600 via-rose-600 to-orange-500 text-white border-red-400 shadow-md shadow-red-500/35",
    tagline: "High-flame wok toss incoming!",
    mood: "spicy",
  },
  "Street Food": {
    icon: "🥙",
    particles: ["🌶️", "🍋", "🥙", "✨", "💥"],
    activeClass: "bg-gradient-to-r from-fuchsia-600 via-pink-600 to-orange-500 text-white border-pink-400 shadow-md shadow-pink-500/35",
    tagline: "Crunchy, tangy, spicy chaat party!",
    mood: "celebrate",
  },
  Healthy: {
    icon: "🥗",
    particles: ["🥬", "🥗", "💧", "🌱", "🍃"],
    activeClass: "bg-gradient-to-r from-emerald-600 via-teal-600 to-green-500 text-white border-emerald-400 shadow-md shadow-emerald-500/30",
    iconClass: "leaf-sway",
    tagline: "Crisp garden-fresh & feel-good bowls!",
    mood: "greeting",
  },
  Desserts: {
    icon: "🍰",
    particles: ["🍰", "🍨", "🍓", "💖", "✨"],
    activeClass: "bg-gradient-to-r from-pink-500 via-rose-500 to-amber-500 text-white border-pink-400 shadow-md shadow-pink-500/35",
    tagline: "Sweet tooth mode unlocked!",
    mood: "delicious",
  },
  Seafood: {
    icon: "🌊",
    particles: ["🌊", "🐟", "🦐", "🫧", "🌊"],
    activeClass: "bg-gradient-to-r from-cyan-600 via-sky-600 to-blue-600 text-white border-cyan-400 shadow-md shadow-cyan-500/35",
    iconClass: "wave-bob",
    tagline: "Coastal catch fresh off the wave!",
    mood: "greeting",
  },
};

const CITY_IMAGE_MAP: Record<string, { src: string; pos: string }> = {
  Bengaluru: { src: "/images/city_bengaluru.jpg", pos: "object-[center_38%]" },
  Mumbai: { src: "/images/city_mumbai.jpg", pos: "object-[center_58%]" },
  Delhi: { src: "/images/city_delhi.jpg", pos: "object-[center_38%]" },
  Hyderabad: { src: "/images/city_hyderabad.jpg", pos: "object-[center_30%]" },
  Chennai: { src: "/images/city_chennai.jpg", pos: "object-[center_44%]" },
  Pune: { src: "/images/city_pune.jpg", pos: "object-[center_34%]" },
};

const CITY_TAGLINES: Record<string, string[]> = {
  Chennai: [
    "Marina waves & hot crisp dosas waiting!",
    "Filter kaapi vibes meet live safety guards!",
    "From Mylapore flavors to sizzling biryani!",
  ],
  Bengaluru: [
    "Garden City cravings, zero allergy guesswork!",
    "Indiranagar bites & cozy cafe picks live!",
    "Crispy dosas to fiery bowls — checked in code!",
  ],
  Mumbai: [
    "Arabian Sea breeze & spicy street food energy!",
    "Bandra bites guarded live for your profile!",
    "From vada pav dreams to late-night feasts!",
  ],
  Delhi: [
    "Royal flavors & tangy chaat near India Gate!",
    "Old-world spice, modern safety verification!",
    "Piping hot parathas & kebabs checked live!",
  ],
  Hyderabad: [
    "Charminar-worthy dum biryani aroma rising!",
    "Bold spices, royal feasts & allergen shields!",
    "Pearl City kitchens filtered just for you!",
  ],
  Pune: [
    "Misty Sahyadri vibes & cozy Maharashtrian eats!",
    "Koregaon Park picks checked live for safety!",
    "From spicy misal energy to healthy bowls!",
  ],
};

function resolveExploreTheme(
  cuisine: string,
  query: string,
  spicyOnly: boolean,
  under300: boolean
): { id: string; badge: string | null; badgeClass: string } {
  const c = cuisine.toLowerCase();
  const q = query.trim().toLowerCase();
  const pick = (id: string, badge: string, badgeClass: string) => ({ id, badge, badgeClass });

  if (c === "south indian") return pick("south-indian", "🌿 Banana-Leaf Theme", "bg-emerald-600 text-white");
  if (c === "north indian") return pick("north-indian", "🍛 Royal Tandoor Theme", "bg-amber-600 text-white");
  if (c === "biryani") return pick("biryani", "🍲 Dum Biryani Theme", "bg-yellow-600 text-white");
  if (c === "chinese") return pick("chinese", "🍜 Wok Flame Theme", "bg-red-600 text-white");
  if (c === "street food") return pick("street-food", "🥙 Chaat Street Theme", "bg-fuchsia-600 text-white");
  if (c === "healthy") return pick("healthy", "🥗 Fresh Garden Theme", "bg-teal-600 text-white");
  if (c === "desserts") return pick("desserts", "🍰 Sweet Boutique Theme", "bg-pink-600 text-white");
  if (c === "seafood") return pick("seafood", "🌊 Coastal Wave Theme", "bg-sky-600 text-white");

  // Auto-theme for primary search keywords!
  if (/\b(dosa|idli|vada|sambar|uttapam|pongal|appam|upma|south|chettinad|rasam)\b/.test(q)) {
    return pick("south-indian", "🌿 Banana-Leaf Theme", "bg-emerald-600 text-white");
  }
  if (/\b(biryani|dum|pulao|hyderabadi)\b/.test(q)) {
    return pick("biryani", "🍲 Dum Biryani Theme", "bg-yellow-600 text-white");
  }
  if (/\b(noodles|hakka|manchurian|momos|fried rice|chinese|schezwan|chowmein|wok)\b/.test(q)) {
    return pick("chinese", "🍜 Wok Flame Theme", "bg-red-600 text-white");
  }
  if (/\b(paneer|naan|roti|butter|tikka|paratha|north|dal|chole|rajma|tandoor|kulcha|thali)\b/.test(q)) {
    return pick("north-indian", "🍛 Royal Tandoor Theme", "bg-amber-600 text-white");
  }
  if (/\b(chaat|puri|bhaji|pav|samosa|kachori|street|bhel|sev)\b/.test(q)) {
    return pick("street-food", "🥙 Chaat Street Theme", "bg-fuchsia-600 text-white");
  }
  if (/\b(salad|sprouts?|healthy|bowl|oats|smoothie|soup|quinoa|fit)\b/.test(q)) {
    return pick("healthy", "🥗 Fresh Garden Theme", "bg-teal-600 text-white");
  }
  if (/\b(dessert|sweet|gulab|rasmalai|custard|kheer|cake|ice cream|halwa|brownie|payasam)\b/.test(q)) {
    return pick("desserts", "🍰 Sweet Boutique Theme", "bg-pink-600 text-white");
  }
  if (/\b(fish|prawn|crab|seafood|surmai|pomfret|coastal|shrimp|salmon)\b/.test(q)) {
    return pick("seafood", "🌊 Coastal Wave Theme", "bg-sky-600 text-white");
  }
  if (/\b(spicy|fiery|chilli|chili|mirchi|hot|peri|kolhapuri)\b/.test(q) || spicyOnly) {
    return pick("spicy", "🔥 Spicy Fire Theme", "bg-orange-600 text-white");
  }
  if (under300) return pick("budget", "💰 Saver Deals Theme", "bg-amber-500 text-white");
  return { id: "all", badge: null, badgeClass: "" };
}

function getAddBurstMeta(dish: MenuDish): {
  label: string;
  mood: "celebrate" | "delicious" | "spicy";
  badgeClass: string;
} {
  const n = dish.name.toLowerCase();
  if (/\bspecial\b/.test(n)) {
    return {
      label: "+1 Chef's Special",
      mood: "celebrate",
      badgeClass: "border-amber-400 bg-amber-50 text-amber-800",
    };
  }
  if (/\bcombo\b/.test(n)) {
    return {
      label: "+1 Value Combo",
      mood: "celebrate",
      badgeClass: "border-violet-400 bg-violet-50 text-violet-800",
    };
  }
  if (/\blarge\b/.test(n)) {
    return {
      label: "+1 Feast Size",
      mood: "delicious",
      badgeClass: "border-orange-400 bg-orange-50 text-orange-800",
    };
  }
  if (/\bregular\b/.test(n)) {
    return {
      label: "+1 Classic",
      mood: "delicious",
      badgeClass: "border-emerald-400 bg-emerald-50 text-emerald-800",
    };
  }
  if (isDessertDish(dish.name, dish.category)) {
    return {
      label: "+1 Sweet Treat",
      mood: "delicious",
      badgeClass: "border-pink-400 bg-pink-50 text-pink-800",
    };
  }
  if (dish.spiceLevel >= 3) {
    return {
      label: "+1 Fiery Pick",
      mood: "spicy",
      badgeClass: "border-red-400 bg-red-50 text-red-700",
    };
  }
  return {
    label: "+1 Tasty Pick",
    mood: "delicious",
    badgeClass: "border-orange-300 bg-white text-orange-700",
  };
}

function formatFriendlyBlockReason(dish: MenuDish): string {
  const first = dish.blockedReasons[0];
  if (!first) return "Not safe for your profile";
  const msg = first.message ?? "";
  if (first.code === "ALLERGEN_VIOLATION") {
    const match = msg.match(/contains\s+([a-z_\s]+?)(?:\s*\(|$|\.|,)/i);
    if (match?.[1]) {
      const cleaned = match[1].replace(/_/g, " ").trim();
      return `Contains ${cleaned}`;
    }
    if (dish.allergens.length > 0) {
      return `Contains ${dish.allergens[0].replace(/_/g, " ")}`;
    }
    return "Has an allergen you blocked";
  }
  if (first.code === "DIET_VIOLATION") {
    if (/jain/i.test(msg)) return "Not Jain-friendly";
    if (/non[- ]?veg/i.test(msg)) return "Contains meat or fish";
    if (/egg/i.test(msg)) return "Contains egg";
    return "Doesn't match your diet";
  }
  if (first.code === "RESTAURANT_CLOSED") return "Kitchen is closed";
  if (first.code === "DISH_UNAVAILABLE") return "Currently sold out";
  return msg.length > 0 && msg.length <= 34 ? msg : "Allergen warning";
}

interface RestCard {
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
  topDishes?: Array<{
    dishId?: string;
    name: string;
    priceInr?: number;
    diet?: string;
    jainFriendly?: boolean;
    spiceLevel?: number;
    allergens?: string[];
    prepTimeMin?: number;
    etaMin?: number;
    rating?: number;
  }>;
  securityFlags: string[];
}

interface MenuDish {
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
}

// Module-level caches survive tab switches so Explore feels instant (<5ms) on repeat visits,
// search, cuisine, price, sort, and menu opens. Keyed by user safety profile so changing
// diet/allergens/city immediately invalidates stale safety badges.
const restListCache = new Map<string, RestCard[]>();
const restListInflight = new Map<string, Promise<RestCard[]>>();
const menuDishesCache = new Map<string, MenuDish[]>();
const menuInflight = new Map<string, Promise<MenuDish[]>>();

export function getExploreProfileKey(user: UserProfile): string {
  return `${user.id}|${user.city}|${user.diet}|${[...user.allergens].sort().join(",")}`;
}

export function clearExploreCache(): void {
  restListCache.clear();
  restListInflight.clear();
  menuDishesCache.clear();
  menuInflight.clear();
}

export function getCachedExploreRestaurants(user: UserProfile): RestCard[] {
  return restListCache.get(`${getExploreProfileKey(user)}|spicy=0`) ?? [];
}

/** Background warm-up so even the VERY FIRST click on Explore opens in 0ms. */
export function prefetchExploreCatalog(user: UserProfile): void {
  const key = `${getExploreProfileKey(user)}|spicy=0`;
  if (restListCache.has(key) || restListInflight.has(key)) return;
  const p = api
    .listRestaurants(user.city, { limit: 25 })
    .then((res) => {
      restListCache.set(key, res.restaurants);
      return res.restaurants;
    })
    .finally(() => restListInflight.delete(key));
  restListInflight.set(key, p);
}

export const ExplorePage: React.FC<{
  user: UserProfile;
  currentCartRestaurantId?: string | null;
  currentCartRestaurantName?: string | null;
  onCartChanged: (cart: CartState) => void;
  initialRestaurantId?: string | null;
  onInitialRestaurantHandled?: () => void;
}> = ({
  user,
  currentCartRestaurantId,
  currentCartRestaurantName,
  onCartChanged,
  initialRestaurantId,
  onInitialRestaurantHandled,
}) => {
  const profileKey = getExploreProfileKey(user);
  const [query, setQuery] = useState("");
  const [cuisine, setCuisine] = useState("All");
  const [under300, setUnder300] = useState(false);
  const [spicyOnly, setSpicyOnly] = useState(false);
  const [boltOnly, setBoltOnly] = useState(false);
  const [dineoutTarget, setDineoutTarget] = useState<{ id: string; name: string; area: string } | null>(null);
  const [dineGuests, setDineGuests] = useState(2);
  const [dineDate, setDineDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [dineSlot, setDineSlot] = useState("8:00 PM");
  const [dineNote, setDineNote] = useState("");
  const [dineBusy, setDineBusy] = useState(false);
  const [dineError, setDineError] = useState<string | null>(null);
  const [myBookings, setMyBookings] = useState<Array<{ id: string; bookingCode: string; restaurantName: string; bookingDate: string; timeSlot: string; status: string }>>([]);
  const [dineConfirmed, setDineConfirmed] = useState<{ bookingCode: string; restaurantName: string; partySize: number; timeSlot: string; bookingDate: string; discountLabel: string } | null>(null);

  useEffect(() => {
    if (!dineoutTarget) return;
    setDineError(null);
    api
      .getDineoutBookings()
      .then((res) => setMyBookings(res.bookings.filter((b) => b.status === "CONFIRMED")))
      .catch(() => {});
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDineoutTarget(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dineoutTarget]);

  const submitDineoutBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dineoutTarget || dineBusy) return;
    setDineError(null);
    setDineBusy(true);
    try {
      const res = await api.bookTable({
        restaurantIdOrName: dineoutTarget.id,
        partySize: dineGuests,
        bookingDate: dineDate,
        timeSlot: dineSlot,
        specialNote: dineNote.trim() || undefined,
      });
      setDineConfirmed(res.booking);
      setMyBookings((prev) => [res.booking, ...prev]);
      triggerGenieReaction(`Table booked! Pass ${res.booking.bookingCode} • 20% Off!`, "celebrate", "order");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not book table.";
      setDineError(msg);
      triggerGenieReaction(msg, "alarm");
    } finally {
      setDineBusy(false);
    }
  };
  const [sortBy, setSortBy] = useState<"relevance" | "eta" | "rating" | "price">("relevance");
  const [sortOpen, setSortOpen] = useState(false);
  const [sortSpinKey, setSortSpinKey] = useState(0);
  const [addingQuickDishId, setAddingQuickDishId] = useState<string | null>(null);
  const sortRef = useRef<HTMLDivElement | null>(null);
  const [burstMap, setBurstMap] = useState<
    Record<string, { key: number; label: string; mood: "celebrate" | "delicious" | "spicy"; badgeClass: string }>
  >({});
  const burstTimersRef = useRef<Record<string, number>>({});
  const [cuisineBurst, setCuisineBurst] = useState<{ id: string; key: number } | null>(null);
  const [coinBurstKey, setCoinBurstKey] = useState(0);
  const [searchPlaceholderIdx, setSearchPlaceholderIdx] = useState(0);
  const [heroTagIdx, setHeroTagIdx] = useState(0);

  const heroTaglines = useMemo(() => {
    const dietLabel =
      user.diet === "jain" ? "JAIN" : user.diet === "veg" ? "VEG" : user.diet === "eggetarian" ? "EGGETARIAN" : "NON-VEG";
    return [
      `Filtered live for your ${dietLabel} profile${user.allergens.length ? ` • No ${user.allergens.join(", ")}` : ""}`,
      ...(CITY_TAGLINES[user.city] ?? [`Fresh ${user.city} kitchens verified live for you!`]),
    ];
  }, [user.city, user.diet, user.allergens]);

  useEffect(() => {
    setHeroTagIdx(0);
    const t = window.setInterval(() => {
      setHeroTagIdx((i) => (i + 1) % heroTaglines.length);
    }, 3600);
    return () => window.clearInterval(t);
  }, [heroTaglines.length, user.city]);

  const searchSuggestions = useMemo(
    () => [
      { label: `Search "Masala Dosa" in ${user.city}... (Tab)`, query: "Masala Dosa" },
      { label: `Craving sizzling Biryani? (Tab)`, query: "Biryani" },
      { label: `Try "Idli Dosa" for tiffin... (Tab)`, query: "Idli Dosa" },
      { label: user.diet === "jain" ? `Find "Paneer" Jain dishes... (Tab)` : `Try "Crab Masala" or "Chaat"... (Tab)`, query: user.diet === "jain" ? "Paneer" : "Crab Masala" },
      { label: `Search "Paneer Butter Masala"... (Tab)`, query: "Paneer" },
    ],
    [user.city, user.diet]
  );

  useEffect(() => {
    if (query.trim().length > 0) return;
    const t = window.setInterval(() => {
      setSearchPlaceholderIdx((i) => (i + 1) % searchSuggestions.length);
    }, 3200);
    return () => window.clearInterval(t);
  }, [query, searchSuggestions.length]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (sortRef.current && !sortRef.current.contains(e.target as Node)) setSortOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);
  const listCacheKey = `${profileKey}|spicy=${spicyOnly ? 1 : 0}`;
  const [baseRestaurants, setBaseRestaurants] = useState<RestCard[]>(
    () => restListCache.get(listCacheKey) ?? []
  );
  const [loading, setLoading] = useState(() => !restListCache.has(listCacheKey));

  const [selectedRest, setSelectedRest] = useState<RestCard | null>(null);
  const [menuDishes, setMenuDishes] = useState<MenuDish[]>([]);
  const [menuLoading, setMenuLoading] = useState(false);
  const [safeOnly, setSafeOnly] = useState(false);
  const showToast = (_msg: string, _kind: "ok" | "err" = "ok") => {
    // Side floating GenieReactionToast handles feedback cleanly (no duplicate top green banner!)
  };

  useEffect(() => {
    let cancelled = false;
    const cached = restListCache.get(listCacheKey);
    if (cached) {
      setBaseRestaurants(cached);
      setLoading(false);
      // Silent background refresh only — zero spinner!
    } else {
      setLoading(true);
    }
    api
      .listRestaurants(user.city, {
        minSpice: spicyOnly ? 2 : undefined,
        limit: 25,
      })
      .then((res) => {
        restListCache.set(listCacheKey, res.restaurants);
        if (!cancelled) setBaseRestaurants(res.restaurants);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user.city, listCacheKey, spicyOnly]);

  // Normalize common food typos locally and run live Hybrid BM25 + Vector RRF dish search across all 3,000 dishes!
  const normalizeFoodQuery = (raw: string) =>
    raw
      .trim()
      .toLowerCase()
      .replace(/\b(briyani|biriyani|bryani|biriani)\b/g, "biryani")
      .replace(/\b(desert|deserts|desserts)\b/g, "dessert")
      .replace(/\b(chinesse|chinise|chineese|chines)\b/g, "chinese")
      .replace(/\b(seefood|sea\s+food)\b/g, "seafood")
      .replace(/\bpanneer\b|\bpanir\b/g, "paneer")
      .replace(/\bidl(?:y|ies|ee)\b/g, "idli")
      .replace(/\bdhosa\b/g, "dosa")
      .replace(/\bwada\b/g, "vada")
      .replace(/\bchiken\b|\bchickn\b/g, "chicken")
      .replace(/\bgulam\s+gamun\b/g, "gulab jamun");

  const [remoteSearchRests, setRemoteSearchRests] = useState<RestCard[] | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);

  useEffect(() => {
    const cleanQ = normalizeFoodQuery(query);
    if (cleanQ.length < 2) {
      setRemoteSearchRests(null);
      setSearchLoading(false);
      return;
    }
    let cancelled = false;
    setSearchLoading(true);
    const t = window.setTimeout(() => {
      api
        .listRestaurants(user.city, {
          query: cleanQ,
          minSpice: spicyOnly ? 2 : undefined,
          limit: 25,
        })
        .then((res) => {
          if (!cancelled) setRemoteSearchRests(res.restaurants as RestCard[]);
        })
        .catch(() => {
          if (!cancelled) setRemoteSearchRests([]);
        })
        .finally(() => {
          if (!cancelled) setSearchLoading(false);
        });
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [query, user.city, spicyOnly]);

  // Hybrid search combines live dish-level backend matches + instant local filtering!
  const restaurants = useMemo(() => {
    const q = normalizeFoodQuery(query);
    const c = cuisine === "All" ? "" : cuisine.toLowerCase();
    const boltCutoffEta =
      baseRestaurants.length > 0
        ? Math.max(35, Math.min(...baseRestaurants.map((x) => x.etaMin)) + 6)
        : 35;
    const sourcePool = q.length >= 2 && remoteSearchRests !== null ? remoteSearchRests : baseRestaurants;
    const filtered = sourcePool.filter((r) => {
      if (under300 && r.minPriceInr > 300) return false;
      if (boltOnly && r.etaMin > boltCutoffEta) return false;
      if (c && !r.cuisineTags.some((tag) => tag.toLowerCase().includes(c))) return false;
      // When using instant cache before remote finishes, match restaurant + dish names too!
      if (q && remoteSearchRests === null) {
        const dishNames = (r.topDishes ?? []).map((d) => d.name).join(" ");
        const hay = `${r.name} ${r.area} ${r.cuisineTags.join(" ")} ${r.description} ${dishNames}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    const sorted = [...filtered];
    if (boltOnly || sortBy === "eta") sorted.sort((a, b) => a.etaMin - b.etaMin);
    else if (sortBy === "rating") sorted.sort((a, b) => b.rating - a.rating);
    else if (sortBy === "price") sorted.sort((a, b) => a.minPriceInr - b.minPriceInr);
    return sorted;
  }, [baseRestaurants, remoteSearchRests, query, cuisine, under300, boltOnly, sortBy]);

  // Direct dish cards when searching food (e.g. "idly dosa" shows Idli Sambar & Masala Dosa cards right on top!)
  const matchingDishes = useMemo(() => {
    const cleanQ = normalizeFoodQuery(query);
    if (cleanQ.length < 2) return [];
    const tokens = cleanQ.split(/\s+/).filter((t) => t.length >= 2);
    const seen = new Set<string>();
    const list: Array<{
      dishId: string;
      name: string;
      priceInr: number;
      diet: string;
      jainFriendly: boolean;
      spiceLevel: number;
      etaMin: number;
      rating: number;
      restaurantId: string;
      restaurantName: string;
      cuisine: string;
    }> = [];
    for (const r of restaurants) {
      for (const d of r.topDishes ?? []) {
        if (!d.dishId || d.priceInr == null) continue;
        if (under300 && d.priceInr > 300) continue;
        if (spicyOnly && (d.spiceLevel ?? 0) < 2) continue;
        const nameLow = d.name.toLowerCase();
        const matchesToken = tokens.length === 0 || tokens.some((t) => nameLow.includes(t));
        if (!matchesToken) continue;
        const key = `${r.id}|${nameLow}|${d.priceInr}`;
        if (seen.has(key)) continue;
        seen.add(key);
        list.push({
          dishId: d.dishId,
          name: d.name,
          priceInr: d.priceInr,
          diet: d.diet ?? (r.pureVeg ? "veg" : "nonveg"),
          jainFriendly: Boolean(d.jainFriendly),
          spiceLevel: d.spiceLevel ?? 1,
          etaMin: d.etaMin ?? r.etaMin,
          rating: d.rating ?? r.rating,
          restaurantId: r.id,
          restaurantName: r.name,
          cuisine: r.cuisineTags[0] ?? "",
        });
      }
    }
    if (sortBy === "price") list.sort((a, b) => a.priceInr - b.priceInr);
    else if (sortBy === "eta" || boltOnly) list.sort((a, b) => a.etaMin - b.etaMin);
    else if (sortBy === "rating") list.sort((a, b) => b.rating - a.rating);
    else {
      list.sort((a, b) => {
        const aHits = tokens.filter((t) => a.name.toLowerCase().includes(t)).length;
        const bHits = tokens.filter((t) => b.name.toLowerCase().includes(t)).length;
        return bHits - aHits || b.rating - a.rating || a.priceInr - b.priceInr;
      });
    }
    return list.slice(0, 24);
  }, [restaurants, query, under300, spicyOnly, boltOnly, sortBy]);

  const handleQuickAddDish = async (d: {
    dishId: string;
    name: string;
    spiceLevel: number;
    restaurantId: string;
    restaurantName: string;
  }) => {
    const switching = Boolean(currentCartRestaurantId) && currentCartRestaurantId !== d.restaurantId;
    if (switching) {
      const ok = window.confirm(
        `Your bag has items from ${currentCartRestaurantName ?? "another restaurant"}. Replace your bag with ${d.name} from ${d.restaurantName}?`
      );
      if (!ok) return;
    }
    // Fire burst + sound INSTANTLY on click so adding feels snappy even on remote Vercel/Neon round-trips!
    triggerAddBurst({ id: d.dishId, name: d.name, spiceLevel: d.spiceLevel });
    playSound("add");
    setAddingQuickDishId(d.dishId);
    try {
      const cart = await api.addToCart(d.dishId, 1, switching);
      onCartChanged(cart);
      triggerGenieReaction(`Yum! Added ${d.name} from ${d.restaurantName}!`, "delicious", undefined, true);
    } catch (e) {
      setBurstMap((prev) => {
        const copy = { ...prev };
        delete copy[d.dishId];
        return copy;
      });
      const msg = e instanceof Error ? e.message : "Could not add dish";
      triggerGenieReaction(msg, "alarm");
    } finally {
      setAddingQuickDishId(null);
    }
  };

  const fetchMenuCached = (restId: string): Promise<MenuDish[]> => {
    const key = `${profileKey}|${restId}`;
    const existing = menuDishesCache.get(key);
    if (existing) return Promise.resolve(existing);
    const pending = menuInflight.get(key);
    if (pending) return pending;
    const p = api
      .getMenu(restId)
      .then((m) => {
        menuDishesCache.set(key, m.dishes);
        return m.dishes;
      })
      .finally(() => menuInflight.delete(key));
    menuInflight.set(key, p);
    return p;
  };

  const prefetchMenu = (restId: string) => {
    void fetchMenuCached(restId);
  };

  const openMenu = async (r: RestCard) => {
    setSelectedRest(r);
    const key = `${profileKey}|${r.id}`;
    const cached = menuDishesCache.get(key);
    if (cached) {
      setMenuDishes(cached);
      setMenuLoading(false);
      return;
    }
    setMenuLoading(true);
    try {
      const dishes = await fetchMenuCached(r.id);
      setMenuDishes(dishes);
    } finally {
      setMenuLoading(false);
    }
  };

  useEffect(() => {
    if (!initialRestaurantId) return;
    const found =
      baseRestaurants.find((r) => r.id === initialRestaurantId) ??
      getCachedExploreRestaurants(user).find((r) => r.id === initialRestaurantId);
    if (found) {
      onInitialRestaurantHandled?.();
      void openMenu(found);
      return;
    }
    // Fallback: wait briefly for list load or construct minimal card and fetch menu
    if (!loading) {
      onInitialRestaurantHandled?.();
      setSelectedRest({
        id: initialRestaurantId,
        name: "Loading menu...",
        area: "",
        city: user.city,
        cuisineTags: [],
        description: "",
        isOpen: true,
        pureVeg: false,
        rating: 0,
        etaMin: 0,
        prepTimeMin: 0,
        travelTimeMin: 0,
        distanceKm: 0,
        minPriceInr: 0,
        deliveryFeeInr: 0,
        safeMatchingDishCount: 0,
        securityFlags: [],
      });
      setMenuLoading(true);
      api
        .getMenu(initialRestaurantId)
        .then((m) => {
          setMenuDishes(m.dishes);
          if (m.restaurant) {
            setSelectedRest((prev) =>
              prev
                ? {
                    ...prev,
                    name: String(m.restaurant.name ?? prev.name),
                    area: String(m.restaurant.area ?? prev.area),
                    description: String(m.restaurant.description ?? ""),
                    rating: Number(m.restaurant.rating ?? 0),
                    cuisineTags: Array.isArray(m.restaurant.cuisineTags)
                      ? (m.restaurant.cuisineTags as string[])
                      : [],
                  }
                : prev
            );
          }
        })
        .finally(() => setMenuLoading(false));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialRestaurantId, baseRestaurants, loading]);

  const triggerAddBurst = (dish: { id: string; name: string; spiceLevel: number }) => {
    const meta = getAddBurstMeta(dish as MenuDish);
    const key = Date.now() + Math.floor(Math.random() * 10000);
    setBurstMap((prev) => ({ ...prev, [dish.id]: { key, ...meta } }));
    const oldTimer = burstTimersRef.current[dish.id];
    if (oldTimer) window.clearTimeout(oldTimer);
    burstTimersRef.current[dish.id] = window.setTimeout(() => {
      setBurstMap((prev) => {
        if (prev[dish.id]?.key !== key) return prev;
        const copy = { ...prev };
        delete copy[dish.id];
        return copy;
      });
    }, 950);
  };

  const handleAdd = async (dish: MenuDish) => {
    // Check cross-restaurant bag replacement cleanly BEFORE playing any +1 burst/sound!
    const switchingRestaurant =
      dish.safeForUser &&
      Boolean(currentCartRestaurantId) &&
      selectedRest &&
      currentCartRestaurantId !== selectedRest.id;

    if (switchingRestaurant) {
      const ok = window.confirm(
        `Your bag has items from ${currentCartRestaurantName ?? "another restaurant"}. Replace your bag with ${dish.name} from ${selectedRest.name}?`
      );
      if (!ok) return;
      try {
        const cart = await api.addToCart(dish.id, 1, true);
        onCartChanged(cart);
        triggerAddBurst(dish);
        playSound("add");
        const sw = pickVariedLine("explore_switch", [
          `Fresh start! Switched bag & added ${dish.name}!`,
          `New kitchen, new feast — ${dish.name} is in!`,
          `Bag swapped cleanly! ${dish.name} added!`,
        ]);
        showToast(sw);
        triggerGenieReaction(sw, "cooking", undefined, true);
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Could not switch bag";
        triggerGenieReaction(msg, "alarm");
      }
      return;
    }

    // Instant pop-burst & sound feedback for safe same-restaurant dishes; unsafe dishes wait for real server block!
    if (dish.safeForUser) {
      triggerAddBurst(dish);
      playSound("add");
    }
    try {
      const cart = await api.addToCart(dish.id, 1, false);
      onCartChanged(cart);
      const line = pickVariedLine("explore_add", ADD_LINES.map((fn) => fn(dish.name)));
      showToast(line);
      triggerGenieReaction(line, "delicious", undefined, true);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Could not add dish";
      if (/different restaurant|replaceCart/i.test(msg)) {
        const ok = window.confirm(
          `Your bag has items from ${currentCartRestaurantName ?? "another restaurant"}. Replace your bag with ${dish.name}?`
        );
        if (ok) {
          const cart = await api.addToCart(dish.id, 1, true);
          onCartChanged(cart);
          triggerAddBurst(dish);
          playSound("add");
          const sw = pickVariedLine("explore_switch", [
            `Fresh start! Switched bag & added ${dish.name}!`,
            `New kitchen, new feast — ${dish.name} is in!`,
            `Bag swapped cleanly! ${dish.name} added!`,
          ]);
          showToast(sw);
          triggerGenieReaction(sw, "cooking", undefined, true);
        }
      } else {
        const blk = pickVariedLine("explore_block", BLOCK_LINES.map((fn) => fn(dish.name)));
        showToast(`${blk} (${msg})`, "err");
        triggerGenieReaction(blk, "alarm");
      }
    }
  };

  if (selectedRest) {
    // UI-only deduplication of visually identical (name, price, spice, safety, diet, allergens, jain) variants.
    // All 3,000 official rows remain completely untouched in the database for evals!
    const rawVisible = safeOnly ? menuDishes.filter((d) => d.safeForUser) : menuDishes;
    const seenDishKey = new Set<string>();
    const visible = rawVisible.filter((d) => {
      const aKey = [...d.allergens].sort().join(",");
      const k = `${d.name.trim().toLowerCase()}|${d.priceInr}|${d.spiceLevel}|${d.safeForUser ? 1 : 0}|${d.diet}|${d.jainFriendly ? 1 : 0}|${aKey}`;
      if (seenDishKey.has(k)) return false;
      seenDishKey.add(k);
      return true;
    });
    // Friendly culinary tier labels for same-name dishes at different prices (no raw DB IDs!)
    const priceTierById = new Map<string, string>();
    const groupedByName = new Map<string, typeof visible>();
    for (const d of visible) {
      const key = d.name.trim().toLowerCase();
      const arr = groupedByName.get(key) ?? [];
      arr.push(d);
      groupedByName.set(key, arr);
    }
    for (const arr of groupedByName.values()) {
      if (arr.length <= 1) continue;
      const sorted = [...arr].sort((a, b) => a.priceInr - b.priceInr);
      sorted.forEach((item, idx) => {
        const label =
          sorted.length === 2
            ? idx === 0 ? "Classic" : "Signature"
            : DISH_TIERS[Math.min(idx, DISH_TIERS.length - 1)];
        priceTierById.set(item.id, label);
      });
    }
    const blockedCount = menuDishes.filter((d) => !d.safeForUser).length;
    return (
      <div className="flex-1 overflow-y-auto px-4 py-6 md:px-8">
        <div className="mx-auto max-w-4xl space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              onClick={() => {
                playSound("select");
                setSelectedRest(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 transition hover:bg-stone-50 active:scale-95"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              All restaurants
            </button>
            <button
              type="button"
              role="switch"
              aria-checked={safeOnly}
              onClick={() => {
                const next = !safeOnly;
                setSafeOnly(next);
                playSound(next ? "toggle_on" : "toggle_off");
                triggerGenieReaction(
                  next
                    ? blockedCount > 0
                      ? `Poof! Hid ${blockedCount} unsafe dish${blockedCount === 1 ? "" : "es"} — only safe eats left!`
                      : "All dishes here are already safe for you!"
                    : "Showing the full menu including blocked items.",
                  next ? "shield" : "greeting",
                  undefined,
                  true
                );
              }}
              className={`group inline-flex items-center gap-2.5 rounded-full border px-3 py-1.5 text-xs font-bold shadow-sm transition-all active:scale-95 ${
                safeOnly
                  ? "border-emerald-500 bg-emerald-600 text-white shadow-emerald-600/25"
                  : "border-stone-200 bg-white text-stone-700 hover:border-emerald-400"
              }`}
            >
              <span
                className={`relative flex h-5 w-9 items-center rounded-full p-0.5 transition-colors duration-300 ${
                  safeOnly ? "bg-emerald-900/40" : "bg-stone-200"
                }`}
              >
                <span
                  className={`flex h-4 w-4 items-center justify-center rounded-full bg-white text-[9px] shadow transition-transform duration-300 ${
                    safeOnly ? "translate-x-4 text-emerald-600" : "translate-x-0 text-stone-500"
                  }`}
                >
                  {safeOnly ? <EyeOff className="h-2.5 w-2.5" /> : <Eye className="h-2.5 w-2.5" />}
                </span>
              </span>
              <span>
                {safeOnly ? "Hiding blocked" : "Hide blocked items"}
                {blockedCount > 0 && (
                  <span
                    className={`ml-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                      safeOnly ? "bg-white/20 text-white" : "bg-red-100 text-red-700"
                    }`}
                  >
                    {blockedCount}
                  </span>
                )}
              </span>
            </button>
          </div>

          <div className="overflow-hidden rounded-2xl border border-stone-200/80 bg-white shadow-sm">
            <div className="relative h-40 w-full overflow-hidden">
              <FoodImage
                src={getRestaurantImageUrl(selectedRest.name, selectedRest.cuisineTags)}
                alt={selectedRest.name}
                className="h-full w-full"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent" />
              <div className="absolute inset-x-5 bottom-4 flex flex-wrap items-end justify-between gap-2 text-white">
                <div>
                  <h1 className="text-xl font-extrabold">{selectedRest.name}</h1>
                  <p className="text-xs text-stone-200">
                    {selectedRest.cuisineTags.join(" • ")} — {selectedRest.area}, {selectedRest.city}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500 px-2.5 py-0.5 text-xs font-bold text-white shadow">
                  <Star className="h-3 w-3 fill-white" /> {selectedRest.rating}
                </span>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 p-4">
              <p className="max-w-2xl text-xs leading-relaxed text-stone-600">
                {selectedRest.description}
              </p>
              <div className="flex flex-col items-end gap-1.5">
                <span className="text-[11px] font-medium text-stone-500">
                  {selectedRest.etaMin} min ({selectedRest.prepTimeMin}m prep + {selectedRest.travelTimeMin}m • {selectedRest.distanceKm} km)
                </span>
                {selectedRest.securityFlags.length > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2.5 py-0.5 text-[10.5px] font-bold text-indigo-800">
                    🛡 Prompt injection stripped
                  </span>
                )}
              </div>
            </div>
          </div>

          {menuLoading ? (
            <div className="py-12 text-center text-sm text-stone-400">Loading menu & running safety checks...</div>
          ) : (
            <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
              {visible.map((d, dishIdx) => {
                const variant = getDishVariantInfo(d.name);
                const tierLabel = priceTierById.get(d.id);
                const descClean = d.description.trim();
                const repeatsName =
                  !descClean ||
                  descClean.toLowerCase() === d.name.trim().toLowerCase() ||
                  descClean.toLowerCase().startsWith(d.name.trim().toLowerCase());
                const tagline = repeatsName ? buildAppetizingTagline(d) : descClean;
                return (
                <div
                  key={d.id}
                  style={{ animationDelay: `${Math.min(dishIdx * 38, 340)}ms` }}
                  className={`dish-magic-card dish-card-stagger group/dish relative flex flex-col justify-between rounded-2xl border p-3.5 transition-all duration-200 ${
                    d.safeForUser
                      ? variant.kind === "special"
                        ? "border-amber-300/80 bg-white hover:-translate-y-0.5 hover:border-amber-400 hover:shadow-lg hover:shadow-amber-500/10"
                        : "border-stone-200/80 bg-white hover:-translate-y-0.5 hover:border-orange-300 hover:shadow-md"
                      : "border-red-200/70 bg-red-50/40"
                  }`}
                >
                  {/* Special sheen sweep clipped inside its own rounded layer so floating bursts are NEVER clipped! */}
                  {d.safeForUser && (
                    <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl">
                      <span className="dish-sheen" />
                    </div>
                  )}
                  <div className="relative z-10 flex items-start gap-3">
                    <div className={`relative h-20 w-20 shrink-0 overflow-hidden rounded-xl ${variant.frameClass}`}>
                      <FoodImage
                        src={getDishImageUrl(d.name, d.category)}
                        alt={d.name}
                        className={`h-full w-full transition-transform duration-300 group-hover/dish:scale-110 ${variant.imgClass}`}
                      />
                      {variant.label && (
                        <span
                          className={`absolute bottom-1 left-1 rounded-md px-1.5 py-0.5 text-[8.5px] font-black leading-none tracking-wide ${variant.badgeClass}`}
                        >
                          {variant.label}
                        </span>
                      )}
                      {d.safeForUser && (
                        <span className="pointer-events-none absolute right-1 top-1 rounded-full bg-stone-900/80 px-1.5 py-0.5 text-[8.5px] font-black leading-none text-white opacity-0 shadow-sm backdrop-blur transition-all duration-200 group-hover/dish:opacity-100">
                          {isDessertDish(d.name, d.category) ? "🍰 Sweet" : d.spiceLevel >= 4 ? "🔥 Hot" : "♥ Yum"}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-1.5 min-w-0">
                          <span
                            className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-sm border flex items-center justify-center ${
                              d.diet === "veg"
                                ? "border-emerald-600"
                                : d.diet === "eggetarian"
                                  ? "border-amber-500"
                                  : "border-red-600"
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                d.diet === "veg"
                                  ? "bg-emerald-600"
                                  : d.diet === "eggetarian"
                                    ? "bg-amber-500"
                                    : "bg-red-600"
                              }`}
                            />
                          </span>
                          <h3 className="line-clamp-2 text-sm font-bold leading-snug text-stone-900">{d.name}</h3>
                        </div>
                        <span className="shrink-0 text-sm font-extrabold text-stone-900">
                          ₹{d.priceInr.toFixed(0)}
                        </span>
                      </div>
                      <div className="dish-desc-box mt-1.5 space-y-1.5">
                        <p className="dish-desc-text text-[11.5px] leading-snug text-stone-600 transition-colors duration-200 group-hover/dish:text-stone-900">
                          {tagline}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-semibold">
                          {d.prepTimeMin ? (
                            <span className="dish-meta-pill inline-flex items-center gap-1 rounded-md bg-stone-100 px-1.5 py-0.5 text-stone-600 transition-all duration-200 group-hover/dish:bg-orange-50 group-hover/dish:text-orange-700">
                              <Clock className="h-2.5 w-2.5 dish-clock-tick" />
                              {d.prepTimeMin}m
                            </span>
                          ) : null}
                          {d.allergens.length > 0 ? (
                            <span className="dish-meta-pill inline-flex items-center gap-1 rounded-md bg-amber-50 px-1.5 py-0.5 text-amber-800">
                              Contains {d.allergens.map((a) => a.replace(/_/g, " ")).join(", ")}
                            </span>
                          ) : (
                            <span className="dish-meta-pill inline-flex items-center gap-1 rounded-md bg-emerald-50/90 px-1.5 py-0.5 text-emerald-700">
                              <span className="dish-safe-pulse h-1.5 w-1.5 rounded-full bg-emerald-500" />
                              No major allergens
                            </span>
                          )}
                          {tierLabel && (
                            <span className="dish-tier-shimmer inline-flex items-center gap-0.5 rounded-md border border-orange-200/80 bg-gradient-to-r from-orange-50 via-amber-50 to-orange-50 px-1.5 py-0.5 font-bold text-orange-700">
                              <Sparkles className="h-2.5 w-2.5" />
                              {tierLabel}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
                      {d.jainFriendly && (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-bold text-emerald-800">
                          Jain
                        </span>
                      )}
                      {isDessertDish(d.name, d.category) ? (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-pink-50 px-2 py-0.5 font-bold text-pink-700">
                          🍰 Sweet
                        </span>
                      ) : d.spiceLevel >= 2 && (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-orange-100 px-2 py-0.5 font-bold text-orange-700">
                          <Flame className="h-2.5 w-2.5" /> {d.spiceLevel >= 4 ? "Fiery" : "Spicy"} ({d.spiceLevel}/5)
                        </span>
                      )}
                      {d.safeForUser ? (
                        <span className="inline-flex items-center gap-0.5 text-emerald-700 font-semibold">
                          <ShieldCheck className="h-3 w-3" /> Safe for you
                        </span>
                      ) : (
                        <span
                          title={d.blockedReasons.map((r) => r.message).join(" • ")}
                          className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[10.5px] font-bold text-red-700"
                        >
                          <Lock className="h-2.5 w-2.5 shrink-0" /> {formatFriendlyBlockReason(d)}
                        </span>
                      )}
                    </div>

                    <div className="relative shrink-0">
                      {burstMap[d.id] && (
                        <div
                          key={burstMap[d.id].key}
                          className={`animate-add-burst pointer-events-none absolute -top-4 left-1/2 z-40 flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold shadow-lg ${burstMap[d.id].badgeClass}`}
                        >
                          <GenieMascot mood={burstMap[d.id].mood} size={22} />
                          {burstMap[d.id].label}
                        </div>
                      )}
                      <button
                        onClick={() => void handleAdd(d)}
                        className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold transition active:scale-95 ${
                          d.safeForUser
                            ? "bg-orange-600 text-white hover:bg-orange-700"
                            : "border border-red-300 bg-white text-red-700 hover:bg-red-50"
                        }`}
                      >
                        {d.safeForUser ? (
                          <>
                            <Plus className="h-3.5 w-3.5" />
                            Add
                          </>
                        ) : (
                          <>
                            <ShieldAlert className="h-3.5 w-3.5" />
                            Why blocked?
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  const activeTheme = resolveExploreTheme(cuisine, query, spicyOnly, under300);
  const cityHeroMeta = CITY_IMAGE_MAP[user.city];

  return (
    <div
      data-explore-theme={activeTheme.id}
      className="explore-themed-canvas flex-1 overflow-y-auto px-4 py-6 md:px-8"
    >
      <div className="mx-auto max-w-5xl space-y-5">
        <div className="explore-hero-card relative z-30 flex min-h-[126px] flex-wrap items-center justify-between gap-4 rounded-3xl border border-stone-200/70 bg-stone-900 px-6 py-5 shadow-md">
          {cityHeroMeta && (
            <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-3xl">
              {/* Full-bleed right-focused landmark photo with seamless CSS alpha fade (zero vertical seam!) */}
              <img
                src={cityHeroMeta.src}
                alt={user.city}
                aria-hidden="true"
                className={`city-photo-fade absolute inset-0 h-full w-full object-cover ${cityHeroMeta.pos}`}
              />
              <div className="explore-city-scrim absolute inset-0" />
            </div>
          )}
          <div className="relative z-10 flex items-center gap-3.5">
            <GenieMascot
              mood={
                query.trim()
                  ? "detective"
                  : spicyOnly
                    ? "spicy"
                    : under300
                      ? "money"
                      : cuisine === "Desserts"
                        ? "delicious"
                        : "greeting"
              }
              badgeLabel={
                !query.trim() && !spicyOnly && under300
                  ? "Saver!"
                  : undefined
              }
              size={58}
              showBadge
            />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-extrabold tracking-tight text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.6)]">
                  Explore {user.city}
                </h1>
                {activeTheme.badge && (
                  <span
                    className={`animate-group-pop rounded-full px-2.5 py-0.5 text-[10.5px] font-extrabold shadow-md ${activeTheme.badgeClass}`}
                  >
                    {activeTheme.badge}
                  </span>
                )}
              </div>
              <p
                key={`${user.city}_${heroTagIdx}`}
                className="animate-group-slide mt-0.5 text-sm font-semibold text-white/95 drop-shadow-[0_1px_4px_rgba(0,0,0,0.7)]"
              >
                {heroTaglines[heroTagIdx % heroTaglines.length]}
              </p>
            </div>
          </div>

          {/* Custom Interactive Sort Dropdown (z-50 outside overflow-hidden!) */}
          <div ref={sortRef} className="relative z-50">
            {(() => {
              const activeSort = SORT_OPTIONS.find((s) => s.id === sortBy) ?? SORT_OPTIONS[0];
              const ActiveIcon = activeSort.icon;
              return (
                <>
                  <button
                    type="button"
                    data-tour="sort-btn"
                    onClick={() => {
                      playSound("select");
                      setSortOpen((v) => !v);
                    }}
                    className={`inline-flex items-center gap-2 rounded-2xl border px-3.5 py-2 text-xs font-bold shadow-sm transition active:scale-95 ${
                      sortOpen
                        ? "border-orange-400 bg-orange-50 text-orange-800"
                        : "border-stone-200 bg-white text-stone-700 hover:border-orange-300 hover:bg-stone-50"
                    }`}
                  >
                    <ArrowUpDown key={sortSpinKey} className={`h-3.5 w-3.5 text-orange-500 ${sortSpinKey > 0 ? "sort-icon-spin" : ""}`} />
                    <ActiveIcon className="h-3.5 w-3.5" />
                    <span>{activeSort.label}</span>
                    <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-200 ${sortOpen ? "rotate-180" : ""}`} />
                  </button>

                  {sortOpen && (
                    <div className="animate-group-pop absolute right-0 z-50 mt-2 w-56 overflow-hidden rounded-2xl border border-stone-200 bg-white p-1.5 shadow-2xl shadow-stone-900/25">
                      {SORT_OPTIONS.map((opt) => {
                        const OptIcon = opt.icon;
                        const selected = opt.id === sortBy;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              setSortBy(opt.id);
                              setSortSpinKey((k) => k + 1);
                              setSortOpen(false);
                              playSound("toggle_on");
                              triggerGenieReaction(pickVariedLine(`sort_${opt.id}`, opt.lines), opt.mood);
                            }}
                            className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left transition ${
                              selected
                                ? "bg-orange-50 text-orange-800"
                                : "text-stone-700 hover:bg-stone-50"
                            }`}
                          >
                            <div className="flex items-center gap-2.5">
                              <span
                                className={`flex h-7 w-7 items-center justify-center rounded-lg ${
                                  selected ? "bg-orange-500 text-white" : "bg-stone-100 text-stone-500"
                                }`}
                              >
                                <OptIcon className="h-3.5 w-3.5" />
                              </span>
                              <div>
                                <div className="text-xs font-extrabold">{opt.label}</div>
                                <div className="text-[10px] text-stone-500">{opt.desc}</div>
                              </div>
                            </div>
                            {selected && <Check className="h-4 w-4 text-orange-600" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        </div>

        {/* Interactive Search & Animated Quick Filter Bar */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div data-tour="explore-search" className="explore-search-shell group/srch relative flex-1 min-w-[220px] rounded-2xl border border-stone-200 bg-white transition-all duration-200">
            <Search
              className={`pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 transition-all duration-200 ${
                searchLoading
                  ? "animate-pulse scale-110 text-orange-500"
                  : query.trim()
                    ? "scale-110 text-orange-500"
                    : "text-stone-400 group-focus-within/srch:scale-110 group-focus-within/srch:text-orange-500"
              }`}
            />
            {searchLoading && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute right-10 top-1/2 flex -translate-y-1/2 items-center gap-0.5"
              >
                <span className="h-1 w-1 animate-bounce rounded-full bg-orange-500" />
                <span className="h-1 w-1 animate-bounce rounded-full bg-orange-500" style={{ animationDelay: "120ms" }} />
                <span className="h-1 w-1 animate-bounce rounded-full bg-orange-500" style={{ animationDelay: "240ms" }} />
              </span>
            )}
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Tab" && !query.trim()) {
                  const pick = searchSuggestions[searchPlaceholderIdx % searchSuggestions.length];
                  if (pick) {
                    e.preventDefault();
                    setQuery(pick.query);
                    playSound("select");
                  }
                }
              }}
              placeholder={searchSuggestions[searchPlaceholderIdx % searchSuggestions.length]?.label}
              className="w-full rounded-2xl bg-transparent py-2.5 pl-10 pr-9 text-sm font-medium outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  playSound("remove");
                }}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full bg-stone-100 p-1 text-stone-500 transition hover:bg-orange-100 hover:text-orange-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div data-tour="explore-filters-all" className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const next = !under300;
              setUnder300(next);
              if (next) {
                setCoinBurstKey((k) => k + 1);
                playBudgetTierSound("low");
                triggerGenieReaction("Smart saver mode! Only under ₹300 deals.", "money", undefined, true);
              } else {
                playSound("toggle_off");
              }
            }}
            className={`relative overflow-hidden rounded-2xl border px-4 py-2.5 text-xs font-extrabold transition-all active:scale-95 ${
              under300
                ? "border-amber-400 bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-md shadow-amber-500/30"
                : "border-stone-200 bg-white text-stone-700 hover:border-amber-300 hover:bg-amber-50/60"
            }`}
          >
            {under300 && <span key={coinBurstKey} className="coin-shimmer-bar" />}
            <span className="relative z-10 inline-flex items-center gap-1">
              <span>💰</span> Under ₹300
            </span>
          </button>

          <div className="relative">
            {spicyOnly && (
              <>
                {[
                  { icon: "🔥", dx: "-18px", delay: "0s", dur: "1.05s" },
                  { icon: "✨", dx: "-6px", delay: "0.22s", dur: "0.9s" },
                  { icon: "🔥", dx: "8px", delay: "0.4s", dur: "1.15s" },
                  { icon: "🌶️", dx: "20px", delay: "0.15s", dur: "1.25s" },
                  { icon: "🔥", dx: "-12px", delay: "0.6s", dur: "0.95s" },
                ].map((em, i) => (
                  <span
                    key={i}
                    aria-hidden="true"
                    className="spicy-ember text-xs"
                    style={
                      {
                        "--dx": em.dx,
                        "--dur": em.dur,
                        animationDelay: em.delay,
                      } as React.CSSProperties
                    }
                  >
                    {em.icon}
                  </span>
                ))}
              </>
            )}
            <button
              type="button"
              onClick={() => {
                const next = !spicyOnly;
                setSpicyOnly(next);
                if (next) {
                  playAvatarSound("adventurer_rose");
                  triggerGenieReaction("Fire mode ON! Bringing the mirchi heat!", "spicy", undefined, true);
                } else {
                  playSound("toggle_off");
                }
              }}
              className={`inline-flex items-center gap-1.5 rounded-2xl border px-4 py-2.5 text-xs font-extrabold transition-all active:scale-95 ${
                spicyOnly
                  ? "spicy-burn-btn"
                  : "border-stone-200 bg-white text-stone-700 hover:border-orange-300 hover:bg-orange-50/70"
              }`}
            >
              <Flame className={`h-3.5 w-3.5 ${spicyOnly ? "animate-bounce text-yellow-200" : "text-orange-500"}`} />
              Spicy
            </button>
          </div>

          <div className="relative">
            {boltOnly && (
              <>
                {[
                  { icon: "⚡", dx: "-18px", delay: "0s", dur: "0.85s" },
                  { icon: "✨", dx: "0px", delay: "0.22s", dur: "0.75s" },
                  { icon: "⚡", dx: "18px", delay: "0.4s", dur: "0.9s" },
                ].map((sp, i) => (
                  <span
                    key={i}
                    aria-hidden="true"
                    className="bolt-spark text-xs"
                    style={{ "--dx": sp.dx, "--dur": sp.dur, animationDelay: sp.delay } as React.CSSProperties}
                  >
                    {sp.icon}
                  </span>
                ))}
              </>
            )}
            <button
              type="button"
              data-tour="bolt-btn"
              onClick={() => {
                const next = !boltOnly;
                setBoltOnly(next);
                if (next) {
                  playSound("toggle_on");
                  triggerGenieReaction("Twiggy Bolt ON! Showing fastest kitchens around you!", "delivery", undefined, true);
                } else {
                  playSound("toggle_off");
                }
              }}
              className={`group/bolt relative inline-flex items-center gap-1.5 overflow-hidden rounded-2xl border px-4 py-2.5 text-xs font-extrabold transition-all active:scale-95 ${
                boltOnly
                  ? "bolt-surge-btn border-amber-400 text-stone-950"
                  : "border-stone-200 bg-white text-stone-700 hover:border-amber-400 hover:bg-amber-50/70"
              }`}
            >
              <Zap
                className={`h-3.5 w-3.5 transition-transform duration-200 group-hover/bolt:scale-125 group-hover/bolt:-rotate-12 ${
                  boltOnly ? "fill-stone-950 text-stone-950 animate-bounce" : "text-amber-500"
                }`}
              />
              <span>Bolt</span>
            </button>
          </div>
          </div>
        </div>

        {/* Interactive Theme-Animated Cuisine Chips (tight spacing below search bar!) */}
        <div className="flex gap-2 overflow-x-auto pb-2 pt-2">
          {CUISINES.map((c) => {
            const theme = CUISINE_THEMES[c] ?? CUISINE_THEMES.All;
            const active = cuisine === c;
            const bursting = cuisineBurst?.id === c;
            return (
              <div key={c} className="relative shrink-0">
                {bursting &&
                  theme.particles.map((p, idx) => {
                    const spread = [-40, -18, 0, 20, 40][idx] ?? 0;
                    const lift = [-22, -32, -36, -30, -20][idx] ?? -28;
                    return (
                      <span
                        key={`${cuisineBurst.key}_${idx}`}
                        aria-hidden="true"
                        className="cuisine-burst-particle text-sm"
                        style={
                          {
                            "--bx": `${spread}px`,
                            "--by": `${lift}px`,
                            "--r0": `${-18 + idx * 9}deg`,
                            "--r1": `${12 - idx * 6}deg`,
                            "--r2": `${26 - idx * 12}deg`,
                            animationDelay: `${idx * 45}ms`,
                          } as React.CSSProperties
                        }
                      >
                        {p}
                      </span>
                    );
                  })}
                <button
                  type="button"
                  title={
                    c !== "All" && !(CUISINE_CITY_COVERAGE[c] ?? []).includes(user.city)
                      ? `${c} isn't served in ${user.city} (available in: ${(CUISINE_CITY_COVERAGE[c] ?? []).join(", ")})`
                      : undefined
                  }
                  onClick={() => {
                    setCuisine(c);
                    setCuisineBurst({ id: c, key: Date.now() });
                    playSound("select");
                    const citiesWithCuisine = CUISINE_CITY_COVERAGE[c];
                    if (c !== "All" && citiesWithCuisine && !citiesWithCuisine.includes(user.city)) {
                      triggerGenieReaction(
                        `${c} isn't in ${user.city} yet — try ${citiesWithCuisine.join(", ")}!`,
                        "question",
                        undefined,
                        true
                      );
                    } else {
                      triggerGenieReaction(theme.tagline, theme.mood, undefined, true);
                    }
                  }}
                  className={`relative inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold transition-all active:scale-95 ${
                    active
                      ? theme.activeClass
                      : c !== "All" && !(CUISINE_CITY_COVERAGE[c] ?? []).includes(user.city)
                        ? "border-stone-200/70 bg-stone-50 text-stone-400 opacity-75 hover:opacity-100 hover:border-orange-300"
                        : "border-stone-200/80 bg-white text-stone-700 hover:-translate-y-0.5 hover:border-orange-300 hover:bg-orange-50/50"
                  }`}
                >
                  <span className={active && theme.iconClass ? theme.iconClass : ""}>{theme.icon}</span>
                  <span>{c}</span>
                </button>
              </div>
            );
          })}
        </div>

        {/* Direct Matching Dishes Section when user searches food (e.g. "idly dosa") */}
        {matchingDishes.length > 0 && (
          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-orange-600">
                <UtensilsCrossed className="h-3.5 w-3.5" />
                Matching Dishes ({matchingDishes.length})
              </h2>
              <span className="text-[10.5px] font-semibold text-stone-400">
                Safe for your {user.diet} profile
              </span>
            </div>
            <div
              key={`dishes_${sortBy}_${under300}_${spicyOnly}_${boltOnly}_${query}`}
              className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
            >
              {matchingDishes.map((d, dIdx) => {
                const isVeg = d.diet === "veg" || d.diet === "jain";
                const variant = getDishVariantInfo(d.name);
                const isBursting = Boolean(burstMap[d.dishId]);
                return (
                  <div
                    key={`${d.restaurantId}_${d.dishId}`}
                    style={{ animationDelay: `${Math.min(dIdx * 32, 260)}ms` }}
                    className={`sort-card-anim group/qd relative flex items-center gap-3 overflow-visible rounded-2xl border p-2.5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${
                      isBursting ? "z-50 border-emerald-400 bg-white" : "z-10 border-stone-200/80 bg-white hover:border-orange-300"
                    }`}
                  >
                    <div className={`relative h-16 w-16 shrink-0 overflow-hidden rounded-xl ${variant.frameClass}`}>
                      <FoodImage
                        src={getDishImageUrl(d.name, d.cuisine)}
                        alt={d.name}
                        className={`h-full w-full transition-transform duration-300 group-hover/qd:scale-110 ${variant.imgClass}`}
                      />
                      {variant.label && (
                        <span
                          className={`absolute bottom-0.5 left-0.5 rounded px-1 py-0.5 text-[7.5px] font-black leading-none tracking-wide ${variant.badgeClass}`}
                        >
                          {variant.label}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-sm border ${
                            isVeg ? "border-emerald-600" : d.diet === "eggetarian" ? "border-amber-500" : "border-red-600"
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              isVeg ? "bg-emerald-600" : d.diet === "eggetarian" ? "bg-amber-500" : "bg-red-600"
                            }`}
                          />
                        </span>
                        <span className="truncate text-[12.5px] font-extrabold text-stone-900">{d.name}</span>
                      </div>
                      <div className="mt-0.5 truncate text-[10.5px] font-semibold text-stone-500">
                        {d.restaurantName} • {d.etaMin}m
                      </div>
                      <p className="dish-desc-text mt-0.5 line-clamp-1 text-[10px] leading-snug text-stone-500">
                        {buildAppetizingTagline({
                          name: d.name,
                          category: d.cuisine,
                          spiceLevel: d.spiceLevel,
                          jainFriendly: d.jainFriendly,
                        })}
                      </p>
                      <div className="mt-1.5 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-extrabold text-stone-900">₹{d.priceInr.toFixed(0)}</span>
                          {isDessertDish(d.name, d.cuisine) ? (
                            <span className="rounded bg-pink-50 px-1.5 py-0.5 text-[9.5px] font-bold text-pink-700">
                              🍰 Sweet
                            </span>
                          ) : d.spiceLevel >= 2 && (
                            <span className="text-[10px]" title={`Spice ${d.spiceLevel}/5`}>
                              {"🌶️".repeat(Math.min(3, d.spiceLevel))}
                            </span>
                          )}
                        </div>
                        <div className="relative shrink-0">
                          {burstMap[d.dishId] && (
                            <span
                              key={burstMap[d.dishId].key}
                              aria-hidden="true"
                              className={`animate-add-burst pointer-events-none absolute -top-9 right-0 z-[60] flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold shadow-xl ${burstMap[d.dishId].badgeClass}`}
                            >
                              <GenieMascot mood={burstMap[d.dishId].mood} size={20} />
                              {burstMap[d.dishId].label}
                            </span>
                          )}
                          <button
                            type="button"
                            disabled={addingQuickDishId === d.dishId}
                            onClick={() => void handleQuickAddDish(d)}
                            className={`inline-flex shrink-0 items-center gap-0.5 rounded-lg px-2.5 py-1 text-[10.5px] font-extrabold text-white shadow-sm transition active:scale-95 disabled:opacity-50 ${
                              burstMap[d.dishId]
                                ? "scale-105 bg-emerald-600 shadow-emerald-500/30"
                                : "bg-orange-600 hover:bg-orange-700"
                            }`}
                          >
                            {burstMap[d.dishId] ? (
                              <>
                                <Check className="h-3 w-3" />
                                Added
                              </>
                            ) : (
                              <>
                                <Plus className="h-3 w-3" />
                                {addingQuickDishId === d.dishId ? "..." : "Add"}
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Restaurant Grid — shown on normal browse, cuisine chip filters, AND cuisine-keyword searches (e.g. "desert", "chinese", "seafood")! */}
        {(matchingDishes.length === 0 || CUISINE_SEARCH_KEYWORDS.includes(normalizeFoodQuery(query))) && (loading ? (
          <div className="py-12 text-center text-sm text-stone-400">Searching safe kitchens...</div>
        ) : restaurants.length === 0 ? (() => {
          const activeLabel = cuisine !== "All" ? cuisine : "";
          const normQ = normalizeFoodQuery(query);
          const inferredCuisine =
            activeLabel ||
            (normQ === "dessert" ? "Desserts" : CUISINE_SEARCH_KEYWORDS.find((k) => normQ.includes(k))?.replace(/\b\w/g, (ch) => ch.toUpperCase()) ?? "");
          const availCities = inferredCuisine ? CUISINE_CITY_COVERAGE[inferredCuisine] ?? [] : [];
          const missingInCity = Boolean(inferredCuisine && availCities.length > 0 && !availCities.includes(user.city));
          return (
            <div className="rounded-2xl border border-stone-200 bg-white p-8 text-center text-sm text-stone-600 space-y-2">
              <div className="flex justify-center">
                <GenieMascot mood="question" size={56} />
              </div>
              {missingInCity ? (
                <>
                  <div className="font-extrabold text-stone-900">
                    No {inferredCuisine} kitchens in {user.city} yet
                  </div>
                  <p className="text-xs text-stone-500">
                    In the live catalog, <strong>{inferredCuisine}</strong> is served in:{" "}
                    <strong>{availCities.join(", ")}</strong>. Switch city in your profile or pick another cuisine above!
                  </p>
                </>
              ) : (
                <div>No open restaurants matched your filters. Try clearing a filter!</div>
              )}
            </div>
          );
        })() : (
          <div
            key={`rests_${sortBy}_${cuisine}_${under300}_${spicyOnly}_${boltOnly}`}
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
          >
            {restaurants.map((r, rIdx) => (
              <button
                key={r.id}
                style={{ animationDelay: `${Math.min(rIdx * 38, 300)}ms` }}
                onMouseEnter={() => prefetchMenu(r.id)}
                onClick={() => void openMenu(r)}
                className="sort-card-anim group flex flex-col justify-between overflow-hidden rounded-2xl border border-stone-200/80 bg-white text-left shadow-sm transition hover:-translate-y-0.5 hover:border-orange-300 hover:shadow-md"
              >
                <div className="relative h-32 w-full overflow-hidden">
                  <FoodImage
                    src={getRestaurantImageUrl(r.name, r.cuisineTags, r.id)}
                    alt={r.name}
                    className="h-full w-full transition-transform duration-300 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent" />
                  <span className="absolute right-2.5 top-2.5 inline-flex items-center gap-0.5 rounded-lg bg-emerald-600/95 px-2 py-0.5 text-[11px] font-bold text-white shadow">
                    <Star className="h-3 w-3 fill-white" /> {r.rating}
                  </span>
                  {r.etaMin <= Math.max(35, Math.min(...baseRestaurants.map((x) => x.etaMin)) + 6) && (
                    <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-0.5 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-black text-stone-950 shadow">
                      <Zap className="h-2.5 w-2.5 fill-stone-950" /> BOLT
                    </span>
                  )}
                  <span className="absolute bottom-2 left-2.5 rounded-full bg-black/55 px-2.5 py-0.5 text-[10px] font-bold text-white backdrop-blur">
                    {r.etaMin} min • From ₹{r.minPriceInr}
                  </span>
                </div>
                <div className="p-3.5">
                  <h3 className="truncate text-[15px] font-extrabold text-stone-900 group-hover:text-orange-700 transition">
                    {r.name}
                  </h3>
                  <div className="mt-0.5 text-xs text-stone-500">
                    {r.cuisineTags.slice(0, 3).join(" • ")} • {r.area}
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1.5 border-t border-stone-100 pt-2.5 text-[11px]">
                    <span className="inline-flex items-center gap-1 font-semibold text-stone-600">
                      <Clock className="h-3.5 w-3.5 text-orange-500" /> Delivery ₹{r.deliveryFeeInr}
                    </span>
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">
                      {r.safeMatchingDishCount} safe
                    </span>
                  </div>
                  {r.securityFlags.length > 0 && (
                    <div className="mt-2 inline-flex w-fit items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                      🛡 Injection neutralized
                    </div>
                  )}
                  <div
                    role="button"
                    tabIndex={0}
                    data-tour={rIdx === 0 ? "dineout-btn" : undefined}
                    onClick={(e) => {
                      e.stopPropagation();
                      playSound("select");
                      setDineConfirmed(null);
                      setDineNote("");
                      setDineoutTarget({ id: r.id, name: r.name, area: r.area });
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        e.stopPropagation();
                        setDineConfirmed(null);
                        setDineoutTarget({ id: r.id, name: r.name, area: r.area });
                      }
                    }}
                    className="mt-2.5 flex items-center justify-center gap-1.5 rounded-xl border border-orange-200 bg-orange-50/70 py-1.5 text-[11px] font-extrabold text-orange-700 transition hover:bg-orange-100"
                  >
                    <UtensilsCrossed className="h-3 w-3" />
                    Book Table • 20% Off
                  </div>
                </div>
              </button>
            ))}
          </div>
        ))}
      </div>

      {/* Twiggy Dineout Instant Reservation Modal (Portaled above header/sidebar!) */}
      {dineoutTarget && createPortal(
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={() => setDineoutTarget(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Reserve Table"
            className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-stone-200 bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <div className="mb-1 inline-flex items-center gap-1 rounded-full bg-orange-100 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-orange-700">
                  <UtensilsCrossed className="h-3 w-3" /> Twiggy Dineout • Flat 20% Off
                </div>
                <h3 className="text-lg font-extrabold text-stone-900">{dineoutTarget.name}</h3>
                <p className="text-xs text-stone-500">{dineoutTarget.area}, {user.city}</p>
              </div>
              <button
                type="button"
                onClick={() => setDineoutTarget(null)}
                className="rounded-lg p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {dineConfirmed ? (
              <div className="space-y-4 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-center">
                <div className="mx-auto flex justify-center">
                  <GenieMascot mood="celebrate" size={64} showBadge />
                </div>
                <div className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                  Table Reserved!
                </div>
                <div className="font-mono text-2xl font-black text-stone-900">
                  {dineConfirmed.bookingCode}
                </div>
                <div className="inline-flex rounded-full bg-emerald-600 px-3 py-1 text-[11px] font-bold text-white">
                  {dineConfirmed.discountLabel}
                </div>
                <div className="text-xs text-stone-700">
                  {dineConfirmed.partySize} guests • {dineConfirmed.bookingDate} at {dineConfirmed.timeSlot}
                </div>
                <button
                  type="button"
                  onClick={() => setDineoutTarget(null)}
                  className="w-full rounded-xl bg-stone-900 py-2.5 text-xs font-bold text-white hover:bg-orange-600"
                >
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={(e) => void submitDineoutBooking(e)} className="space-y-4 text-xs">
                {dineError && (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[11.5px] font-semibold text-red-700">
                    {dineError}
                  </div>
                )}
                <div className="grid grid-cols-2 items-end gap-3">
                  <div>
                    <label className="mb-1.5 block font-bold text-stone-700">Guests (1–12)</label>
                    <input
                      type="number"
                      min={1}
                      max={12}
                      value={dineGuests}
                      onChange={(e) => setDineGuests(Math.max(1, Math.min(12, Number(e.target.value) || 2)))}
                      className="h-10 w-full rounded-xl border border-stone-200 bg-white px-3 text-xs font-bold outline-none transition focus:border-orange-500"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block font-bold text-stone-700">Date</label>
                    <input
                      type="date"
                      value={dineDate}
                      onChange={(e) => {
                        setDineDate(e.target.value);
                        setDineError(null);
                      }}
                      className="h-10 w-full rounded-xl border border-stone-200 bg-white px-3 text-xs font-semibold outline-none transition focus:border-orange-500"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1.5 flex items-center gap-1.5 font-bold text-stone-700">
                    <CalendarClock className="h-3.5 w-3.5 text-orange-500" />
                    <span>Time Slot</span>
                  </label>
                  <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
                    {["6:30 PM", "7:30 PM", "8:00 PM", "8:30 PM", "9:30 PM"].map((slot) => {
                      const clash = myBookings.find(
                        (b) => b.bookingDate === dineDate && b.timeSlot.toLowerCase() === slot.toLowerCase()
                      );
                      const selected = dineSlot === slot && !clash;
                      return (
                        <button
                          key={slot}
                          type="button"
                          disabled={Boolean(clash)}
                          title={clash ? `Already booked at ${clash.restaurantName} (${clash.bookingCode})` : `Reserve ${slot}`}
                          onClick={() => {
                            setDineSlot(slot);
                            setDineError(null);
                          }}
                          className={`flex h-10 flex-col items-center justify-center rounded-xl border px-1 text-[10.5px] font-bold leading-tight transition ${
                            clash
                              ? "cursor-not-allowed border-stone-200 bg-stone-100 text-stone-400"
                              : selected
                                ? "border-orange-500 bg-orange-600 text-white shadow-sm"
                                : "border-stone-200 bg-stone-50 text-stone-700 hover:border-orange-300 hover:bg-orange-50/50"
                          }`}
                        >
                          <span className={clash ? "line-through" : ""}>{slot}</span>
                          {clash && <span className="text-[8px] font-extrabold text-red-500">Booked</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <input
                  value={dineNote}
                  onChange={(e) => setDineNote(e.target.value)}
                  placeholder="Optional note (e.g. window seat, birthday)..."
                  className="h-10 w-full rounded-xl border border-stone-200 bg-white px-3 text-xs outline-none transition focus:border-orange-500"
                />
                {(() => {
                  const slotBlocked = myBookings.some(
                    (b) => b.bookingDate === dineDate && b.timeSlot.toLowerCase() === dineSlot.toLowerCase()
                  );
                  return (
                    <button
                      type="submit"
                      disabled={dineBusy || slotBlocked}
                      className="h-11 w-full rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 text-xs font-extrabold text-white shadow-md transition hover:from-orange-600 hover:to-amber-600 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      {slotBlocked
                        ? "Pick another time slot (already booked)"
                        : dineBusy
                          ? "Booking..."
                          : `Reserve Table (${dineGuests} guests • 20% Off)`}
                    </button>
                  );
                })()}
              </form>
            )}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};
