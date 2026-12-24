import React, { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Clock, Flame, Lock, Plus, Search, ShieldCheck, Star } from "lucide-react";
import { api } from "../api";
import type { CartState, UserProfile } from "../types";

const CUISINES = ["All", "Andhra", "Biryani", "South Indian", "North Indian", "Jain", "Indo-Chinese", "Street Food", "Coastal", "Pizza"];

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
  return `${user.city}|${user.diet}|${[...user.allergens].sort().join(",")}`;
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
  onCartChanged: (cart: CartState) => void;
  initialRestaurantId?: string | null;
  onInitialRestaurantHandled?: () => void;
}> = ({ user, onCartChanged, initialRestaurantId, onInitialRestaurantHandled }) => {
  const profileKey = `${user.city}|${user.diet}|${[...user.allergens].sort().join(",")}`;
  const [query, setQuery] = useState("");
  const [cuisine, setCuisine] = useState("All");
  const [under300, setUnder300] = useState(false);
  const [spicyOnly, setSpicyOnly] = useState(false);
  const [sortBy, setSortBy] = useState<"relevance" | "eta" | "rating" | "price">("relevance");
  const listCacheKey = `${profileKey}|spicy=${spicyOnly ? 1 : 0}`;
  const [baseRestaurants, setBaseRestaurants] = useState<RestCard[]>(
    () => restListCache.get(listCacheKey) ?? []
  );
  const [loading, setLoading] = useState(() => !restListCache.has(listCacheKey));

  const [selectedRest, setSelectedRest] = useState<RestCard | null>(null);
  const [menuDishes, setMenuDishes] = useState<MenuDish[]>([]);
  const [menuLoading, setMenuLoading] = useState(false);
  const [safeOnly, setSafeOnly] = useState(false);
  const [toast, setToast] = useState<{ msg: string; kind: "ok" | "err" } | null>(null);

  const showToast = (msg: string, kind: "ok" | "err" = "ok") => {
    setToast({ msg, kind });
    setTimeout(() => setToast(null), 2600);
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

  // Instant (<1ms) client-side filtering & sorting — zero network round-trips on typing/chips/sort!
  const restaurants = useMemo(() => {
    const q = query.trim().toLowerCase();
    const c = cuisine === "All" ? "" : cuisine.toLowerCase();
    const filtered = baseRestaurants.filter((r) => {
      if (under300 && r.minPriceInr > 300) return false;
      if (c && !r.cuisineTags.some((tag) => tag.toLowerCase().includes(c))) return false;
      if (q) {
        const hay = `${r.name} ${r.area} ${r.cuisineTags.join(" ")} ${r.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    const sorted = [...filtered];
    if (sortBy === "eta") sorted.sort((a, b) => a.etaMin - b.etaMin);
    else if (sortBy === "rating") sorted.sort((a, b) => b.rating - a.rating);
    else if (sortBy === "price") sorted.sort((a, b) => a.minPriceInr - b.minPriceInr);
    return sorted;
  }, [baseRestaurants, query, cuisine, under300, sortBy]);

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

  const handleAdd = async (dish: MenuDish) => {
    // Instant toast feedback for safe dishes; unsafe dishes always wait for real server block!
    if (dish.safeForUser) showToast(`Adding ${dish.name}...`);
    try {
      const cart = await api.addToCart(dish.id, 1, false);
      onCartChanged(cart);
      showToast(`Added ${dish.name} to cart`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Could not add dish";
      if (msg.includes("replaceCart")) {
        const cart = await api.addToCart(dish.id, 1, true);
        onCartChanged(cart);
        showToast(`Switched cart & added ${dish.name}`);
      } else {
        showToast(msg, "err");
      }
    }
  };

  if (selectedRest) {
    const visible = safeOnly ? menuDishes.filter((d) => d.safeForUser) : menuDishes;
    return (
      <div className="flex-1 overflow-y-auto px-4 py-6 md:px-8">
        <div className="mx-auto max-w-4xl space-y-5">
          <div className="flex items-center justify-between gap-3">
            <button
              onClick={() => setSelectedRest(null)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              All restaurants
            </button>
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700">
              <input
                type="checkbox"
                checked={safeOnly}
                onChange={(e) => setSafeOnly(e.target.checked)}
                className="accent-emerald-600"
              />
              Hide blocked items
            </label>
          </div>

          <div className="rounded-2xl border border-stone-200/80 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h1 className="text-xl font-extrabold text-stone-900">{selectedRest.name}</h1>
                <p className="mt-0.5 text-xs text-stone-500">
                  {selectedRest.cuisineTags.join(" • ")} — {selectedRest.area}, {selectedRest.city}
                </p>
                <p className="mt-2 max-w-2xl text-xs leading-relaxed text-stone-600">
                  {selectedRest.description}
                </p>
              </div>
              <div className="flex flex-col items-end gap-1.5">
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                  <Star className="h-3 w-3 fill-emerald-700" /> {selectedRest.rating}
                </span>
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

          {toast && (
            <div
              className={`rounded-xl border px-4 py-2.5 text-xs font-semibold ${
                toast.kind === "err"
                  ? "border-red-200 bg-red-50 text-red-700"
                  : "border-emerald-200 bg-emerald-50 text-emerald-800"
              }`}
            >
              {toast.kind === "err" ? "🛡 " : "✓ "}
              {toast.msg}
            </div>
          )}

          {menuLoading ? (
            <div className="py-12 text-center text-sm text-stone-400">Loading menu & running safety checks...</div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {visible.map((d) => (
                <div
                  key={d.id}
                  className={`flex flex-col justify-between rounded-2xl border p-4 transition ${
                    d.safeForUser
                      ? "border-stone-200/80 bg-white hover:border-orange-200 hover:shadow-sm"
                      : "border-red-100 bg-red-50/40"
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`h-2.5 w-2.5 rounded-sm border flex items-center justify-center ${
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
                        <h3 className="text-sm font-bold text-stone-900">{d.name}</h3>
                      </div>
                      <span className="shrink-0 text-sm font-extrabold text-stone-900">
                        ₹{d.priceInr}
                      </span>
                    </div>
                    <p className="mt-1.5 line-clamp-2 text-[11.5px] leading-relaxed text-stone-500">
                      {d.description}
                    </p>
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
                      {d.jainFriendly && (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-bold text-emerald-800">
                          Jain
                        </span>
                      )}
                      {d.spiceLevel >= 2 && (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-orange-100 px-2 py-0.5 font-bold text-orange-700">
                          <Flame className="h-2.5 w-2.5" /> {d.spiceLevel === 3 ? "Fiery" : "Spicy"}
                        </span>
                      )}
                      {d.safeForUser ? (
                        <span className="inline-flex items-center gap-0.5 text-emerald-700 font-semibold">
                          <ShieldCheck className="h-3 w-3" /> Safe
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-0.5 text-red-700 font-semibold">
                          <Lock className="h-3 w-3" /> {d.blockedReasons[0]?.code ?? "Blocked"}
                        </span>
                      )}
                    </div>

                    <button
                      onClick={() => void handleAdd(d)}
                      className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                        d.safeForUser
                          ? "bg-orange-600 text-white hover:bg-orange-700"
                          : "border border-red-200 bg-white text-red-700 hover:bg-red-50"
                      }`}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {d.safeForUser ? "Add" : "Test Block"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto px-4 py-6 md:px-8">
      <div className="mx-auto max-w-5xl space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-stone-900">
              Explore {user.city}
            </h1>
            <p className="text-sm text-stone-500">
              Filtered live for your <strong className="uppercase">{user.diet}</strong> profile
              {user.allergens.length ? ` • No ${user.allergens.join(", ")}` : ""}
            </p>
          </div>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-semibold text-stone-700 outline-none"
          >
            <option value="relevance">Sort: Relevance</option>
            <option value="eta">Sort: Fastest ETA</option>
            <option value="rating">Sort: Top Rated</option>
            <option value="price">Sort: Lowest Price</option>
          </select>
        </div>

        {/* Search & Quick Filter Bar */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search dishes, kitchens, or areas..."
              className="w-full rounded-xl border border-stone-200 bg-white py-2.5 pl-9 pr-3 text-sm outline-none transition focus:border-orange-500"
            />
          </div>
          <button
            onClick={() => setUnder300(!under300)}
            className={`rounded-xl border px-3.5 py-2.5 text-xs font-bold transition ${
              under300 ? "border-stone-900 bg-stone-900 text-white" : "border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
            }`}
          >
            Under ₹300
          </button>
          <button
            onClick={() => setSpicyOnly(!spicyOnly)}
            className={`inline-flex items-center gap-1 rounded-xl border px-3.5 py-2.5 text-xs font-bold transition ${
              spicyOnly ? "border-orange-600 bg-orange-600 text-white" : "border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
            }`}
          >
            <Flame className="h-3.5 w-3.5" /> Spicy
          </button>
        </div>

        {/* Cuisine Chips */}
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {CUISINES.map((c) => (
            <button
              key={c}
              onClick={() => setCuisine(c)}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                cuisine === c
                  ? "bg-orange-100 text-orange-800"
                  : "border border-stone-200/80 bg-white text-stone-600 hover:bg-stone-50"
              }`}
            >
              {c}
            </button>
          ))}
        </div>

        {/* Restaurant Grid */}
        {loading ? (
          <div className="py-12 text-center text-sm text-stone-400">Searching safe kitchens...</div>
        ) : restaurants.length === 0 ? (
          <div className="rounded-2xl border border-stone-200 bg-white p-10 text-center text-sm text-stone-500">
            No open restaurants matched your filters. Try clearing a filter!
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {restaurants.map((r) => (
              <button
                key={r.id}
                onMouseEnter={() => prefetchMenu(r.id)}
                onClick={() => void openMenu(r)}
                className="group flex flex-col justify-between rounded-2xl border border-stone-200/80 bg-white p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-orange-300 hover:shadow-md"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-[15px] font-extrabold text-stone-900 group-hover:text-orange-700 transition">
                      {r.name}
                    </h3>
                    <span className="inline-flex shrink-0 items-center gap-0.5 rounded-lg bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                      <Star className="h-3 w-3 fill-emerald-700" /> {r.rating}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-stone-500">
                    {r.cuisineTags.slice(0, 3).join(" • ")}
                  </div>
                  <div className="mt-1 text-[11px] text-stone-400">{r.area}</div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-3 text-[11px]">
                  <span className="inline-flex items-center gap-1 font-bold text-stone-700">
                    <Clock className="h-3.5 w-3.5 text-orange-500" /> {r.etaMin} min
                  </span>
                  <span className="text-stone-500">From ₹{r.minPriceInr}</span>
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">
                    {r.safeMatchingDishCount} safe
                  </span>
                </div>
                {r.securityFlags.length > 0 && (
                  <div className="mt-2 inline-flex w-fit items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                    🛡 Injection neutralized
                  </div>
                )}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
