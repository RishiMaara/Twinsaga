import React, { useEffect, useState } from "react";

// ── Exact, diet-accurate dish photos for ALL 46 unique base dishes in twiggy_genie_v1 ──
// Sources: Wikimedia Commons canonical dish photos + verified Unsplash fallbacks (zero cuisine override!).
const EXACT_DISH_PHOTOS: Record<string, string> = {
  "aloo paratha": "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/1e/Triangle_paratha_%28cropped%29.JPG/960px-Triangle_paratha_%28cropped%29.JPG",
  "bhel puri": "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/45/Behael_Puri_%286105489342%29.jpg/960px-Behael_Puri_%286105489342%29.jpg",
  "butter chicken": "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/41/Butter_Chicken_%26_Butter_Naan_-_Home_-_Chandigarh_-_India_-_0006.jpg/960px-Butter_Chicken_%26_Butter_Naan_-_Home_-_Chandigarh_-_India_-_0006.jpg",
  "chettinad chicken": "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/db/Chettinad_Chicken_Fry-Home-AndhraPradesh-005.jpg/960px-Chettinad_Chicken_Fry-Home-AndhraPradesh-005.jpg",
  "chicken kathi roll": "https://thumb.wikimedia.org/wikipedia/commons/thumb/f/fc/Kolkata_Rolls.jpg/960px-Kolkata_Rolls.jpg",
  "chilli paneer": "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/2c/Chilly_Paneer_01.jpg/960px-Chilly_Paneer_01.jpg",
  "chocolate brownie": "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/68/Chocolatebrownie.JPG/960px-Chocolatebrownie.JPG",
  "chole bhature": "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/9e/Chole_Bhature_from_Nagpur.JPG/960px-Chole_Bhature_from_Nagpur.JPG",
  "crab masala": "https://upload.wikimedia.org/wikipedia/commons/6/64/Caril_de_caranguejo.jpg",
  "dabeli": "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/62/Daabeli.JPG/960px-Daabeli.JPG",
  "dal makhani": "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/69/Punjabi_style_Dal_Makhani.jpg/960px-Punjabi_style_Dal_Makhani.jpg",
  "egg biryani": "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c8/Hyderabadi_egg_biryani.jpg/960px-Hyderabadi_egg_biryani.jpg",
  "egg fried rice": "https://images.unsplash.com/photo-1603133872878-684f208fb84b?auto=format&fit=crop&w=600&q=75",
  "fish fry": "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/26/Bolenjir_Rava_Fry_%28Semolina-Coated_Crispy_Silverbelly_Fish_Fry%29.jpg/960px-Bolenjir_Rava_Fry_%28Semolina-Coated_Crispy_Silverbelly_Fish_Fry%29.jpg",
  "fruit custard": "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/1f/Custard.jpg/960px-Custard.jpg",
  "grilled chicken bowl": "https://images.unsplash.com/photo-1599487488170-d11ec9c172f0?auto=format&fit=crop&w=600&q=75",
  "gulab jamun": "https://upload.wikimedia.org/wikipedia/commons/c/c1/Gulab-jamun-wallpaper-1.jpg",
  "hyderabadi chicken biryani": "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/7c/Hyderabadi_Chicken_Biryani.jpg/960px-Hyderabadi_Chicken_Biryani.jpg",
  "idli sambar": "https://upload.wikimedia.org/wikipedia/commons/1/11/Idli_Sambar.JPG",
  "jeera rice": "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/5e/Jeera-rice.JPG/960px-Jeera-rice.JPG",
  "kadai paneer": "https://upload.wikimedia.org/wikipedia/commons/7/7d/Kadai_Paneer-Delhi-12.jpg",
  "kung pao chicken": "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c2/Kung-pao-shanghai.jpg/960px-Kung-pao-shanghai.jpg",
  "lemon rice": "https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f4/Chitranna_and_Payasa.jpg/960px-Chitranna_and_Payasa.jpg",
  "masala dosa": "https://thumb.wikimedia.org/wikipedia/commons/thumb/b/ba/Masala_Dosa_2023.jpg/960px-Masala_Dosa_2023.jpg",
  "medu vada": "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/1b/Medu_Vada.JPG/960px-Medu_Vada.JPG",
  "millet khichdi": "https://upload.wikimedia.org/wikipedia/commons/6/63/Dall_Khichdi.jpg",
  "mutton biryani": "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/1a/Kolkata_mutton_biryani.jpg/960px-Kolkata_mutton_biryani.jpg",
  "mysore masala dosa": "https://thumb.wikimedia.org/wikipedia/commons/thumb/b/ba/Masala_Dosa_2023.jpg/960px-Masala_Dosa_2023.jpg",
  "paneer biryani": "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/5a/%22Hyderabadi_Dum_Biryani%22.jpg/960px-%22Hyderabadi_Dum_Biryani%22.jpg",
  "paneer butter masala": "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ad/Shahi_panner.jpg/960px-Shahi_panner.jpg",
  "paneer tikka salad": "https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f2/Paneer_tikka.jpg/960px-Paneer_tikka.jpg",
  "pani puri": "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e9/Pani_Puri1.JPG/960px-Pani_Puri1.JPG",
  "pav bhaji": "https://upload.wikimedia.org/wikipedia/commons/4/4a/Bambayya_Pav_bhaji.jpg",
  "peanut chikki": "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/6c/Peanut_Chikki.JPG/960px-Peanut_Chikki.JPG",
  "prawn curry": "https://images.unsplash.com/photo-1559737558-2f5a35f4523b?auto=format&fit=crop&w=600&q=75",
  "quinoa salad": "https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=600&q=75",
  "rasmalai": "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ae/Ras_Malai_2.JPG/960px-Ras_Malai_2.JPG",
  "rava upma": "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/86/A_photo_of_Upma.jpg/960px-A_photo_of_Upma.jpg",
  "rogan josh": "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/67/Rogan_Josh_Kashmiri.jpg/960px-Rogan_Josh_Kashmiri.jpg",
  "schezwan fried rice": "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c9/Veg_fried_rice_2.jpg/960px-Veg_fried_rice_2.jpg",
  "sprouts chaat": "https://images.unsplash.com/photo-1540420773420-3366772f4999?auto=format&fit=crop&w=600&q=75",
  "vada pav": "https://thumb.wikimedia.org/wikipedia/commons/thumb/4/4e/Vada_Pav-Indian_street_food.JPG/960px-Vada_Pav-Indian_street_food.JPG",
  "veg dum biryani": "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/5a/%22Hyderabadi_Dum_Biryani%22.jpg/960px-%22Hyderabadi_Dum_Biryani%22.jpg",
  "veg hakka noodles": "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e4/Veg_noodles_made_by_me.jpg/960px-Veg_noodles_made_by_me.jpg",
  "veg manchurian": "/images/dish_veg_manchurian.jpg",
  "veg thali (coastal)": "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e7/%270%27_A_thali%2C_meal_served_in_India.jpg/960px-%270%27_A_thali%2C_meal_served_in_India.jpg",
  "veg thali": "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e7/%270%27_A_thali%2C_meal_served_in_India.jpg/960px-%270%27_A_thali%2C_meal_served_in_India.jpg",
};

const FALLBACK_DISH_PHOTOS: Record<string, string> = {
  thali: "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e7/%270%27_A_thali%2C_meal_served_in_India.jpg/960px-%270%27_A_thali%2C_meal_served_in_India.jpg",
  biryani: "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/5a/%22Hyderabadi_Dum_Biryani%22.jpg/960px-%22Hyderabadi_Dum_Biryani%22.jpg",
  dosa: "https://thumb.wikimedia.org/wikipedia/commons/thumb/b/ba/Masala_Dosa_2023.jpg/960px-Masala_Dosa_2023.jpg",
  idli: "https://upload.wikimedia.org/wikipedia/commons/1/11/Idli_Sambar.JPG",
  paneer: "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ad/Shahi_panner.jpg/960px-Shahi_panner.jpg",
  noodles: "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e4/Veg_noodles_made_by_me.jpg/960px-Veg_noodles_made_by_me.jpg",
  fried_rice: "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c9/Veg_fried_rice_2.jpg/960px-Veg_fried_rice_2.jpg",
  salad: "https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=600&q=75",
  dessert: "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ae/Ras_Malai_2.JPG/960px-Ras_Malai_2.JPG",
  seafood: "https://images.unsplash.com/photo-1559737558-2f5a35f4523b?auto=format&fit=crop&w=600&q=75",
  chicken: "https://images.unsplash.com/photo-1599487488170-d11ec9c172f0?auto=format&fit=crop&w=600&q=75",
  curry: "https://thumb.wikimedia.org/wikipedia/commons/thumb/6/69/Punjabi_style_Dal_Makhani.jpg/960px-Punjabi_style_Dal_Makhani.jpg",
};

// ── Distinct vibrant salad/bowl alternates so Regular / Large / Special / Combo NEVER share the same photo! ──
const VARIANT_SALAD_PHOTOS: Record<string, string> = {
  regular: "https://images.unsplash.com/photo-1540420773420-3366772f4999?auto=format&fit=crop&w=600&q=75",
  large: "https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=600&q=75",
  special: "https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=600&q=75",
  combo: "https://images.unsplash.com/photo-1482049016688-2d3e1b311543?auto=format&fit=crop&w=600&q=75",
};

// ── 20 genuinely UNIQUE modern restaurant cover photos (7 local studio + 13 verified Unsplash HTTP 200) ──
// Every city in twiggy_genie_v1 has ≤20 restaurants, so mapping by index guarantees ZERO duplicate covers per city!
const UNIQUE_RESTAURANT_COVERS: string[] = [
  "/images/rest_south_indian.jpg",
  "/images/rest_biryani.jpg",
  "/images/rest_healthy_cafe.jpg",
  "/images/rest_coastal.jpg",
  "/images/rest_street_express.jpg",
  "/images/rest_indo_chinese.jpg",
  "/images/rest_dessert_boutique.jpg",
  "https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=900&q=80",
  "https://images.unsplash.com/photo-1552566626-52f8b828add9?auto=format&fit=crop&w=900&q=80",
  "https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=900&q=80",
  "https://images.unsplash.com/photo-1414235077428-338989a2e8c0?auto=format&fit=crop&w=900&q=80",
  "https://images.unsplash.com/photo-1559339352-11d035aa65de?auto=format&fit=crop&w=900&q=80",
  "https://images.unsplash.com/photo-1537047902294-62a40c20a6ae?auto=format&fit=crop&w=900&q=80",
  "https://images.unsplash.com/photo-1521017432531-fbd92d768814?auto=format&fit=crop&w=900&q=80",
  "https://images.unsplash.com/photo-1554118811-1e0d58224f24?auto=format&fit=crop&w=900&q=80",
  "https://images.unsplash.com/photo-1466978913421-dad2ebd01d17?auto=format&fit=crop&w=900&q=80",
  "https://images.unsplash.com/photo-1551632436-cbf8dd35adfa?auto=format&fit=crop&w=900&q=80",
  "https://images.unsplash.com/photo-1514933651103-005eec06c04b?auto=format&fit=crop&w=900&q=80",
  "https://images.unsplash.com/photo-1544148103-0773bf10d330?auto=format&fit=crop&w=900&q=80",
  "https://images.unsplash.com/photo-1556745750-68295fefafc5?auto=format&fit=crop&w=900&q=80",
];

export type DishVariantKind = "regular" | "large" | "special" | "combo" | "standard";

export function getDishVariantInfo(raw: string): {
  kind: DishVariantKind;
  label: string | null;
  badgeClass: string;
  frameClass: string;
  imgClass: string;
} {
  const m = raw.match(/\((Regular|Large|Special|Combo)\)/i);
  const kind = (m ? m[1].toLowerCase() : "standard") as DishVariantKind;
  switch (kind) {
    case "large":
      return {
        kind,
        label: "LARGE • 1.4×",
        badgeClass: "bg-orange-600 text-white shadow-sm",
        frameClass: "ring-2 ring-orange-400/70 shadow-md shadow-orange-500/15",
        imgClass: "scale-125 object-center contrast-105 saturate-110",
      };
    case "special":
      return {
        kind,
        label: "★ SPECIAL",
        badgeClass: "bg-gradient-to-r from-amber-400 to-yellow-300 text-stone-950 border border-amber-500/80 shadow-md",
        frameClass: "ring-2 ring-amber-400 shadow-md shadow-amber-500/30",
        imgClass: "scale-110 object-top saturate-125 contrast-110 brightness-105",
      };
    case "combo":
      return {
        kind,
        label: "COMBO",
        badgeClass: "bg-emerald-600 text-white shadow-sm",
        frameClass: "ring-2 ring-emerald-400/70",
        imgClass: "scale-105 object-bottom saturate-115",
      };
    case "regular":
      return {
        kind,
        label: "REG",
        badgeClass: "bg-stone-900/80 text-white",
        frameClass: "ring-1 ring-stone-200",
        imgClass: "scale-100 object-center",
      };
    default:
      return {
        kind: "standard",
        label: null,
        badgeClass: "",
        frameClass: "",
        imgClass: "scale-100 object-center",
      };
  }
}

function stripDishVariant(raw: string): string {
  return raw
    .replace(/\s*\((Regular|Large|Special|Combo|Small|Medium)\)\s*$/i, "")
    .trim()
    .toLowerCase();
}

export function getDishImageUrl(name: string, _cuisine?: string): string {
  const base = stripDishVariant(name);
  const variant = getDishVariantInfo(name).kind;
  // Give salad/sprouts/quinoa bowls genuinely DIFFERENT photos for Regular vs Large vs Special vs Combo!
  if (/\b(sprouts?|quinoa|salads?)\b/.test(base) && VARIANT_SALAD_PHOTOS[variant]) {
    return VARIANT_SALAD_PHOTOS[variant];
  }
  // 1. Exact dish match first (NEVER let restaurant cuisine override dish name!)
  if (EXACT_DISH_PHOTOS[base]) return EXACT_DISH_PHOTOS[base];
  for (const [key, url] of Object.entries(EXACT_DISH_PHOTOS)) {
    if (base.includes(key)) return url;
  }

  // 2. Careful keyword fallback strictly from dish name only (veg-safe priority!)
  if (/\bthali\b/.test(base)) return FALLBACK_DISH_PHOTOS.thali;
  if (/\b(biryani|pulao|pulav)\b/.test(base)) return FALLBACK_DISH_PHOTOS.biryani;
  if (/\b(dosa|uttapam)\b/.test(base)) return FALLBACK_DISH_PHOTOS.dosa;
  if (/\b(idli|vada|upma|pongal)\b/.test(base)) return FALLBACK_DISH_PHOTOS.idli;
  if (/\b(salad|quinoa|sprout|khichdi|healthy)\b/.test(base)) return FALLBACK_DISH_PHOTOS.salad;
  if (/\b(fried\s*rice|jeera\s*rice|lemon\s*rice)\b/.test(base)) return FALLBACK_DISH_PHOTOS.fried_rice;
  if (/\b(noodle|hakka|chowmein)\b/.test(base)) return FALLBACK_DISH_PHOTOS.noodles;
  if (/\b(paneer|kofta|palak)\b/.test(base)) return FALLBACK_DISH_PHOTOS.paneer;
  if (/\b(gulab|rasmalai|custard|brownie|chikki|dessert|sweet)\b/.test(base)) return FALLBACK_DISH_PHOTOS.dessert;
  if (/\b(prawn|shrimp|fish|crab|lobster|surmai|pomfret)\b/.test(base)) return FALLBACK_DISH_PHOTOS.seafood;
  if (/\b(chicken|mutton|lamb|kebab|rogan)\b/.test(base)) return FALLBACK_DISH_PHOTOS.chicken;
  return FALLBACK_DISH_PHOTOS.curry;
}

export function getRestaurantImageUrl(
  name: string,
  _cuisineTags?: string[],
  restaurantId?: string
): string {
  const idMatch = (restaurantId ?? "").match(/(\d+)/);
  if (idMatch) {
    // R001..R120 step by 6 per city -> floor((n - 1) / 6) % 20 gives ALL 20 restaurants in every city a UNIQUE cover!
    const n = Math.max(1, Number(idMatch[1]));
    const citySlot = Math.floor((n - 1) / 6);
    const offset = (n - 1) % 6;
    return UNIQUE_RESTAURANT_COVERS[(citySlot + offset * 3) % UNIQUE_RESTAURANT_COVERS.length];
  }
  const s = name.toLowerCase();
  let hash = 0;
  for (let i = 0; i < s.length; i++) hash = (hash * 31 + s.charCodeAt(i)) >>> 0;
  return UNIQUE_RESTAURANT_COVERS[hash % UNIQUE_RESTAURANT_COVERS.length];
}

export const FoodImage: React.FC<{
  src: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}> = ({ src, alt, className = "", fallbackLabel }) => {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (failed) {
    return (
      <div
        className={`flex items-center justify-center bg-gradient-to-br from-orange-100 via-amber-50 to-stone-100 text-orange-700 font-bold select-none ${className}`}
        aria-label={alt}
      >
        <span className="text-lg" role="img" aria-hidden="true">
          🍽️
        </span>
        {fallbackLabel && <span className="sr-only">{fallbackLabel}</span>}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className={`object-cover bg-stone-100 ${className}`}
    />
  );
};
