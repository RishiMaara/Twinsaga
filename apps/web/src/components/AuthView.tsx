import React, { useState } from "react";
import { ShieldCheck, Sparkles, UtensilsCrossed } from "lucide-react";
import { api, setStoredToken } from "../api";
import type { UserProfile } from "../types";

const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];
const COMMON_ALLERGENS = ["peanut", "tree_nut", "dairy", "gluten", "egg", "soy", "shellfish", "fish", "sesame"];

export const AuthView: React.FC<{ onAuthenticated: (user: UserProfile, isQuickDemo?: boolean) => void }> = ({ onAuthenticated }) => {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("demo@twiggy.app");
  const [password, setPassword] = useState("twiggy123");
  const [name, setName] = useState("");
  const [diet, setDiet] = useState("veg");
  const [city, setCity] = useState("Bengaluru");
  const [addressText, setAddressText] = useState("");
  const [budget, setBudget] = useState(500);
  const [allergens, setAllergens] = useState<string[]>(["peanut"]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res =
        mode === "login"
          ? await api.login(email, password)
          : await api.signup({
              name,
              email,
              password,
              diet,
              allergens,
              defaultBudgetInr: budget,
              city,
              addressText: addressText.trim() || undefined,
            });
      setStoredToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setBusy(false);
    }
  };

  const handleDemoQuick = async () => {
    setError(null);
    setBusy(true);
    try {
      const res = await api.login("demo@twiggy.app", "twiggy123");
      setStoredToken(res.token);
      onAuthenticated(res.user, true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Demo login failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-shell min-h-screen bg-[#FBF8F3] px-4 py-10 flex items-center justify-center transition-colors duration-300">
      <div className="grid w-full max-w-5xl overflow-hidden rounded-3xl border border-stone-200/80 bg-white shadow-xl md:grid-cols-5">
        {/* Left brand showcase */}
        <div className="relative flex flex-col justify-between bg-gradient-to-br from-[#1C1917] via-[#292524] to-[#431407] p-8 text-white md:col-span-2">
          <div>
            <div className="mb-8 flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-twiggy-500 shadow-lg shadow-twiggy-500/30">
                <UtensilsCrossed className="h-5 w-5 text-white" />
              </div>
              <div>
                <div className="text-xl font-extrabold tracking-tight">Twiggy Genie</div>
                <div className="text-[11px] font-medium uppercase tracking-widest text-orange-300/90">
                  MCP-Native Food AI
                </div>
              </div>
            </div>

            <h1 className="text-2xl font-extrabold leading-tight tracking-tight">
              Order food with AI, safely, every single time.
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-stone-300">
              Powered by our remote Streamable HTTP MCP server with deterministic diet, allergen, budget, and prompt-injection guardrails enforced in code.
            </p>
          </div>

          <div className="mt-8 space-y-2.5 text-xs text-stone-300">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              Hard-blocked allergens & Jain/Veg enforcement
            </div>
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-orange-300" />
              Single-use confirmation ID & &gt;₹2,000 safety gate
            </div>
            <div className="flex items-center gap-2">
              <UtensilsCrossed className="h-4 w-4 text-orange-300" />
              120 kitchens • 3,000 dishes • 6 Indian cities
            </div>
          </div>
        </div>

        {/* Right form */}
        <div className="p-8 md:col-span-3">
          <div className="mb-6 flex items-center justify-between">
            <div className="inline-flex rounded-xl bg-stone-100 p-1">
              <button
                type="button"
                onClick={() => setMode("login")}
                className={`rounded-lg px-4 py-1.5 text-sm font-semibold transition ${
                  mode === "login" ? "bg-white text-stone-900 shadow-sm" : "text-stone-500"
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => setMode("signup")}
                className={`rounded-lg px-4 py-1.5 text-sm font-semibold transition ${
                  mode === "signup" ? "bg-white text-stone-900 shadow-sm" : "text-stone-500"
                }`}
              >
                Create Account
              </button>
            </div>
            <button
              type="button"
              onClick={handleDemoQuick}
              disabled={busy}
              title="Sign in to demo account & launch Genie's guided tour"
              className="rounded-xl border border-twiggy-100 bg-twiggy-50 px-3 py-1.5 text-xs font-bold text-twiggy-700 transition hover:bg-twiggy-100 active:scale-95"
            >
              Quick Demo →
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "signup" && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-600">Full Name</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Rishi Verma"
                  className="w-full rounded-xl border border-stone-200 px-3.5 py-2.5 text-sm outline-none focus:border-twiggy-500"
                />
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-600">Email</label>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-stone-200 px-3.5 py-2.5 text-sm outline-none focus:border-twiggy-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-600">Password</label>
                <input
                  required
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-stone-200 px-3.5 py-2.5 text-sm outline-none focus:border-twiggy-500"
                />
              </div>
            </div>

            {mode === "signup" && (
              <>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-stone-600">Diet</label>
                    <select
                      value={diet}
                      onChange={(e) => setDiet(e.target.value)}
                      className="w-full rounded-xl border border-stone-200 px-3 py-2.5 text-sm outline-none focus:border-twiggy-500"
                    >
                      <option value="veg">Vegetarian</option>
                      <option value="jain">Jain</option>
                      <option value="eggetarian">Eggetarian</option>
                      <option value="nonveg">Non-Veg</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-stone-600">City</label>
                    <select
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full rounded-xl border border-stone-200 px-3 py-2.5 text-sm outline-none focus:border-twiggy-500"
                    >
                      {CITIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-stone-600">Budget (₹)</label>
                    <input
                      type="number"
                      min={100}
                      value={budget}
                      onChange={(e) => setBudget(Number(e.target.value))}
                      className="w-full rounded-xl border border-stone-200 px-3 py-2.5 text-sm outline-none focus:border-twiggy-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-stone-600">
                    Delivery Address <span className="font-normal text-stone-400">(optional — defaults to {city} center)</span>
                  </label>
                  <input
                    value={addressText}
                    onChange={(e) => setAddressText(e.target.value)}
                    placeholder="Flat / Street / Landmark / Pincode"
                    className="w-full rounded-xl border border-stone-200 px-3.5 py-2.5 text-sm outline-none focus:border-twiggy-500"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-stone-600">
                    Allergens to strictly block
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {COMMON_ALLERGENS.map((a) => {
                      const active = allergens.includes(a);
                      return (
                        <button
                          key={a}
                          type="button"
                          onClick={() => toggleAllergen(a)}
                          className={`rounded-full px-3 py-1 text-xs font-medium capitalize transition ${
                            active
                              ? "bg-red-600 text-white shadow-sm"
                              : "border border-stone-200 bg-stone-50 text-stone-600 hover:bg-stone-100"
                          }`}
                        >
                          {a.replace("_", " ")}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-twiggy-500 py-3 text-sm font-bold text-white shadow-md shadow-twiggy-500/20 transition hover:bg-twiggy-600 disabled:opacity-60"
            >
              {busy ? "Signing in..." : mode === "login" ? "Start Ordering with Genie" : "Create Account & Enter Genie"}
            </button>

            {mode === "login" && (
              <p className="text-center text-xs text-stone-500">
                Demo account pre-filled: <code className="rounded bg-stone-100 px-1">demo@twiggy.app</code> / <code className="rounded bg-stone-100 px-1">twiggy123</code> (Veg, Peanut-free, Bengaluru, with past orders!)
              </p>
            )}
          </form>
        </div>
      </div>
    </div>
  );
};
