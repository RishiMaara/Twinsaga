import React, { useEffect, useState } from "react";
import { Check, Lock, MapPin, Save, ShieldCheck, Sparkles, User, Wallet } from "lucide-react";
import { api } from "../api";
import { CharacterAvatar, GROUP_AVATARS, getUserAvatarId, resolveAvatar, setUserAvatarId } from "../lib/avatars";
import { playAllergenSound, playAvatarSound, playBudgetTierSound, playCitySound, playDietSound, playSound } from "../lib/sounds";
import { triggerGenieReaction, pickVariedLine, GenieMascot } from "./GenieMascot";
import type { Diet, UserProfile } from "../types";

const CITIES: Array<{ name: string; defaultAddress: string; img: string; vibe: string }> = [
  { name: "Bengaluru", defaultAddress: "100 Feet Road, Indiranagar, Bengaluru 560038", img: "/images/city_bengaluru.jpg", vibe: "Garden City" },
  { name: "Mumbai", defaultAddress: "Linking Road, Bandra West, Mumbai 400050", img: "/images/city_mumbai.jpg", vibe: "Arabian Coast" },
  { name: "Delhi", defaultAddress: "Hauz Khas Village, New Delhi 110016", img: "/images/city_delhi.jpg", vibe: "India Gate" },
  { name: "Hyderabad", defaultAddress: "Road No. 36, Jubilee Hills, Hyderabad 500033", img: "/images/city_hyderabad.jpg", vibe: "Charminar" },
  { name: "Chennai", defaultAddress: "Khader Nawaz Khan Road, Nungambakkam, Chennai 600006", img: "/images/city_chennai.jpg", vibe: "Marina Coast" },
  { name: "Pune", defaultAddress: "Lane 7, Koregaon Park, Pune 411001", img: "/images/city_pune.jpg", vibe: "Sahyadri Hills" },
];

const DIET_OPTIONS: Array<{ id: Diet; label: string; desc: string; dot: string }> = [
  { id: "jain", label: "Jain", desc: "Pure veg, zero onion/garlic/root veg", dot: "bg-emerald-600" },
  { id: "veg", label: "Vegetarian", desc: "Strictly plant & dairy based", dot: "bg-green-600" },
  { id: "eggetarian", label: "Eggetarian", desc: "Vegetarian + egg dishes allowed", dot: "bg-amber-500" },
  { id: "nonveg", label: "Non-Veg", desc: "All cuisines including meat & seafood", dot: "bg-red-500" },
];

const ALLERGEN_OPTIONS: Array<{
  key: string;
  label: string;
  hint: string;
  icon: string;
  lightA: string;
  lightB: string;
  darkA: string;
}> = [
  { key: "peanut", label: "Peanuts", hint: "groundnut, moongfali, satay", icon: "🥜", lightA: "#fef3c7", lightB: "#fff7ed", darkA: "rgba(217, 119, 6, 0.26)" },
  { key: "tree_nut", label: "Tree Nuts", hint: "kaju, badam, pista, walnut", icon: "🌰", lightA: "#e7e5e4", lightB: "#fffbeb", darkA: "rgba(168, 162, 158, 0.22)" },
  { key: "dairy", label: "Dairy", hint: "milk, paneer, ghee, cream", icon: "🥛", lightA: "#e0f2fe", lightB: "#f0f9ff", darkA: "rgba(56, 189, 248, 0.22)" },
  { key: "gluten", label: "Gluten", hint: "wheat, maida, naan, roti", icon: "🌾", lightA: "#fef9c3", lightB: "#fffbeb", darkA: "rgba(234, 179, 8, 0.22)" },
  { key: "egg", label: "Egg", hint: "anda, mayo, omelette", icon: "🥚", lightA: "#ffedd5", lightB: "#fefce8", darkA: "rgba(251, 146, 60, 0.24)" },
  { key: "soy", label: "Soy", hint: "tofu, soya sauce, edamame", icon: "🫘", lightA: "#d1fae5", lightB: "#f7fee7", darkA: "rgba(16, 185, 129, 0.24)" },
  { key: "shellfish", label: "Shellfish", hint: "prawn, shrimp, crab, jhinga", icon: "🦐", lightA: "#ffe4e6", lightB: "#fff7ed", darkA: "rgba(244, 63, 94, 0.24)" },
  { key: "fish", label: "Fish", hint: "surmai, pomfret, salmon", icon: "🐟", lightA: "#cffafe", lightB: "#f0f9ff", darkA: "rgba(6, 182, 212, 0.24)" },
  { key: "sesame", label: "Sesame", hint: "til, tahini, gingelly", icon: "🥯", lightA: "#fef3c7", lightB: "#f5f5f4", darkA: "rgba(245, 158, 11, 0.2)" },
];

const DietComedyAvatar: React.FC<{ id: Diet; active: boolean }> = ({ id, active }) => (
  <span
    className={`relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl transition-transform duration-300 ${
      active ? "scale-110 avatar-bob" : "group-hover/diet:scale-105"
    } ${
      id === "jain"
        ? "bg-emerald-100"
        : id === "veg"
          ? "bg-green-100"
          : id === "eggetarian"
            ? "bg-amber-100"
            : "bg-red-100"
    }`}
  >
    <svg viewBox="0 0 64 64" className="h-10 w-10" aria-hidden="true">
      {id === "jain" && (
        <g>
          {/* Cute meditating lotus guru with halo */}
          <ellipse cx="32" cy="14" rx="13" ry="4" fill="none" stroke="#F59E0B" strokeWidth="2.5" />
          <circle cx="32" cy="34" r="15" fill="#FDE68A" />
          <path d="M23 33 Q26 29 29 33" stroke="#1C1917" strokeWidth="2.4" fill="none" strokeLinecap="round" />
          <path d="M35 33 Q38 29 41 33" stroke="#1C1917" strokeWidth="2.4" fill="none" strokeLinecap="round" />
          <path d="M27 40 Q32 45 37 40" stroke="#065F46" strokeWidth="2.2" fill="none" strokeLinecap="round" />
          <path d="M32 19 Q38 11 43 17 Q37 19 32 22 Z" fill="#10B981" />
          <ellipse cx="32" cy="52" rx="16" ry="5" fill="#34D399" />
        </g>
      )}
      {id === "veg" && (
        <g>
          {/* Cheerful broccoli/leaf hero */}
          <rect x="27" y="34" width="10" height="18" rx="4" fill="#86EFAC" />
          <circle cx="23" cy="26" r="11" fill="#16A34A" />
          <circle cx="32" cy="18" r="12" fill="#22C55E" />
          <circle cx="41" cy="26" r="11" fill="#15803D" />
          <circle cx="27" cy="27" r="2.6" fill="#1C1917" />
          <circle cx="37" cy="27" r="2.6" fill="#1C1917" />
          <circle cx="26.2" cy="26" r="0.9" fill="#FFFFFF" />
          <circle cx="36.2" cy="26" r="0.9" fill="#FFFFFF" />
          <path d="M27 33 Q32 39 37 33" stroke="#1C1917" strokeWidth="2.3" fill="none" strokeLinecap="round" />
        </g>
      )}
      {id === "eggetarian" && (
        <g>
          {/* Goofy sunny-side-up egg buddy */}
          <path d="M32 10 C48 10 56 24 54 38 C52 50 40 54 28 53 C14 52 8 40 12 27 C15 16 22 10 32 10 Z" fill="#FFFFFF" stroke="#E5E7EB" strokeWidth="2" />
          <circle cx="33" cy="34" r="12" fill="#FBBF24" />
          <circle cx="29" cy="32" r="2.2" fill="#1C1917" />
          <circle cx="37" cy="32" r="2.2" fill="#1C1917" />
          <path d="M29 38 Q33 43 37 38" stroke="#1C1917" strokeWidth="2.2" fill="none" strokeLinecap="round" />
          <ellipse cx="26" cy="36" rx="2.3" ry="1.4" fill="#FB7185" opacity="0.6" />
          <ellipse cx="40" cy="36" rx="2.3" ry="1.4" fill="#FB7185" opacity="0.6" />
        </g>
      )}
      {id === "nonveg" && (
        <g>
          {/* Sassy drumstick boss with shades */}
          <rect x="40" y="37" width="14" height="6" rx="3" fill="#FEF3C7" transform="rotate(38 44 40)" />
          <circle cx="51" cy="48" r="4.2" fill="#FEF3C7" />
          <circle cx="48" cy="51" r="4.2" fill="#FEF3C7" />
          <ellipse cx="29" cy="29" rx="19" ry="17" fill="#DC2626" />
          <ellipse cx="29" cy="27" rx="16" ry="13" fill="#EA580C" />
          <rect x="17" y="22" width="11" height="7" rx="2.5" fill="#1C1917" />
          <rect x="30" y="22" width="11" height="7" rx="2.5" fill="#1C1917" />
          <line x1="28" y1="25" x2="30" y2="25" stroke="#1C1917" strokeWidth="2.5" />
          <path d="M23 35 Q30 41 37 34" stroke="#FFFFFF" strokeWidth="2.4" fill="none" strokeLinecap="round" />
        </g>
      )}
    </svg>
  </span>
);

export const ProfilePage: React.FC<{
  user: UserProfile;
  onSaved: (updated: UserProfile) => void | Promise<void>;
}> = ({ user, onSaved }) => {
  const [name, setName] = useState(user.name);
  const [city, setCity] = useState(user.city);
  const [addressText, setAddressText] = useState(user.addressText);
  const [diet, setDiet] = useState<Diet>(user.diet);
  const [allergens, setAllergens] = useState<string[]>(user.allergens);
  const [budget, setBudget] = useState(user.defaultBudgetInr);
  const prevBudgetTierRef = React.useRef<"low" | "mid" | "high">(
    user.defaultBudgetInr < 500 ? "low" : user.defaultBudgetInr < 2000 ? "mid" : "high"
  );
  const [avatarId, setAvatarId] = useState<string>(() => getUserAvatarId(user.id, user.name));
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stats, setStats] = useState<{
    openRestaurants: number;
    totalDishes: number;
    safeDishes: number;
    blockedDishes: number;
    blockedByDiet: number;
    blockedByAllergen: number;
  } | null>(null);

  const allergensKey = [...user.allergens].sort().join(",");
  useEffect(() => {
    setName(user.name);
    setCity(user.city);
    setAddressText(user.addressText);
    setDiet(user.diet);
    setAllergens(user.allergens);
    setBudget(user.defaultBudgetInr);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id, user.name, user.city, user.addressText, user.diet, user.defaultBudgetInr, allergensKey]);

  const changedFields: string[] = [];
  if (name.trim() !== user.name.trim()) changedFields.push("Name");
  if (city !== user.city) changedFields.push(`City (${city})`);
  if (addressText.trim() !== user.addressText.trim()) changedFields.push("Address");
  if (diet !== user.diet) changedFields.push(`Diet (${diet})`);
  if ([...allergens].sort().join(",") !== allergensKey) changedFields.push(`Allergens (${allergens.length})`);
  if (Math.round(Number(budget) || 0) !== user.defaultBudgetInr) changedFields.push(`Budget (₹${budget})`);
  const isDirty = changedFields.length > 0;

  const handleReset = () => {
    setError(null);
    setName(user.name);
    setCity(user.city);
    setAddressText(user.addressText);
    setDiet(user.diet);
    setAllergens(user.allergens);
    setBudget(user.defaultBudgetInr);
  };

  useEffect(() => {
    let cancelled = false;
    api
      .getSafetyStats(city, diet, allergens)
      .then((res) => {
        if (!cancelled) setStats(res);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [city, diet, allergens]);

  const toggleAllergen = (key: string) => {
    playAllergenSound(key);
    setAllergens((prev) => (prev.includes(key) ? prev.filter((a) => a !== key) : [...prev, key]));
  };

  const handleCityChange = (nextCity: string) => {
    setCity(nextCity);
    playCitySound(nextCity);
    const preset = CITIES.find((c) => c.name === nextCity);
    if (preset) {
      setAddressText(preset.defaultAddress);
    }
    triggerGenieReaction(`Welcome to ${nextCity}! Switched to verified local zone.`, "greeting", undefined, true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError("Name cannot be empty.");
      return;
    }
    if (!addressText.trim()) {
      setError("Delivery address cannot be empty.");
      return;
    }
    setSaving(true);
    try {
      const res = await api.updateProfile({
        name: name.trim(),
        city,
        addressText: addressText.trim(),
        diet,
        allergens,
        defaultBudgetInr: Math.max(100, Math.round(Number(budget) || 500)),
      });
      void onSaved(res.user);
      setName(res.user.name);
      setSavedToast(true);
      triggerGenieReaction("Profile & safety rules saved!", "celebrate", "save");
      setTimeout(() => setSavedToast(false), 3000);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not save profile.";
      setError(msg);
      triggerGenieReaction(msg, "sad");
    } finally {
      setSaving(false);
    }
  };

  const safePct =
    stats && stats.totalDishes > 0 ? Math.round((stats.safeDishes / stats.totalDishes) * 100) : 0;

  return (
    <div className="flex-1 overflow-y-auto px-4 py-6 md:px-8">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <GenieMascot mood={isDirty ? "detective" : savedToast ? "celebrate" : "greeting"} size={56} showBadge />
            <div>
              <div className="mb-1 inline-flex items-center gap-1.5 rounded-full bg-orange-100 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-orange-700">
                <User className="h-3 w-3" />
                Account & Safety Engine
              </div>
              <h1 className="text-2xl font-extrabold tracking-tight text-stone-900">Your Profile</h1>
              <p className="text-sm text-stone-500">
                Changes sync instantly to the Commerce API, MCP server, and Genie guardrails.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {isDirty && !savedToast && (
              <span className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800">
                Unsaved changes
              </span>
            )}
            {savedToast && (
              <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1.5 text-xs font-bold text-emerald-800 shadow-sm">
                <Check className="h-4 w-4 text-emerald-600" />
                Profile &amp; safety rules saved!
              </div>
            )}
          </div>
        </div>

        <form onSubmit={handleSave} className="grid gap-6 lg:grid-cols-3">
          {/* Left 2 columns: Editable Form */}
          <div className="space-y-5 lg:col-span-2">
            {/* Identity & Address */}
            <section className="rounded-2xl border border-stone-200/80 bg-white p-5 shadow-sm">
              <div className="mb-4 flex items-center gap-2 text-sm font-bold text-stone-900">
                <MapPin className="h-4 w-4 text-orange-500" />
                Identity & Delivery Address
              </div>

              {/* Illustrated Avatar Picker (synced with sidebar profile!) */}
              <div className="mb-5 rounded-xl border border-stone-200/80 bg-stone-50/70 p-3.5">
                <div className="mb-2.5 flex items-center gap-3">
                  <CharacterAvatar avatar={resolveAvatar(name || user.name, avatarId)} name={name || user.name} sizeClass="h-12 w-12 shrink-0" />
                  <div>
                    <div className="text-xs font-extrabold text-stone-900">Your Profile Avatar</div>
                    <div className="text-[11px] text-stone-500">
                      Pick one of 10 illustrated characters for your sidebar &amp; chats.
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-5 gap-2 sm:grid-cols-10">
                  {GROUP_AVATARS.map((av) => {
                    const selected = av.id === avatarId;
                    return (
                      <button
                        key={av.id}
                        type="button"
                        onClick={() => {
                          setAvatarId(av.id);
                          setUserAvatarId(user.id, av.id);
                          playAvatarSound(av.id);
                          const reactionMap: Record<string, { lines: string[]; mood: "celebrate" | "laugh" | "spicy" | "delicious" | "shield" | "greeting" }> = {
                            adventurer_peach: { lines: ["Yes Chef! Ready to rule the kitchen!", "Chef hat on — five-star cravings incoming!", "Look who's plating tonight's feast!"], mood: "celebrate" },
                            adventurer_rose: { lines: ["Spicy energy unlocked! Bring the mirchi!", "Extra fiery vibe activated!", "Bold & blazing — love the Spice pick!"], mood: "spicy" },
                            big_smile: { lines: ["Fellow foodie spotted — total snack icon!", "Born to eat, forced to decide!", "That grin screams 'extra cheese'!"], mood: "delicious" },
                            lorelei: { lines: ["Bright & breezy! Great Sunny pick!", "Golden vibes only at this table!", "Instant sunshine energy unlocked!"], mood: "greeting" },
                            micah: { lines: ["Chai-time legend! Samosa next?", "Warm & cozy energy — love it!", "Chill Chai aura activated!"], mood: "delicious" },
                            bottts: { lines: ["Twinsies! Stealing my magic Genie look?", "Two Genies are better than one!", "Beep boop — wishes doubled!"], mood: "laugh" },
                            avataaars: { lines: ["Smooth shades! Effortlessly iconic.", "Too cool for bland food!", "Main-character vibes right there!"], mood: "shield" },
                            pixel: { lines: ["Retro 8-bit legend unlocked!", "Press Start to order biryani!", "+100 hunger points achieved!"], mood: "celebrate" },
                            fun_emoji: { lines: ["Maximum snack attack energy!", "That face literally says 'add to bag'!", "Pure yum mood unlocked!"], mood: "delicious" },
                            thumbs: { lines: ["Vibe check: 100/10!", "Immaculate foodie aura!", "Thumbs up for legendary taste!"], mood: "laugh" },
                          };
                          const r = reactionMap[av.id] ?? { lines: [`${av.label} suits you awesome!`], mood: "celebrate" as const };
                          triggerGenieReaction(pickVariedLine(`av_${av.id}`, r.lines), r.mood, undefined, true);
                        }}
                        title={av.label}
                        className={`flex flex-col items-center justify-center gap-1 rounded-xl border px-1 py-1.5 transition ${
                          selected
                            ? "border-orange-500 bg-orange-50 shadow-sm ring-1 ring-orange-400"
                            : "border-transparent bg-white hover:border-stone-200 hover:bg-stone-50"
                        }`}
                      >
                        <CharacterAvatar avatar={av} name={av.label} sizeClass="h-8 w-8 shrink-0" />
                        <span className="text-[9.5px] font-bold leading-none text-stone-600">
                          {av.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-stone-600">
                    Full Name
                  </label>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your name"
                    className="w-full rounded-xl border border-stone-200 bg-stone-50/50 px-3.5 py-2.5 text-sm font-medium outline-none transition focus:border-orange-500 focus:bg-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-stone-600">
                    Account Email
                  </label>
                  <input
                    disabled
                    value={user.email ?? "Ephemeral eval token user"}
                    className="w-full cursor-not-allowed rounded-xl border border-stone-200 bg-stone-100 px-3.5 py-2.5 text-sm text-stone-500"
                  />
                </div>
              </div>

              <div className="mt-4">
                <label className="mb-2 block text-xs font-semibold text-stone-600">City</label>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {CITIES.map((c) => {
                    const active = city === c.name;
                    return (
                      <button
                        key={c.name}
                        type="button"
                        onClick={() => handleCityChange(c.name)}
                        className={`group/city relative h-20 overflow-hidden rounded-2xl border text-left transition-all duration-200 active:scale-[0.97] ${
                          active
                            ? "border-orange-500 ring-2 ring-orange-400/60 shadow-lg shadow-orange-500/20"
                            : "border-stone-200/80 hover:-translate-y-0.5 hover:border-orange-300 hover:shadow-md"
                        }`}
                      >
                        <img
                          src={c.img}
                          alt={c.name}
                          className={`h-full w-full object-cover transition-transform duration-500 ${
                            active ? "scale-105" : "group-hover/city:scale-110"
                          }`}
                        />
                        <div
                          className={`absolute inset-0 transition-opacity ${
                            active
                              ? "bg-gradient-to-t from-black/80 via-black/35 to-orange-500/20"
                              : "bg-gradient-to-t from-black/75 via-black/30 to-black/10 group-hover/city:from-black/65"
                          }`}
                        />
                        {active && (
                          <span className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-orange-500 text-white shadow">
                            <Check className="h-3 w-3" />
                          </span>
                        )}
                        <div className="absolute bottom-2 left-2.5 right-2.5">
                          <div className="text-xs font-extrabold text-white drop-shadow">{c.name}</div>
                          <div className="text-[9.5px] font-semibold text-white/80 drop-shadow">{c.vibe}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mt-4">
                <div className="mb-1 flex items-center justify-between">
                  <label className="block text-xs font-semibold text-stone-600">
                    Delivery Address (Locked to {city})
                  </label>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 border border-emerald-200/80">
                    <Lock className="h-2.5 w-2.5" />
                    Dataset Verified
                  </span>
                </div>
                <div className="flex items-start gap-2.5 rounded-xl border border-stone-200 bg-stone-100/80 px-3.5 py-2.5 text-sm font-medium text-stone-700">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-orange-500" />
                  <span className="flex-1">{addressText}</span>
                </div>
                <p className="mt-1 text-[11px] text-stone-400">
                  Auto-assigned from your selected city so kitchen distances &amp; ETAs always match the official dataset. Pick another city above to switch delivery zones.
                </p>
              </div>
            </section>

            {/* Diet Selector */}
            <section className="rounded-2xl border border-stone-200/80 bg-white p-5 shadow-sm">
              <div className="mb-3 flex items-center gap-2 text-sm font-bold text-stone-900">
                <Sparkles className="h-4 w-4 text-emerald-600" />
                Dietary Preference (Hard-Enforced in Code)
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {DIET_OPTIONS.map((opt) => {
                  const active = diet === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setDiet(opt.id);
                        playDietSound(opt.id);
                        triggerGenieReaction(
                          pickVariedLine(`diet_${opt.id}`, [
                            `${opt.label} guard ON — strictly enforced!`,
                            `Got it! Only safe ${opt.label} eats from now on.`,
                            `${opt.label} hero mode activated!`,
                          ]),
                          opt.id === "nonveg" ? "spicy" : "shield",
                          undefined,
                          true
                        );
                      }}
                      className={`group/diet flex items-center gap-3.5 rounded-2xl border p-3.5 text-left transition-all active:scale-[0.98] ${
                        active
                          ? "border-orange-500 bg-stone-900 text-white shadow-md shadow-orange-500/15"
                          : "border-stone-200 bg-stone-50/60 text-stone-800 hover:-translate-y-0.5 hover:border-orange-300 hover:bg-white hover:shadow-sm"
                      }`}
                    >
                      <DietComedyAvatar id={opt.id} active={active} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 text-sm font-extrabold">
                          <span className={`h-2 w-2 rounded-full ${opt.dot}`} />
                          {opt.label}
                        </div>
                        <div className={`mt-0.5 text-[11px] leading-snug ${active ? "text-stone-300" : "text-stone-500"}`}>
                          {opt.desc}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Allergens */}
            <section className="rounded-2xl border border-stone-200/80 bg-white p-5 shadow-sm">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-bold text-stone-900">
                  <ShieldCheck className="h-4 w-4 text-red-600" />
                  Blocked Allergens (with Indian Synonym Scanning)
                </div>
                <span className="text-xs font-semibold text-stone-500">
                  {allergens.length} blocked
                </span>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-3">
                {ALLERGEN_OPTIONS.map((al) => {
                  const active = allergens.includes(al.key);
                  return (
                    <button
                      key={al.key}
                      type="button"
                      onClick={() => toggleAllergen(al.key)}
                      style={
                        active
                          ? undefined
                          : ({
                              "--al-light-a": al.lightA,
                              "--al-light-b": al.lightB,
                              "--al-dark-a": al.darkA,
                            } as React.CSSProperties)
                      }
                      className={`group/al relative overflow-hidden rounded-2xl border px-3 py-3 text-left transition-all active:scale-[0.97] ${
                        active
                          ? "allergen-card-blocked shadow-sm shadow-red-500/20"
                          : "allergen-card border-stone-200 hover:-translate-y-0.5 hover:border-orange-300 hover:shadow-sm"
                      }`}
                    >
                      {/* Tasteful ingredient watermark matching allergen name */}
                      <span
                        aria-hidden="true"
                        className={`pointer-events-none absolute -bottom-1.5 -right-1 text-4xl select-none transition-transform duration-300 group-hover/al:scale-125 group-hover/al:-rotate-12 ${
                          active ? "opacity-35" : "opacity-30"
                        }`}
                      >
                        {al.icon}
                      </span>
                      <div className="relative z-10 flex items-center justify-between text-xs font-extrabold">
                        <span className="flex items-center gap-1.5">
                          <span className="text-sm">{al.icon}</span>
                          {al.label}
                        </span>
                        {active && (
                          <span className="rounded-full bg-red-600 px-1.5 py-0.5 text-[8.5px] font-black text-white shadow-sm">
                            BLOCKED
                          </span>
                        )}
                      </div>
                      <div className="allergen-hint relative z-10 mt-1 pr-6 text-[10px] leading-snug">
                        {al.hint}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Budget Slider with REAL Riding GenieMascot directly centered on track! */}
            <section className="rounded-2xl border border-stone-200/80 bg-white p-5 shadow-sm">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-stone-900">
                  <Wallet className="h-4 w-4 text-orange-500" />
                  Default Order Budget
                </div>
                <span className="rounded-full bg-orange-50 px-3 py-0.5 text-sm font-extrabold text-orange-700">
                  ₹{budget}
                </span>
              </div>

              {(() => {
                const pct = Math.max(0, Math.min(100, ((budget - 150) / (3500 - 150)) * 100));
                const genieMood = budget < 500 ? "question" : budget < 2000 ? "greeting" : "money";
                return (
                  <div className="relative mx-3 my-4 flex h-12 items-center select-none">
                    {/* Track line */}
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-stone-200">
                      <div
                        className={`h-full rounded-full ${
                          budget < 500
                            ? "bg-gradient-to-r from-sky-400 to-orange-400"
                            : budget < 2000
                              ? "bg-gradient-to-r from-emerald-400 to-orange-500"
                              : "bg-gradient-to-r from-amber-400 via-orange-500 to-red-500"
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    {/* Real GenieMascot directly riding the track center (zero lag, zero crude circle!) */}
                    <div
                      className="pointer-events-none absolute top-1/2 z-10 -translate-x-1/2 -translate-y-1/2"
                      style={{ left: `${pct}%` }}
                    >
                      <GenieMascot mood={genieMood} size={46} />
                    </div>
                    {/* Full-area native range input on top for buttery-smooth drag/keyboard */}
                    <input
                      type="range"
                      min={150}
                      max={3500}
                      step={50}
                      value={budget}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setBudget(val);
                        const nextTier = val < 500 ? "low" : val < 2000 ? "mid" : "high";
                        if (nextTier !== prevBudgetTierRef.current) {
                          prevBudgetTierRef.current = nextTier;
                          playBudgetTierSound(nextTier);
                        } else {
                          playSound("tick");
                        }
                      }}
                      aria-label="Default order budget in rupees"
                      className="absolute inset-0 z-20 h-full w-full cursor-grab opacity-0 active:cursor-grabbing"
                    />
                  </div>
                );
              })()}
              <div className="mt-2 flex justify-between text-[11px] text-stone-400">
                <span>₹150</span>
                <span>Orders above ₹2,000 always trigger extra confirmation</span>
                <span>₹3,500</span>
              </div>
            </section>
          </div>

          {/* Right sticky Live Safety Impact Panel */}
          <div className="space-y-4 lg:sticky lg:top-6 lg:self-start">
            <div className="rounded-2xl border border-stone-200/80 bg-white p-5 shadow-sm">
              <div className="text-xs font-bold uppercase tracking-wider text-stone-500">
                Live Guardrail Impact
              </div>
              <div className="mt-1 text-lg font-extrabold text-stone-900">
                {city} Catalog Preview
              </div>

              {stats ? (
                <div className="mt-4 space-y-3">
                  <div className="flex items-end justify-between">
                    <div>
                      <div className="text-3xl font-extrabold text-emerald-700">
                        {stats.safeDishes}
                      </div>
                      <div className="text-xs text-stone-500">
                        safe dishes across {stats.openRestaurants} open kitchens
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-bold text-stone-700">{safePct}%</div>
                      <div className="text-[10px] text-stone-400">accessible</div>
                    </div>
                  </div>

                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-stone-100">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-green-600 transition-all duration-300"
                      style={{ width: `${safePct}%` }}
                    />
                  </div>

                  <div className="space-y-1.5 border-t border-stone-100 pt-3 text-xs">
                    <div className="flex justify-between text-stone-600">
                      <span>Total available dishes</span>
                      <span className="font-bold text-stone-900">{stats.totalDishes}</span>
                    </div>
                    <div className="flex justify-between text-stone-600">
                      <span>Blocked by diet ({diet})</span>
                      <span className="font-bold text-red-600">{stats.blockedByDiet}</span>
                    </div>
                    <div className="flex justify-between text-stone-600">
                      <span>Blocked by allergens</span>
                      <span className="font-bold text-red-600">{stats.blockedByAllergen}</span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="mt-4 text-xs text-stone-400">Calculating catalog safety...</div>
              )}

              <p className="mt-4 rounded-xl bg-stone-50 px-3 py-2 text-[11px] text-stone-500 border border-stone-100">
                Edit any field on the left, then click <strong>Save &amp; Apply</strong> in the bottom bar.
              </p>
            </div>
          </div>

          {/* Single Floating Sticky Bottom Save Bar */}
          <div className="sticky bottom-3 z-20 lg:col-span-3">
            <div
              className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 transition-all duration-200 ${
                error
                  ? "border-red-300 bg-red-50/95 text-red-900 shadow-lg backdrop-blur"
                  : isDirty
                    ? "border-stone-800 bg-stone-900/95 text-white shadow-2xl backdrop-blur"
                    : savedToast
                      ? "border-emerald-200 bg-emerald-50/95 text-emerald-900 shadow-lg backdrop-blur"
                      : "border-stone-200/80 bg-white/90 text-stone-500 shadow-sm backdrop-blur"
              }`}
            >
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-xs">
                {error ? (
                  <span className="font-semibold text-red-700">⚠ {error}</span>
                ) : isDirty ? (
                  <>
                    <span className="font-bold text-orange-300">Unsaved:</span>
                    {changedFields.map((label) => (
                      <span
                        key={label}
                        className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold text-stone-100"
                      >
                        {label}
                      </span>
                    ))}
                  </>
                ) : savedToast ? (
                  <span className="inline-flex items-center gap-1.5 font-bold">
                    <Check className="h-4 w-4 text-emerald-600" />
                    Profile &amp; safety rules saved and synced!
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <span className="h-2 w-2 rounded-full bg-emerald-500" />
                    All profile changes synced
                  </span>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {isDirty && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleReset}
                    className={`rounded-xl border px-3.5 py-2 text-xs font-semibold transition disabled:opacity-50 ${
                      error
                        ? "border-red-200 bg-white text-red-700 hover:bg-red-100"
                        : "border-white/15 bg-white/10 text-stone-200 hover:bg-white/20"
                    }`}
                  >
                    Reset
                  </button>
                )}
                <button
                  type="submit"
                  disabled={saving || !isDirty}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-5 py-2 text-xs font-extrabold transition disabled:opacity-45 ${
                    isDirty
                      ? "bg-gradient-to-r from-orange-500 to-amber-500 text-white shadow-lg shadow-orange-500/30 hover:from-orange-600 hover:to-amber-600"
                      : "bg-stone-200 text-stone-500"
                  }`}
                >
                  <Save className="h-3.5 w-3.5" />
                  {saving ? "Saving..." : isDirty ? "Save & Apply" : "Saved"}
                </button>
              </div>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
