import React, { useEffect, useState } from "react";
import { ArrowLeft, Copy, Check, ShieldCheck, Users, Plus } from "lucide-react";
import { api } from "../api";

interface GroupRoom {
  code: string;
  title: string;
  status: string;
  restaurant: { id: string; name: string; city: string; area: string; rating: number };
  items: Array<{
    id: string;
    participantName: string;
    participantDiet: string;
    dishName: string;
    unitPriceInr: number;
    quantity: number;
    lineTotalInr: number;
  }>;
  subtotal: number;
  deliveryFee: number;
  taxes: number;
  total: number;
}

export const GroupOrderView: React.FC<{
  code: string;
  isAuthed: boolean;
  onExit: () => void;
  onPreviewReady?: () => void;
}> = ({ code, isAuthed, onExit, onPreviewReady }) => {
  const [room, setRoom] = useState<GroupRoom | null>(null);
  const [dishes, setDishes] = useState<
    Array<{
      id: string;
      name: string;
      priceInr: number;
      diet: string;
      allergens: string[];
      jainFriendly: boolean;
      safeForParticipant: boolean;
      blockedReason: string | null;
    }>
  >([]);
  const [name, setName] = useState("");
  const [diet, setDiet] = useState("veg");
  const [allergens, setAllergens] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const load = async () => {
    try {
      const data = (await api.getGroupOrder(code)) as unknown as GroupRoom;
      setRoom(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load group order");
    }
  };

  const loadMenu = async () => {
    try {
      const menu = await api.getGroupOrderMenu(code, diet, allergens);
      setDishes(menu.dishes);
    } catch {
      // handled by load() error state
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  useEffect(() => {
    void loadMenu();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, diet, allergens]);

  const handleAdd = async (dishId: string) => {
    setError(null);
    setSuccess(null);
    if (!name.trim()) {
      setError("Enter your name before adding a dish.");
      return;
    }
    try {
      const updated = (await api.addGroupItem(code, {
        participantName: name.trim(),
        participantDiet: diet,
        participantAllergens: allergens
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        dishId,
        quantity: 1,
      })) as unknown as GroupRoom;
      setRoom(updated);
      setSuccess("Added safely to the shared cart!");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Dish blocked by safety rules");
    }
  };

  const handleCopy = () => {
    const url = `${window.location.origin}/group/${code}`;
    void navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleHostPreview = async () => {
    setError(null);
    try {
      await api.previewGroupOrder(code);
      onPreviewReady?.();
      onExit();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load group cart");
    }
  };

  return (
    <div className="min-h-screen bg-[#FBF8F3] px-4 py-8">
      <div className="mx-auto max-w-4xl">
        <button
          onClick={onExit}
          className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-stone-600 hover:text-stone-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Twiggy Genie
        </button>

        {!room ? (
          <div className="rounded-2xl border border-stone-200 bg-white p-8 text-center text-stone-500">
            {error ?? "Loading group order room..."}
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
              <div>
                <div className="mb-1 inline-flex items-center gap-1.5 rounded-full bg-twiggy-50 px-2.5 py-0.5 text-xs font-semibold text-twiggy-700">
                  <Users className="h-3.5 w-3.5" />
                  Group Order • {room.code}
                </div>
                <h1 className="text-2xl font-extrabold text-[#1C1917]">{room.title}</h1>
                <p className="text-sm text-stone-500">
                  {room.restaurant.name} • {room.restaurant.area}, {room.restaurant.city}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2 text-xs font-semibold text-stone-800 hover:bg-stone-100"
                >
                  {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                  {copied ? "Link Copied!" : "Copy Share Link"}
                </button>
                {isAuthed && room.items.length > 0 && (
                  <button
                    onClick={handleHostPreview}
                    className="rounded-xl bg-twiggy-500 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-twiggy-600"
                  >
                    Import to Host Cart
                  </button>
                )}
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
                🛡 {error}
              </div>
            )}
            {success && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
                ✓ {success}
              </div>
            )}

            <div className="grid gap-6 md:grid-cols-3">
              <div className="space-y-4 md:col-span-2">
                <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
                  <div className="mb-3 flex items-center gap-2 text-sm font-bold text-[#1C1917]">
                    <ShieldCheck className="h-4 w-4 text-emerald-600" />
                    Your safety profile for this order
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Your name (e.g. Priya)"
                      className="rounded-xl border border-stone-200 px-3 py-2 text-sm outline-none focus:border-twiggy-500"
                    />
                    <select
                      value={diet}
                      onChange={(e) => setDiet(e.target.value)}
                      className="rounded-xl border border-stone-200 px-3 py-2 text-sm outline-none focus:border-twiggy-500"
                    >
                      <option value="veg">Veg</option>
                      <option value="jain">Jain</option>
                      <option value="eggetarian">Eggetarian</option>
                      <option value="nonveg">Non-Veg</option>
                    </select>
                    <input
                      value={allergens}
                      onChange={(e) => setAllergens(e.target.value)}
                      placeholder="Allergens (e.g. peanut, dairy)"
                      className="rounded-xl border border-stone-200 px-3 py-2 text-sm outline-none focus:border-twiggy-500"
                    />
                  </div>
                </div>

                {dishes.length > 0 && (
                  <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
                    <h2 className="mb-3 text-sm font-bold text-[#1C1917]">Add from {room.restaurant.name}</h2>
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {dishes.slice(0, 16).map((d) => (
                        <div
                          key={d.id}
                          className={`flex items-center justify-between gap-2 rounded-xl border p-3 ${
                            d.safeForParticipant
                              ? "border-stone-100 bg-stone-50/60"
                              : "border-red-100 bg-red-50/40"
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="truncate text-sm font-semibold text-stone-900">{d.name}</div>
                            <div className="text-xs text-stone-500">
                              ₹{d.priceInr} • {d.diet}
                              {d.jainFriendly ? " • Jain" : ""}
                              {!d.safeForParticipant && (
                                <span className="ml-1 font-semibold text-red-600">• Blocked</span>
                              )}
                            </div>
                          </div>
                          <button
                            onClick={() => handleAdd(d.id)}
                            className={`shrink-0 rounded-lg p-1.5 text-white ${
                              d.safeForParticipant
                                ? "bg-twiggy-500 hover:bg-twiggy-600"
                                : "bg-red-500 hover:bg-red-600"
                            }`}
                            title={d.safeForParticipant ? "Add dish" : (d.blockedReason ?? "Blocked by safety rules")}
                          >
                            <Plus className="h-4 w-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm h-fit">
                <h2 className="mb-3 text-sm font-bold text-[#1C1917]">
                  Shared Bag ({room.items.length})
                </h2>
                {room.items.length === 0 ? (
                  <p className="text-xs text-stone-500">No items added yet. Share this link with friends!</p>
                ) : (
                  <div className="space-y-3">
                    {room.items.map((it) => (
                      <div key={it.id} className="flex items-start justify-between text-sm">
                        <div>
                          <div className="font-medium text-stone-900">{it.dishName}</div>
                          <div className="text-xs text-stone-500">
                            {it.participantName} ({it.participantDiet}) ×{it.quantity}
                          </div>
                        </div>
                        <span className="font-semibold text-stone-800">₹{it.lineTotalInr}</span>
                      </div>
                    ))}
                    <div className="border-t border-stone-100 pt-3 text-sm">
                      <div className="flex justify-between font-bold text-[#1C1917]">
                        <span>Estimated Total</span>
                        <span>₹{room.total}</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
