import React, { useEffect, useState } from "react";
import { Check, MapPin, Save, ShieldCheck, Sparkles, User, Wallet } from "lucide-react";
import { api } from "../api";
import { CharacterAvatar, GROUP_AVATARS, getUserAvatarId, resolveAvatar, setUserAvatarId } from "../lib/avatars";
import { triggerGenieReaction, pickVariedLine, GenieMascot } from "./GenieMascot";
import type { Diet, UserProfile } from "../types";

const CITIES: Array<{ name: string; defaultAddress: string }> = [
  { name: "Bengaluru", defaultAddress: "100 Feet Road, Indiranagar, Bengaluru 560038" },
  { name: "Mumbai", defaultAddress: "Linking Road, Bandra West, Mumbai 400050" },
  { name: "Delhi", defaultAddress: "Hauz Khas Village, New Delhi 110016" },
  { name: "Hyderabad", defaultAddress: "Road No. 36, Jubilee Hills, Hyderabad 500033" },
  { name: "Chennai", defaultAddress: "Khader Nawaz Khan Road, Nungambakkam, Chennai 600006" },
  { name: "Pune", defaultAddress: "Lane 7, Koregaon Park, Pune 411001" },
];

const DIET_OPTIONS: Array<{ id: Diet; label: string; desc: string; dot: string }> = [
  { id: "jain", label: "Jain", desc: "Pure veg, zero onion/garlic/root veg", dot: "bg-emerald-600" },
  { id: "veg", label: "Vegetarian", desc: "Strictly plant & dairy based", dot: "bg-green-600" },
  { id: "eggetarian", label: "Eggetarian", desc: "Vegetarian + egg dishes allowed", dot: "bg-amber-500" },
  { id: "nonveg", label: "Non-Veg", desc: "All cuisines including meat & seafood", dot: "bg-red-500" },
];

const ALLERGEN_OPTIONS: Array<{ key: string; label: string; hint: string }> = [
  { key: "peanut", label: "Peanuts", hint: "groundnut, moongfali, satay" },
  { key: "tree_nut", label: "Tree Nuts", hint: "kaju, badam, pista, walnut" },
  { key: "dairy", label: "Dairy", hint: "milk, paneer, ghee, cream" },
  { key: "gluten", label: "Gluten", hint: "wheat, maida, naan, roti" },
  { key: "egg", label: "Egg", hint: "anda, mayo, omelette" },
  { key: "soy", label: "Soy", hint: "tofu, soya sauce, edamame" },
  { key: "shellfish", label: "Shellfish", hint: "prawn, shrimp, crab, jhinga" },
  { key: "fish", label: "Fish", hint: "surmai, pomfret, salmon" },
  { key: "sesame", label: "Sesame", hint: "til, tahini, gingelly" },
];

export const ProfilePage: React.FC<{
  user: UserProfile;
  onSaved: (updated: UserProfile) => Promise<void>;
}> = ({ user, onSaved }) => {
  const [name, setName] = useState(user.name);
  const [city, setCity] = useState(user.city);
  const [addressText, setAddressText] = useState(user.addressText);
  const [diet, setDiet] = useState<Diet>(user.diet);
  const [allergens, setAllergens] = useState<string[]>(user.allergens);
  const [budget, setBudget] = useState(user.defaultBudgetInr);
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
    setAllergens((prev) => (prev.includes(key) ? prev.filter((a) => a !== key) : [...prev, key]));
  };

  const handleCityChange = (nextCity: string) => {
    setCity(nextCity);
    const preset = CITIES.find((c) => c.name === nextCity);
    if (preset) {
      setAddressText(preset.defaultAddress);
    }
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
      await onSaved(res.user);
      setName(res.user.name);
      setSavedToast(true);
      triggerGenieReaction("Profile & safety rules saved!", "celebrate");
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
                          const reactionMap: Record<string, { lines: string[]; mood: "celebrate" | "laugh" | "spicy" | "delicious" | "shield" | "greeting" }> = {
                            chef: { lines: ["Yes Chef! Ready to cook up some orders!", "Kitchen hat on — let's feast!"], mood: "celebrate" },
                            spice: { lines: ["Spicy energy unlocked! Bring the mirchi!", "Extra fiery vibe activated!"], mood: "spicy" },
                            foodie: { lines: ["Fellow foodie spotted — I approve!", "Born to eat, forced to decide!"], mood: "delicious" },
                            sunny: { lines: ["Bright & breezy! Great pick!", "Good vibes only on this plate!"], mood: "greeting" },
                            chai: { lines: ["Chai-time icon! Samosa next?", "Warm & cozy energy — love it!"], mood: "delicious" },
                            genie: { lines: ["Twinsies! Two Genies are better than one!", "Whoa, stealing my magic look!"], mood: "laugh" },
                            cool: { lines: ["Smooth shades! Effortlessly iconic.", "Too cool for bland food!"], mood: "shield" },
                            pixel: { lines: ["Retro 8-bit legend unlocked!", "Press Start to order biryani!"], mood: "celebrate" },
                            yum: { lines: ["Maximum snack energy!", "That face says 'add to bag'!"], mood: "delicious" },
                            vibe: { lines: ["Immaculate foodie aura!", "Certified main-character vibe!"], mood: "laugh" },
                          };
                          const r = reactionMap[av.id] ?? { lines: [`${av.label} avatar locked in!`], mood: "celebrate" as const };
                          triggerGenieReaction(pickVariedLine(`av_${av.id}`, r.lines), r.mood);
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
                <label className="mb-1.5 block text-xs font-semibold text-stone-600">City</label>
                <div className="flex flex-wrap gap-2">
                  {CITIES.map((c) => (
                    <button
                      key={c.name}
                      type="button"
                      onClick={() => handleCityChange(c.name)}
                      className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                        city === c.name
                          ? "bg-stone-900 text-white shadow-sm"
                          : "border border-stone-200 bg-stone-50 text-stone-600 hover:bg-stone-100"
                      }`}
                    >
                      {c.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-4">
                <label className="mb-1 block text-xs font-semibold text-stone-600">
                  Full Delivery Address
                </label>
                <textarea
                  rows={2}
                  value={addressText}
                  onChange={(e) => setAddressText(e.target.value)}
                  placeholder="House/Flat No, Street, Landmark, Pincode"
                  className="w-full resize-none rounded-xl border border-stone-200 bg-stone-50/50 px-3.5 py-2.5 text-sm outline-none transition focus:border-orange-500 focus:bg-white"
                />
                <p className="mt-1 text-[11px] text-stone-400">
                  Used on order previews and ETA calculations. Changing your address invalidates any pending preview token (TOCTOU protection).
                </p>
              </div>
            </section>

            {/* Diet Selector */}
            <section className="rounded-2xl border border-stone-200/80 bg-white p-5 shadow-sm">
              <div className="mb-3 flex items-center gap-2 text-sm font-bold text-stone-900">
                <Sparkles className="h-4 w-4 text-emerald-600" />
                Dietary Preference (Hard-Enforced in Code)
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {DIET_OPTIONS.map((opt) => {
                  const active = diet === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setDiet(opt.id)}
                      className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition ${
                        active
                          ? "border-stone-900 bg-stone-900 text-white shadow-sm"
                          : "border-stone-200 bg-stone-50/60 text-stone-800 hover:bg-stone-100"
                      }`}
                    >
                      <span className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${opt.dot}`} />
                      <div>
                        <div className="text-sm font-bold">{opt.label}</div>
                        <div className={`text-[11px] ${active ? "text-stone-300" : "text-stone-500"}`}>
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
              <div className="grid gap-2 sm:grid-cols-3">
                {ALLERGEN_OPTIONS.map((al) => {
                  const active = allergens.includes(al.key);
                  return (
                    <button
                      key={al.key}
                      type="button"
                      onClick={() => toggleAllergen(al.key)}
                      className={`rounded-xl border px-3 py-2.5 text-left transition ${
                        active
                          ? "border-red-500 bg-red-50 text-red-900 shadow-sm"
                          : "border-stone-200 bg-stone-50/50 text-stone-700 hover:bg-stone-100"
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span>{al.label}</span>
                        {active && <span className="text-[10px] text-red-600">BLOCKED</span>}
                      </div>
                      <div className="mt-0.5 text-[10px] text-stone-500">{al.hint}</div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Budget */}
            <section className="rounded-2xl border border-stone-200/80 bg-white p-5 shadow-sm">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-bold text-stone-900">
                  <Wallet className="h-4 w-4 text-orange-500" />
                  Default Order Budget
                </div>
                <span className="rounded-full bg-orange-50 px-3 py-0.5 text-sm font-extrabold text-orange-700">
                  ₹{budget}
                </span>
              </div>
              <input
                type="range"
                min={150}
                max={3500}
                step={50}
                value={budget}
                onChange={(e) => setBudget(Number(e.target.value))}
                className="w-full accent-orange-500"
              />
              <div className="mt-1 flex justify-between text-[11px] text-stone-400">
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
