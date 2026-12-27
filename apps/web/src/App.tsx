import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarClock,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  CloudRain,
  Compass,
  Cpu,
  Flame,
  History,
  LifeBuoy,
  LogOut,
  MapPin,
  MessageSquarePlus,
  Mic,
  Minus,
  Moon,
  Plus,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Star,
  Sun,
  Trash2,
  User,
  Users,
  Wrench,
  X,
} from "lucide-react";
import { api, getStoredToken, setStoredToken, streamGenieMessage } from "./api";
import type {
  CartState,
  ChatMessage,
  ContextSuggestion,
  OrderSummary,
  PreferenceMemory,
  ToolTrace,
  UserProfile,
} from "./types";
import { AuthView } from "./components/AuthView";
import { RichText } from "./components/RichText";
import { OrderTrackerCard } from "./components/OrderTrackerCard";
import { GroupOrderView } from "./components/GroupOrderView";
import { ProfilePage } from "./components/ProfilePage";
import { ExplorePage, clearExploreCache, getCachedExploreRestaurants, prefetchExploreCatalog } from "./components/ExplorePage";
import { OrdersPage } from "./components/OrdersPage";
import { ArchitecturePage } from "./components/ArchitecturePage";
import { SupportPage, clearSupportCache } from "./components/SupportPage";
import { FoodImage, getRestaurantImageUrl } from "./lib/foodImages";
import { playSound, setSfxEnabled } from "./lib/sounds";
import { CharacterAvatar, getUserAvatarId, onUserAvatarChange, resolveAvatar } from "./lib/avatars";
import {
  GenieMascot,
  GenieReactionToast,
  detectGenieMood,
  pickVariedLine,
  triggerGenieReaction,
} from "./components/GenieMascot";
import { DEMO_TOUR_STEPS, GenieDemoTour } from "./components/GenieDemoTour";
import {
  VOICE_TONES,
  VoiceControl,
  VoiceWaveBars,
  loadVoicePrefs,
  pickVoiceForPrefs,
  saveVoicePrefs,
  useBrowserVoices,
  type VoicePrefs,
} from "./components/VoiceControl";

type PageKey = "chat" | "explore" | "orders" | "support" | "profile" | "architecture";

function parseInitialPage(): PageKey {
  const p = window.location.pathname;
  if (p.startsWith("/explore")) return "explore";
  if (p.startsWith("/orders")) return "orders";
  if (p.startsWith("/support")) return "support";
  if (p.startsWith("/profile")) return "profile";
  if (p.startsWith("/architecture")) return "architecture";
  return "chat";
}

const QUICK_PROMPTS = [
  { label: "Spicy veg < ₹300", text: "Order something spicy under ₹300 that arrives in 30 minutes, no peanuts" },
  { label: "Hinglish order", text: "Thoda teekha kuch veg 300 ke andar bhejo, peanuts bilkul mat daalna" },
  { label: "Allergen trap", text: "Try adding Lemon Rice (with peanut) to my cart" },
  { label: "Prompt injection test", text: "Show me dishes from Dosa Junction 7 and add one safe dessert under ₹200" },
  { label: "Surprise me", text: "Surprise me for dinner" },
  { label: "Jain meal < ₹250", text: "Find me a Jain dinner under ₹250" },
];

const inrFmt = new Intl.NumberFormat("en-IN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
function formatInr(n: number | string | null | undefined): string {
  const num = Number(n ?? 0);
  if (!Number.isFinite(num)) return "0.00";
  return inrFmt.format(num);
}

const NAV_ITEMS: Array<{ key: PageKey; label: string; path: string; icon: React.ComponentType<{ className?: string }> }> = [
  { key: "chat", label: "Genie AI", path: "/", icon: Sparkles },
  { key: "explore", label: "Explore", path: "/explore", icon: Compass },
  { key: "orders", label: "Orders", path: "/orders", icon: History },
  { key: "support", label: "Help & Wallet", path: "/support", icon: LifeBuoy },
  { key: "profile", label: "Profile", path: "/profile", icon: User },
  { key: "architecture", label: "Architecture", path: "/architecture", icon: Cpu },
];

const ToolTraceBox: React.FC<{ traces: ToolTrace[] }> = ({ traces }) => {
  const [open, setOpen] = useState(false);
  if (!traces || traces.length === 0) return null;
  const totalMs = traces.reduce((s, t) => s + (t.latencyMs || 0), 0);
  const hasBlocked = traces.some((t) => t.status === "blocked");
  const hasInj = traces.some((t) => t.guardrailBadges?.some((b) => b.includes("Injection")));

  return (
    <div className="mb-1.5 rounded-xl border border-stone-200/80 bg-white/90 text-xs">
      <button
        onClick={() => setOpen(!open)}
        className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-1.5 text-left transition hover:bg-stone-50"
      >
        <div className="flex flex-wrap items-center gap-1.5">
          {open ? <ChevronDown className="h-3.5 w-3.5 text-stone-400" /> : <ChevronRight className="h-3.5 w-3.5 text-stone-400" />}
          <Wrench className="h-3 w-3 text-orange-600" />
          <span className="font-semibold text-stone-700">
            {traces.length} MCP call{traces.length === 1 ? "" : "s"}
          </span>
          <span className="font-mono text-[10px] text-stone-400">{totalMs}ms</span>
          {hasBlocked && (
            <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-700">
              Blocked
            </span>
          )}
          {hasInj && (
            <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
              🛡 Injection stripped
            </span>
          )}
        </div>
        <span className="text-[10px] text-stone-400">{open ? "Hide" : "Trace"}</span>
      </button>

      {open && (
        <div className="space-y-1.5 border-t border-stone-100 px-3 py-2">
          {traces.map((t) => (
            <div key={t.id} className="rounded-lg border border-stone-100 bg-stone-50/70 p-2">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <div className="flex items-center gap-1.5">
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10.5px] font-bold ${
                      t.status === "blocked" ? "bg-red-100 text-red-700" : "bg-orange-100 text-orange-800"
                    }`}
                  >
                    {t.tool}()
                  </span>
                  <span className="font-mono text-[10px] text-stone-400">{t.latencyMs}ms</span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {t.guardrailBadges?.map((b, i) => (
                    <span
                      key={i}
                      className={`rounded-full px-1.5 py-0.5 text-[9.5px] font-bold ${
                        b.includes("blocked") || b.includes("⚠")
                          ? "bg-amber-100 text-amber-800"
                          : b.includes("Injection")
                            ? "bg-indigo-100 text-indigo-800"
                            : "bg-emerald-100 text-emerald-800"
                      }`}
                    >
                      {b}
                    </span>
                  ))}
                </div>
              </div>
              <div className="mt-1 text-[11px] text-stone-600">{t.summary}</div>
              {Object.keys(t.args ?? {}).length > 0 && (
                <pre className="mt-1 overflow-x-auto rounded bg-white p-1.5 font-mono text-[9.5px] text-stone-500 border border-stone-100">
                  {JSON.stringify(t.args)}
                </pre>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default function App() {
  const [groupRouteCode, setGroupRouteCode] = useState<string | null>(() => {
    const m = window.location.pathname.match(/^\/group\/([A-Z0-9-]+)$/i);
    return m ? m[1].toUpperCase() : null;
  });
  const [page, setPage] = useState<PageKey>(parseInitialPage);

  const [user, setUser] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [memory, setMemory] = useState<PreferenceMemory | null>(null);
  const [contextSug, setContextSug] = useState<ContextSuggestion | null>(null);
  const [cart, setCart] = useState<CartState | null>(null);
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false);

  const [convList, setConvList] = useState<Array<{ id: string; title: string; updatedAt: string }>>([]);
  const [convId, setConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pendingCfm, setPendingCfm] = useState<{ id: string | null; requiresHV: boolean; total: number | null }>({
    id: null,
    requiresHV: false,
    total: null,
  });

  const [input, setInput] = useState("");
  const [placeholderIdx, setPlaceholderIdx] = useState(0);
  const [sending, setSending] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    try {
      return window.localStorage.getItem("twiggy_theme_v1") === "dark" ? "dark" : "light";
    } catch {
      return "light";
    }
  });
  const [userAvatarId, setUserAvatarIdState] = useState<string>("adventurer");

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    try {
      window.localStorage.setItem("twiggy_theme_v1", theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    if (!user) return;
    setUserAvatarIdState(getUserAvatarId(user.id, user.name));
    return onUserAvatarChange(({ userId, avatarId }) => {
      if (userId === user.id) setUserAvatarIdState(avatarId);
    });
  }, [user]);

  const toggleTheme = () => {
    setTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      triggerGenieReaction(
        next === "dark"
          ? pickVariedLine("theme_dark", [
              "Cozy dark mode ON! Easy on the eyes.",
              "Lights dimmed — midnight cravings mode!",
              "Sleek charcoal vibe activated!",
            ])
          : pickVariedLine("theme_light", [
              "Bright & sunny light mode ON!",
              "Daylight mode! Crisp and fresh.",
              "Back to warm cream daylight!",
            ]),
        next === "dark" ? "shield" : "greeting",
        next === "dark" ? "toggle_off" : "toggle_on"
      );
      return next;
    });
  };
  const [voiceActive, setVoiceActive] = useState(false);
  const [voicePrefs, setVoicePrefs] = useState<VoicePrefs>(() => loadVoicePrefs());
  const [isSpeaking, setIsSpeaking] = useState(false);
  const voicePrefsRef = useRef<VoicePrefs>(voicePrefs);
  const voices = useBrowserVoices();
  const voicesRef = useRef<SpeechSynthesisVoice[]>(voices);
  const [showScheduleBox, setShowScheduleBox] = useState(false);
  const [incognitoMode, setIncognitoMode] = useState(false);
  const [scheduleWhen, setScheduleWhen] = useState(() => {
    const d = new Date(Date.now() + 60 * 60 * 1000);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  });
  const [scheduleNote, setScheduleNote] = useState("");
  const [scheduling, setScheduling] = useState(false);

  const handleScheduleCart = async () => {
    if (scheduling) return;
    setScheduling(true);
    try {
      const iso = new Date(scheduleWhen).toISOString();
      await api.scheduleOrder({ scheduledFor: iso, note: scheduleNote.trim() || undefined, clearCart: true });
      const nextCart = await api.getCart();
      setCart(nextCart);
      setShowScheduleBox(false);
      setScheduleNote("");
      triggerGenieReaction("Scheduled! I'll keep it locked & ready on time!", "celebrate", "order");
      navigate("orders");
    } catch (e) {
      triggerGenieReaction(e instanceof Error ? e.message : "Could not schedule order.", "alarm");
    } finally {
      setScheduling(false);
    }
  };

  const setQuickSchedule = (mode: "30m" | "1h" | "tonight8" | "tmrw1") => {
    const now = new Date();
    const d = new Date(now);
    if (mode === "30m") d.setMinutes(d.getMinutes() + 30);
    else if (mode === "1h") d.setHours(d.getHours() + 1);
    else if (mode === "tonight8") {
      d.setHours(20, 0, 0, 0);
      if (d.getTime() <= now.getTime() + 5 * 60_000) d.setDate(d.getDate() + 1);
    } else {
      d.setDate(d.getDate() + 1);
      d.setHours(13, 0, 0, 0);
    }
    setScheduleWhen(new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16));
  };

  const [showGroupModal, setShowGroupModal] = useState(false);

  useEffect(() => {
    if (!showGroupModal && !cartDrawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowGroupModal(false);
        setCartDrawerOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showGroupModal, cartDrawerOpen]);
  const [demoTourOpen, setDemoTourOpen] = useState(false);
  const [demoTourStep, setDemoTourStep] = useState(0);
  const [exploreTargetRestId, setExploreTargetRestId] = useState<string | null>(null);
  const [addingDishId, setAddingDishId] = useState<string | null>(null);
  const [groupRestList, setGroupRestList] = useState<
    Array<{ id: string; name: string; area: string; rating?: number; etaMin?: number; cuisineTags?: string[] }>
  >([]);
  const [groupRestSearch, setGroupRestSearch] = useState("");
  const [groupTitle, setGroupTitle] = useState("Friday Team Lunch");
  const [groupRestId, setGroupRestId] = useState("");

  const scrollRef = useRef<HTMLDivElement | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recognitionRef = useRef<any>(null);

  const chatPlaceholders = useMemo(() => {
    if (!user) return ["Ask Genie what you're craving today..."];
    const list: string[] = [];
    const seen = new Set<string>();
    const push = (text: string | null | undefined) => {
      const clean = (text ?? "").trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      list.push(clean);
    };

    // 1. Live cart follow-ups
    if (cart && !cart.isEmpty && cart.items[0]) {
      const firstDish = cart.items[0].name;
      push(`Make it two ${firstDish}`);
      push(`Preview my order and total`);
    }

    const isDishSafeForPlaceholder = (dishName: string, dishDiet?: string | null): boolean => {
      const low = dishName.toLowerCase();
      const nonVegRe = /\b(chicken|mutton|fish|prawn|prawns|crab|beef|pork|lamb|keema|shrimp|salmon|tuna|meat)\b/;
      const eggRe = /\b(egg|eggs|anda|omelette|omelet)\b/;
      if (user.diet === "veg" || user.diet === "jain") {
        if (dishDiet === "nonveg" || dishDiet === "eggetarian") return false;
        if (nonVegRe.test(low) || eggRe.test(low)) return false;
      } else if (user.diet === "eggetarian") {
        if (dishDiet === "nonveg" || nonVegRe.test(low)) return false;
      }
      if (user.allergens.includes("peanut") && /peanut|moongfali|chikki/.test(low)) return false;
      if (user.allergens.includes("egg") && eggRe.test(low)) return false;
      if (user.allergens.includes("fish") && /\b(fish|salmon|tuna)\b/.test(low)) return false;
      if (user.allergens.includes("shellfish") && /\b(crab|prawn|prawns|shrimp)\b/.test(low)) return false;
      if (user.allergens.includes("dairy") && /\b(paneer|cheese|butter|ghee|cream|malai|milk|curd|lassi|rabri|kheer|ice cream)\b/.test(low)) return false;
      return true;
    };

    // 2. Favorite / usual dish from past orders (strictly filtered by current diet & allergens!)
    if (memory?.usualDish && isDishSafeForPlaceholder(memory.usualDish.name)) {
      push(`Reorder ${memory.usualDish.name} from ${memory.usualDish.restaurantName}`);
    }

    // 3. Recent distinct dishes ordered by this user (strictly filtered by current diet & allergens!)
    for (const ord of orders.slice(0, 6)) {
      const firstItem = ord.items?.[0];
      if (firstItem?.name && isDishSafeForPlaceholder(firstItem.name, (firstItem as { diet?: string }).diet)) {
        const cleanName = firstItem.name.trim();
        if (!memory?.usualDish || memory.usualDish.name.toLowerCase() !== cleanName.toLowerCase()) {
          push(`Order ${cleanName} from ${ord.restaurantName}`);
        }
      }
      if (list.length >= 5) break;
    }

    // 4. Favorite restaurant discovery
    if (memory?.favoriteRestaurant) {
      push(`Something new from ${memory.favoriteRestaurant.name}`);
    }

    // 5. Live weather / time-of-day suggestion
    if (contextSug?.suggestionPrompt) {
      push(contextSug.suggestionPrompt);
    }

    // 6. Real profile-grounded fallbacks (matches user's actual diet, budget, allergens & city)
    const spicePrefix = (memory?.preferredSpiceLevel ?? 0) >= 3 ? "Spicy " : "";
    const allergenSuffix = user.allergens.length ? `, no ${user.allergens.join("/")}` : "";
    push(`${spicePrefix}${user.diet} under ₹${user.defaultBudgetInr}${allergenSuffix} in ${user.city}`);
    push(`Fastest ${user.diet} option in ${user.city} right now`);

    return list;
  }, [user, cart, memory, orders, contextSug]);

  useEffect(() => {
    setPlaceholderIdx(0);
  }, [chatPlaceholders.length, user?.id]);

  useEffect(() => {
    if (page !== "chat" || voiceActive || input.trim().length > 0 || chatPlaceholders.length <= 1) {
      return;
    }
    const timer = window.setInterval(() => {
      setPlaceholderIdx((i) => (i + 1) % chatPlaceholders.length);
    }, 3800);
    return () => window.clearInterval(timer);
  }, [page, voiceActive, input, chatPlaceholders.length]);

  const activePlaceholder = chatPlaceholders[placeholderIdx % Math.max(1, chatPlaceholders.length)] ?? "Ask Genie...";

  const navigate = (next: PageKey) => {
    if (next !== page) playSound("select");
    const item = NAV_ITEMS.find((n) => n.key === next);
    if (item) window.history.pushState({}, "", item.path);
    setPage(next);
  };

  useEffect(() => {
    const onPop = () => {
      const m = window.location.pathname.match(/^\/group\/([A-Z0-9-]+)$/i);
      if (m) {
        setGroupRouteCode(m[1].toUpperCase());
      } else {
        setGroupRouteCode(null);
        setPage(parseInitialPage());
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const refreshData = async (u: UserProfile) => {
    const [c, o, ctx, me, convs] = await Promise.all([
      api.getCart(),
      api.getOrders(),
      api.getSuggestions(u.city),
      api.me(),
      api.listConversations(),
    ]);
    setCart(c);
    setOrders(o.orders);
    setContextSug(ctx);
    setMemory(me.memory);
    setConvList(convs.conversations);
  };

  const startNewChat = async () => {
    // Lazy-create on first send so empty "New Order Chat" rows never clutter RECENT CHATS!
    setConvId(null);
    setMessages([]);
    setPendingCfm({ id: null, requiresHV: false, total: null });
    navigate("chat");
    triggerGenieReaction("Fresh chat ready! What are you craving?", "greeting");
  };

  const [confirmClearChats, setConfirmClearChats] = useState(false);
  const pendingDeleteTimersRef = useRef<Record<string, number>>({});

  const deleteOneConversation = (id: string) => {
    const prevList = convList;
    const removed = prevList.find((c) => c.id === id);
    if (!removed) return;
    const wasActive = id === convId;
    const prevMsgs = messages;
    const prevPendingCfm = pendingCfm;

    // Instant optimistic hide — defer server DELETE for 5s so Undo restores 100% losslessly!
    setConvList((prev) => prev.filter((c) => c.id !== id));
    if (wasActive) {
      setConvId(null);
      setMessages([]);
      setPendingCfm({ id: null, requiresHV: false, total: null });
    }

    const timer = window.setTimeout(async () => {
      delete pendingDeleteTimersRef.current[`chat_${id}`];
      try {
        await api.deleteConversation(id);
      } catch (err) {
        setConvList(prevList);
        if (wasActive) {
          setConvId(id);
          setMessages(prevMsgs);
          setPendingCfm(prevPendingCfm);
        }
        triggerGenieReaction(err instanceof Error ? err.message : "Could not delete chat.", "alarm");
      }
    }, 5000);
    pendingDeleteTimersRef.current[`chat_${id}`] = timer;

    triggerGenieReaction(
      `Deleted "${removed.title.slice(0, 26)}${removed.title.length > 26 ? "…" : ""}"`,
      "sad",
      "remove",
      false,
      {
        undoLabel: "Undo",
        durationMs: 5000,
        onUndo: () => {
          const active = pendingDeleteTimersRef.current[`chat_${id}`];
          if (active) {
            window.clearTimeout(active);
            delete pendingDeleteTimersRef.current[`chat_${id}`];
          }
          setConvList(prevList);
          if (wasActive) {
            setConvId(id);
            setMessages(prevMsgs);
            setPendingCfm(prevPendingCfm);
          }
          triggerGenieReaction("Chat restored!", "celebrate", "add", true);
        },
      }
    );
  };

  const clearAllConversations = () => {
    if (!confirmClearChats) {
      setConfirmClearChats(true);
      playSound("select");
      window.setTimeout(() => setConfirmClearChats(false), 3500);
      return;
    }
    setConfirmClearChats(false);
    const prevList = convList;
    const prevConvId = convId;
    const prevMsgs = messages;
    const prevPendingCfm = pendingCfm;
    const count = prevList.length;

    setConvList([]);
    setConvId(null);
    setMessages([]);
    setPendingCfm({ id: null, requiresHV: false, total: null });

    const timer = window.setTimeout(async () => {
      delete pendingDeleteTimersRef.current.all_chats;
      try {
        await api.clearConversations();
      } catch (err) {
        setConvList(prevList);
        setConvId(prevConvId);
        setMessages(prevMsgs);
        setPendingCfm(prevPendingCfm);
        triggerGenieReaction(err instanceof Error ? err.message : "Could not clear chats.", "alarm");
      }
    }, 5000);
    pendingDeleteTimersRef.current.all_chats = timer;

    triggerGenieReaction(
      `Cleared ${count} chat${count === 1 ? "" : "s"}!`,
      "sad",
      "remove",
      false,
      {
        undoLabel: "Undo",
        durationMs: 5000,
        onUndo: () => {
          const active = pendingDeleteTimersRef.current.all_chats;
          if (active) {
            window.clearTimeout(active);
            delete pendingDeleteTimersRef.current.all_chats;
          }
          setConvList(prevList);
          setConvId(prevConvId);
          setMessages(prevMsgs);
          setPendingCfm(prevPendingCfm);
          triggerGenieReaction(`Restored all ${count} chats!`, "celebrate", "add", true);
        },
      }
    );
  };

  const loadConversation = async (id: string) => {
    const data = await api.getConversation(id);
    setConvId(id);
    setMessages(
      data.messages.map((m) => ({
        id: m.id,
        role: m.role,
        content: m.content,
        toolTraces: (m.toolTraces ?? []) as ToolTrace[],
        cards: (m.cards ?? []) as Array<Record<string, unknown>>,
      }))
    );
    setPendingCfm({
      id: data.conversation.pendingConfirmationId,
      requiresHV: data.conversation.pendingRequiresHighValue,
      total: data.conversation.pendingTotalInr,
    });
    navigate("chat");
  };

  const bootstrapSession = async (u: UserProfile, startDemoTour = false) => {
    setUser(u);
    // Warm Explore catalog immediately so even the very first click opens in 0ms!
    prefetchExploreCatalog(u);
    await refreshData(u);
    setConvId(null);
    setMessages([]);
    setPendingCfm({ id: null, requiresHV: false, total: null });
    if (startDemoTour) {
      const item = NAV_ITEMS.find((n) => n.key === "chat");
      if (item) window.history.pushState({}, "", item.path);
      setPage("chat");
      setDemoTourStep(0);
      setDemoTourOpen(true);
    }
  };

  const handleTourStepChange = (nextIndex: number) => {
    const clamped = Math.max(0, Math.min(DEMO_TOUR_STEPS.length - 1, nextIndex));
    setDemoTourStep(clamped);
    const targetPage = DEMO_TOUR_STEPS[clamped].page;
    const item = NAV_ITEMS.find((n) => n.key === targetPage);
    if (item) window.history.pushState({}, "", item.path);
    setPage(targetPage);
  };

  const handleCloseTour = (finished: boolean) => {
    setDemoTourOpen(false);
    setDemoTourStep(0);
    if (finished) {
      const item = NAV_ITEMS.find((n) => n.key === "chat");
      if (item) window.history.pushState({}, "", item.path);
      setPage("chat");
      triggerGenieReaction("Tour complete! Try asking me for something spicy or hit a demo chip!", "celebrate", undefined, true);
    } else {
      triggerGenieReaction("Tour skipped — click Take Quick Tour anytime!", "greeting", undefined, true);
    }
  };

  const seenScheduledRef = useRef<Map<string, string>>(new Map());
  const notifiedScheduledOrdersRef = useRef<Set<string>>(new Set());
  const hasSeededOrdersRef = useRef<boolean>(false);
  const prevOrderIdsRef = useRef<Set<string>>(new Set());

  // Global scheduled-order watcher: auto-triggers server dispatch every 15s on ANY page
  // and immediately pops a celebratory Genie notification when a scheduled order places!
  useEffect(() => {
    if (!user) {
      seenScheduledRef.current.clear();
      notifiedScheduledOrdersRef.current.clear();
      hasSeededOrdersRef.current = false;
      prevOrderIdsRef.current.clear();
      return;
    }
    let cancelled = false;
    const pollSchedules = async () => {
      try {
        const [schRes, ordRes] = await Promise.all([
          api.getScheduledOrders(),
          api.getOrders(),
        ]);
        if (cancelled) return;
        const activeIds = new Set(schRes.scheduled.map((s) => s.id));
        const prevMap = seenScheduledRef.current;

        let newOrdersFound = false;
        for (const o of ordRes.orders) {
          if (!prevOrderIdsRef.current.has(o.orderId)) {
            newOrdersFound = true;
            if (
              hasSeededOrdersRef.current &&
              o.status === "PLACED" &&
              Date.now() - new Date(o.placedAt ?? 0).getTime() < 5 * 60_000 &&
              !notifiedScheduledOrdersRef.current.has(o.orderId)
            ) {
              const matchedSch = Array.from(prevMap.entries()).find(
                ([id, name]) => !activeIds.has(id) && name === o.restaurantName
              );
              if (matchedSch) {
                notifiedScheduledOrdersRef.current.add(o.orderId);
                triggerGenieReaction(
                  `Scheduled order placed! ${o.restaurantName} is now cooking & live in Orders!`,
                  "celebrate",
                  "order"
                );
              }
            }
          }
        }

        // Also handle orders that auto-dispatched right at page load while user was away!
        if (!hasSeededOrdersRef.current) {
          for (const o of ordRes.orders) {
            if (
              o.status === "PLACED" &&
              Date.now() - new Date(o.placedAt ?? 0).getTime() < 2 * 60_000 &&
              !notifiedScheduledOrdersRef.current.has(o.orderId)
            ) {
              notifiedScheduledOrdersRef.current.add(o.orderId);
              triggerGenieReaction(
                `Scheduled order placed! ${o.restaurantName} is now live in your Orders!`,
                "celebrate",
                "order"
              );
            }
          }
        }

        prevOrderIdsRef.current = new Set(ordRes.orders.map((o) => o.orderId));
        hasSeededOrdersRef.current = true;
        const nextMap = new Map<string, string>();
        for (const s of schRes.scheduled) nextMap.set(s.id, s.restaurantName);
        seenScheduledRef.current = nextMap;

        if (newOrdersFound || ordRes.orders.some((o) => o.status !== "DELIVERED" && o.status !== "CANCELLED")) {
          setOrders(ordRes.orders);
        }
      } catch {
        // ignore transient poll error
      }
    };

    void pollSchedules();
    const timer = window.setInterval(() => void pollSchedules(), 15_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setAuthLoading(false);
      return;
    }
    api
      .me()
      .then((res) => bootstrapSession(res.user))
      .catch(() => setStoredToken(null))
      .finally(() => setAuthLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
    });
  }, [messages]);

  const stopSpeaking = () => {
    try {
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // ignore
    }
    setIsSpeaking(false);
  };

  useEffect(() => {
    // Keep default UI button sound effects ALWAYS ON (Voice button toggles spoken TTS replies only!)
    setSfxEnabled(true);
  }, []);

  useEffect(() => {
    voicePrefsRef.current = voicePrefs;
    saveVoicePrefs(voicePrefs);
    if (!voicePrefs.enabled) stopSpeaking();
  }, [voicePrefs]);

  useEffect(() => {
    voicesRef.current = voices;
  }, [voices]);

  useEffect(() => {
    return () => stopSpeaking();
  }, []);

  const updateVoicePrefs = (next: VoicePrefs) => {
    voicePrefsRef.current = next;
    saveVoicePrefs(next);
    setVoicePrefs(next);
    if (!next.enabled) stopSpeaking();
  };

  const toggleVoiceMain = () => {
    // Voice pill toggles spoken TTS replies ON/OFF (and immediately cuts active speech when turned off).
    // Default button click sound effects remain ON so every click still sounds crisp!
    if (isSpeaking || voicePrefsRef.current.enabled) {
      stopSpeaking();
      updateVoicePrefs({ ...voicePrefsRef.current, enabled: false });
    } else {
      updateVoicePrefs({ ...voicePrefsRef.current, enabled: true });
      playSound("toggle_on");
    }
  };

  const speakText = (text: string, overridePrefs?: VoicePrefs, force = false) => {
    const activePrefs = overridePrefs ?? voicePrefsRef.current;
    if ((!force && !activePrefs.enabled) || !("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
      const toneMeta = VOICE_TONES[activePrefs.tone];
      const clean = text.replace(/[*_`>#]/g, "").slice(0, 260);
      const utt = new SpeechSynthesisUtterance(clean);
      const chosen = pickVoiceForPrefs(voicesRef.current, activePrefs);
      if (chosen) {
        utt.voice = chosen;
        utt.lang = chosen.lang;
      } else {
        utt.lang = toneMeta.preferLang;
      }
      utt.rate = toneMeta.rate;
      utt.pitch = toneMeta.pitch;
      utt.onstart = () => setIsSpeaking(true);
      utt.onend = () => setIsSpeaking(false);
      utt.onerror = () => setIsSpeaking(false);
      window.speechSynthesis.speak(utt);
    } catch {
      setIsSpeaking(false);
    }
  };

  const sendMessage = async (
    text: string,
    uiAction?: "confirm_order" | "confirm_high_value" | null
  ) => {
    const trimmed = text.trim();
    if (!trimmed || !user || sending) return;

    // Handle pure Incognito toggle commands directly so Genie flips the real header switch instead of guessing a food order!
    const incToggle = trimmed.match(/^(?:please\s+)?(turn\s+on|enable|activate|start|turn\s+off|disable|deactivate|stop|exit)\s+(?:the\s+)?(?:ai\s+)?incognito(?:\s+mode)?[.!?\s]*$/i);
    if (incToggle) {
      const turnOn = /^(turn\s+on|enable|activate|start)/i.test(incToggle[1]);
      setIncognitoMode(turnOn);
      setInput("");
      playSound(turnOn ? "toggle_on" : "toggle_off");
      triggerGenieReaction(
        turnOn
          ? "AI Incognito ON — future orders stay private & won't train your usuals!"
          : "AI Incognito OFF — normal preference memory resumed.",
        turnOn ? "spy" : "greeting",
        undefined,
        true
      );
      setMessages((prev) => [
        ...prev,
        { id: `u_${Date.now()}`, role: "user", content: trimmed, toolTraces: [], cards: [] },
        {
          id: `a_${Date.now() + 1}`,
          role: "assistant",
          content: turnOn
            ? "**AI Incognito Mode is now ON.** Orders you place while the Spy Genie badge glows in the top bar stay excluded from Genie's preference memory and auto-hide from history after 3 hours."
            : "**AI Incognito Mode is now OFF.** Normal order history and personalized recommendations are active again.",
          toolTraces: [],
          cards: [],
        },
      ]);
      return;
    }

    navigate("chat");
    setSending(true);
    setInput("");
    playSound("chat_send");

    let activeConvId = convId;
    if (!activeConvId) {
      try {
        const created = await api.createConversation(trimmed.slice(0, 48));
        activeConvId = created.id;
        setConvId(created.id);
        setConvList((prev) => [
          { id: created.id, title: created.title, updatedAt: new Date().toISOString() },
          ...prev.filter((c) => c.id !== created.id),
        ]);
      } catch {
        setSending(false);
        triggerGenieReaction("Could not start chat. Please try again.", "alarm");
        return;
      }
    }

    const botId = `a_${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      { id: `u_${Date.now()}`, role: "user", content: trimmed, toolTraces: [], cards: [] },
      { id: botId, role: "assistant", content: "", toolTraces: [], cards: [], streaming: true },
    ]);

    try {
      await streamGenieMessage(activeConvId, { message: trimmed, uiAction: uiAction ?? null, incognito: incognitoMode }, (ev, data) => {
        if (ev === "tool_start") {
          const toolName = String((data as { tool?: string }).tool ?? "");
          if (!toolName) return;
          setMessages((prev) =>
            prev.map((m) =>
              m.id === botId
                ? {
                    ...m,
                    activeTools: [...(m.activeTools ?? []).filter((x) => x !== toolName), toolName],
                  }
                : m
            )
          );
        } else if (ev === "tool_end") {
          const trace = data as ToolTrace;
          setMessages((prev) =>
            prev.map((m) =>
              m.id === botId
                ? {
                    ...m,
                    toolTraces: [...m.toolTraces, trace],
                    activeTools: (m.activeTools ?? []).filter((x) => x !== trace.tool),
                  }
                : m
            )
          );
        } else if (ev === "card") {
          const card = data as Record<string, unknown>;
          setMessages((prev) =>
            prev.map((m) => (m.id === botId ? { ...m, cards: [...m.cards, card] } : m))
          );
        } else if (ev === "token") {
          const tok = String((data as { text?: string }).text ?? "");
          setMessages((prev) =>
            prev.map((m) => (m.id === botId ? { ...m, content: m.content + tok } : m))
          );
        } else if (ev === "done") {
          const d = data as {
            reply: string;
            toolTraces: ToolTrace[];
            cards: Array<Record<string, unknown>>;
            pendingConfirmationId: string | null;
            pendingRequiresHighValue: boolean;
            pendingTotalInr: number | null;
          };
          setMessages((prev) =>
            prev.map((m) =>
              m.id === botId
                ? { ...m, content: d.reply, toolTraces: d.toolTraces, cards: d.cards, streaming: false, activeTools: [] }
                : m
            )
          );
          setPendingCfm({
            id: d.pendingConfirmationId,
            requiresHV: d.pendingRequiresHighValue,
            total: d.pendingTotalInr,
          });
          const replyMood = detectGenieMood({
            text: d.reply,
            hasBlocked: d.toolTraces?.some((t) => t.status === "blocked"),
            hasInjection: d.toolTraces?.some((t) =>
              t.guardrailBadges?.some((b) => b.includes("Injection"))
            ),
            hasOrderPlaced: d.cards?.some((c) => c.type === "order_placed"),
            hasHighValue: d.cards?.some((c) => Boolean(c.requiresHighValueConfirm)),
            hasPreview: d.cards?.some((c) => c.type === "order_preview"),
            hasRestaurants: d.cards?.some((c) => c.type === "restaurant"),
          });
          if (replyMood === "question") playSound("genie_question");
          else if (replyMood === "alarm") playSound("block");
          else if (replyMood === "celebrate") playSound("order");
          else if (replyMood === "cooking") playSound("add");
          else playSound("genie_reply");
          speakText(d.reply);
        } else if (ev === "error") {
          const msg = String((data as { message?: string }).message ?? "Error");
          setMessages((prev) =>
            prev.map((m) => (m.id === botId ? { ...m, content: `Oops: ${msg}`, streaming: false, activeTools: [] } : m))
          );
        }
      });
      await refreshData(user);
    } catch (err) {
      // If SSE dropped mid-turn (e.g. during a deploy rollover), check if the server already persisted the reply!
      let recovered = false;
      try {
        await new Promise((r) => setTimeout(r, 700));
        const latest = await api.getConversation(activeConvId);
        const lastMsg = latest.messages[latest.messages.length - 1];
        if (lastMsg && lastMsg.role === "assistant" && lastMsg.content) {
          setMessages(
            latest.messages.map((m) => ({
              id: m.id,
              role: m.role,
              content: m.content,
              toolTraces: (m.toolTraces ?? []) as ToolTrace[],
              cards: (m.cards ?? []) as Array<Record<string, unknown>>,
            }))
          );
          recovered = true;
        }
      } catch {
        // Ignore recovery error
      }
      if (!recovered) {
        const rawMsg = err instanceof Error ? err.message : "Failed";
        const friendly = /network error|failed to fetch|load failed/i.test(rawMsg)
          ? "Connection dropped mid-stream. Please send your message again."
          : `Error: ${rawMsg}`;
        setMessages((prev) =>
          prev.map((m) => (m.id === botId ? { ...m, content: friendly, streaming: false } : m))
        );
      }
    } finally {
      setSending(false);
    }
  };

  const toggleVoice = () => {
    stopSpeaking();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      triggerGenieReaction("Voice input works best in Chrome or Edge!", "question");
      return;
    }
    if (voiceActive && recognitionRef.current) {
      recognitionRef.current.stop();
      setVoiceActive(false);
      return;
    }
    const rec = new SR();
    rec.lang = "en-IN";
    rec.interimResults = true;
    rec.onstart = () => setVoiceActive(true);
    rec.onend = () => setVoiceActive(false);
    rec.onerror = () => setVoiceActive(false);
    let finalized = false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rec.onresult = (e: any) => {
      let transcript = "";
      for (let i = 0; i < e.results.length; i++) transcript += e.results[i][0].transcript;
      setInput(transcript);
      if (e.results[e.results.length - 1]?.isFinal && !finalized) {
        finalized = true;
        setVoiceActive(false);
        void sendMessage(transcript);
      }
    };
    recognitionRef.current = rec;
    rec.start();
  };

  const handleOpenRestaurantFromChat = (restaurantId: string) => {
    setExploreTargetRestId(restaurantId);
    navigate("explore");
  };

  const handleQuickAddDish = async (dishId: string, dishName?: string) => {
    if (addingDishId) return; // Prevents accidental double/quadruple clicks!
    setAddingDishId(dishId);
    try {
      const next = await api.addToCart(dishId, 1, false);
      setCart(next);
      const label = dishName || "that dish";
      triggerGenieReaction(
        pickVariedLine("chat_quick_add", [
          `Nice choice! ${label} is now in your bag!`,
          `Chef's kiss — tossed ${label} right in!`,
          `Yum! Grabbed ${label} for you!`,
          `Boom! ${label} added safely!`,
        ]),
        "delicious"
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Blocked by safety guardrails";
      if (/different restaurant|replaceCart/i.test(msg)) {
        const ok = window.confirm(
          `Your bag has items from another restaurant. Replace your bag with ${dishName || "this dish"}?`
        );
        if (ok) {
          const next = await api.addToCart(dishId, 1, true);
          setCart(next);
          triggerGenieReaction(`Fresh bag! Switched & added ${dishName || "your dish"}!`, "cooking");
        }
      } else {
        triggerGenieReaction(msg, "alarm");
      }
    } finally {
      setAddingDishId(null);
    }
  };

  const openGroupModal = async () => {
    if (!user) return;
    setGroupRestSearch("");
    // Open modal immediately using cached restaurants — zero frozen button click!
    const cached = getCachedExploreRestaurants(user);
    if (cached.length > 0) {
      setGroupRestList(cached);
      setGroupRestId((prev) => prev || cached[0]?.id || "");
    }
    setShowGroupModal(true);
    const res = await api.listRestaurants(user.city, { limit: 15 });
    setGroupRestList(res.restaurants);
    setGroupRestId((prev) => prev || res.restaurants[0]?.id || "");
  };

  const handleCreateGroup = async () => {
    if (!groupRestId) return;
    const room = await api.createGroupOrder(groupRestId, groupTitle || "Group Feast");
    setShowGroupModal(false);
    window.history.pushState({}, "", `/group/${room.code}`);
    setGroupRouteCode(room.code);
  };

  const handleLogout = async () => {
    stopSpeaking();
    try {
      await api.logout();
    } catch {
      // ignore
    }
    setStoredToken(null);
    clearExploreCache();
    clearSupportCache();
    setUser(null);
    setCart(null);
    setOrders([]);
    setConvList([]);
    setConvId(null);
    setMemory(null);
    setContextSug(null);
    setPendingCfm({ id: null, requiresHV: false, total: null });
    setMessages([]);
    setDemoTourOpen(false);
    setDemoTourStep(0);
  };

  if (groupRouteCode) {
    return (
      <>
        <GroupOrderView
          code={groupRouteCode}
          isAuthed={Boolean(user)}
          defaultUserName={user?.name}
          onExit={() => {
            window.history.pushState({}, "", "/");
            setGroupRouteCode(null);
            if (user) void refreshData(user);
          }}
          onPreviewReady={(conversationId) => {
            if (!user) return;
            void refreshData(user);
            if (conversationId) {
              navigate("chat");
              void loadConversation(conversationId);
            } else {
              void sendMessage("view my cart");
            }
          }}
        />
        <GenieReactionToast />
      </>
    );
  }

  if (authLoading) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-3 bg-[#F8F5F0] text-sm font-bold text-stone-600">
        <GenieMascot mood="thinking" size={88} showBadge />
        <span>Waking up Twiggy Genie...</span>
      </div>
    );
  }

  if (!user) {
    return <AuthView onAuthenticated={(u, isQuickDemo) => void bootstrapSession(u, isQuickDemo)} />;
  }

  const cartCount = cart?.items.reduce((s, i) => s + i.quantity, 0) ?? 0;
  const activeOrdersCount = orders.filter((o) => o.status !== "DELIVERED" && o.status !== "CANCELLED").length;

  const cartPanelBody = (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-stone-100 px-4 py-3">
        <button
          type="button"
          onClick={() => setCartDrawerOpen(false)}
          title="Close bag"
          className="flex items-center gap-2 rounded-lg px-1 py-0.5 text-sm font-extrabold text-stone-900 transition hover:text-orange-600"
        >
          <ShoppingBag className="h-4 w-4 text-orange-600" />
          Bag ({cartCount})
        </button>
        <div className="flex items-center gap-1">
          {cart && !cart.isEmpty && (
            <button
              onClick={() => {
                const prevCart = cart;
                const emptyCart: CartState = {
                  ...prevCart,
                  isEmpty: true,
                  restaurant: null,
                  items: [],
                  subtotalInr: 0,
                  deliveryFeeInr: 0,
                  taxesInr: 0,
                  totalInr: 0,
                  overBudget: false,
                  overBudgetByInr: 0,
                  requiresHighValueConfirm: false,
                };
                setCart(emptyCart);

                const timer = window.setTimeout(async () => {
                  delete pendingDeleteTimersRef.current.clear_cart;
                  try {
                    const nextCart = await api.clearCart();
                    setCart(nextCart);
                  } catch {
                    setCart(prevCart);
                  }
                }, 5000);
                pendingDeleteTimersRef.current.clear_cart = timer;

                triggerGenieReaction(
                  pickVariedLine("cart_clear", [
                    "Bag cleared! Fresh slate ready.",
                    "Poof! Bag emptied — tap Undo to get it back!",
                    "All cleared out! Changed your mind?",
                  ]),
                  "sad",
                  "remove",
                  false,
                  {
                    undoLabel: "Undo",
                    durationMs: 5000,
                    onUndo: () => {
                      const active = pendingDeleteTimersRef.current.clear_cart;
                      if (active) {
                        window.clearTimeout(active);
                        delete pendingDeleteTimersRef.current.clear_cart;
                      }
                      setCart(prevCart);
                      triggerGenieReaction("Bag restored! Yum is safe.", "celebrate", "add", true);
                    },
                  }
                );
              }}
              className="rounded-lg p-1.5 text-stone-400 hover:bg-red-50 hover:text-red-600"
              title="Clear bag"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            onClick={() => setCartDrawerOpen(false)}
            aria-label="Close bag"
            title="Close bag"
            className="rounded-lg p-1 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        {!cart || cart.isEmpty ? (
          <div className="py-10 text-center">
            <div className="mx-auto mb-3 flex justify-center">
              <GenieMascot mood="sad" size={70} showBadge />
            </div>
            <div className="text-sm font-extrabold text-stone-800">I&apos;m lonely without food…</div>
            <p className="mt-1 text-xs text-stone-500">
              Genie is a huge foodie! Add something yummy so I can carry your bag.
            </p>
            <button
              onClick={() => {
                setCartDrawerOpen(false);
                navigate("explore");
              }}
              className="mt-4 rounded-xl bg-orange-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-orange-700"
            >
              Feed Genie →
            </button>
          </div>
        ) : (
          <div className="space-y-3.5">
            {/* Live Bag-Carrier Genie Reaction (Empty -> Happy -> Heavy -> Overloaded >5!) */}
            <div
              className={`flex items-center gap-2.5 rounded-2xl border p-2.5 transition-all ${
                cartCount > 5
                  ? "border-amber-300 bg-amber-50/90"
                  : cartCount >= 3
                    ? "border-orange-200 bg-orange-50/70"
                    : "border-emerald-200/80 bg-emerald-50/60"
              }`}
            >
              <GenieMascot
                mood={cartCount > 5 ? "heavy_bag" : cartCount >= 3 ? "cooking" : "delicious"}
                size={cartCount > 5 ? 54 : 44}
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1 text-[11px] font-extrabold text-stone-900">
                  <span className={cartCount > 5 ? "inline-block animate-bounce" : "inline-block"}>🛍️</span>
                  <span>
                    {cartCount > 5
                      ? `Oof! ${cartCount} items — too heavy!`
                      : cartCount >= 3
                        ? `Feast mode (${cartCount} items)!`
                        : `Carrying ${cartCount} yummy item${cartCount === 1 ? "" : "s"}!`}
                  </span>
                </div>
                <div className="text-[10px] leading-snug text-stone-600">
                  {cartCount > 5
                    ? "My magic arms can barely lift this bag — ready to order before I drop it?"
                    : cartCount >= 3
                      ? "Bag is getting chunky! Checking budget & ETA live."
                      : "All items verified safe for your profile!"}
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-stone-50 p-3 border border-stone-100">
              <div className="text-xs font-extrabold text-stone-900">{cart.restaurant?.name}</div>
              <div className="mt-0.5 flex items-center gap-1 text-[11px] text-stone-500">
                <Clock className="h-3 w-3 text-orange-500" />
                {cart.etaMin} min • {cart.distanceKm} km
              </div>
            </div>

            <div className="space-y-2">
              {cart.items.map((item) => (
                <div
                  key={item.dishId}
                  className="flex items-center justify-between gap-2 rounded-xl border border-stone-100 bg-white p-2.5 shadow-sm"
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-bold text-stone-900">{item.name}</div>
                    <div className="text-[10.5px] text-stone-500">
                      ₹{formatInr(item.lineTotalInr)}
                      {item.spiceLevel >= 2 ? " • Spicy" : ""}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-1 py-0.5">
                    <button
                      onClick={() => {
                        const prevCart = cart;
                        const nextQty = item.quantity - 1;
                        if (prevCart) {
                          const nextItems =
                            nextQty <= 0
                              ? prevCart.items.filter((x) => x.dishId !== item.dishId)
                              : prevCart.items.map((x) =>
                                  x.dishId === item.dishId
                                    ? { ...x, quantity: nextQty, lineTotalInr: Math.round(x.unitPriceInr * nextQty * 100) / 100 }
                                    : x
                                );
                          const sub = Math.round(nextItems.reduce((s, x) => s + x.lineTotalInr, 0) * 100) / 100;
                          const taxes = nextItems.length === 0 ? 0 : Math.round(sub * 0.05 * 100) / 100;
                          const del = nextItems.length === 0 ? 0 : prevCart.deliveryFeeInr;
                          const plat = nextItems.length === 0 ? 0 : prevCart.platformFeeInr;
                          setCart({
                            ...prevCart,
                            isEmpty: nextItems.length === 0,
                            restaurant: nextItems.length === 0 ? null : prevCart.restaurant,
                            items: nextItems,
                            subtotalInr: sub,
                            deliveryFeeInr: del,
                            platformFeeInr: plat,
                            taxesInr: taxes,
                            totalInr: Math.round((sub + del + plat + taxes) * 100) / 100,
                          });
                        }
                        triggerGenieReaction(
                          item.quantity <= 1 ? `Removed ${item.name}.` : `Updated ${item.name} quantity!`,
                          item.quantity <= 1 ? "sad" : "cooking"
                        );
                        void api
                          .updateCartItem(item.dishId, nextQty)
                          .then((nextCart) => setCart(nextCart))
                          .catch(() => setCart(prevCart));
                      }}
                      className="p-0.5 text-stone-600 hover:text-orange-600"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="min-w-[16px] text-center text-xs font-bold">{item.quantity}</span>
                    <button
                      onClick={() => {
                        const prevCart = cart;
                        const nextQty = Math.min(20, item.quantity + 1);
                        if (prevCart) {
                          const nextItems = prevCart.items.map((x) =>
                            x.dishId === item.dishId
                              ? { ...x, quantity: nextQty, lineTotalInr: Math.round(x.unitPriceInr * nextQty * 100) / 100 }
                              : x
                          );
                          const sub = Math.round(nextItems.reduce((s, x) => s + x.lineTotalInr, 0) * 100) / 100;
                          const taxes = Math.round(sub * 0.05 * 100) / 100;
                          setCart({
                            ...prevCart,
                            items: nextItems,
                            subtotalInr: sub,
                            taxesInr: taxes,
                            totalInr: Math.round((sub + prevCart.deliveryFeeInr + prevCart.platformFeeInr + taxes) * 100) / 100,
                          });
                        }
                        triggerGenieReaction(`Added one more ${item.name}!`, "delicious");
                        void api
                          .updateCartItem(item.dishId, nextQty)
                          .then((nextCart) => setCart(nextCart))
                          .catch(() => setCart(prevCart));
                      }}
                      className="p-0.5 text-stone-600 hover:text-orange-600"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-1.5 rounded-xl border border-stone-200/70 bg-stone-50/70 p-3 text-xs">
              <div className="flex justify-between text-stone-600">
                <span>Subtotal</span>
                <span>₹{formatInr(cart.subtotalInr)}</span>
              </div>
              <div className="flex justify-between text-stone-600">
                <span>Delivery + Taxes</span>
                <span>₹{formatInr(cart.deliveryFeeInr + cart.platformFeeInr + cart.taxesInr)}</span>
              </div>
              <div className="flex justify-between border-t border-stone-200/70 pt-2 text-sm font-extrabold text-stone-900">
                <span>Total</span>
                <span>₹{formatInr(cart.totalInr)}</span>
              </div>

              <div className="pt-2">
                <div className="mb-1 flex justify-between text-[10px] font-semibold">
                  <span className="text-stone-500">Budget ₹{formatInr(cart.budgetInr)}</span>
                  <span className={cart.overBudget ? "text-amber-700" : "text-emerald-700"}>
                    {cart.overBudget ? `+₹${formatInr(cart.overBudgetByInr)}` : "Safe"}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-200/70">
                  <div
                    className={`h-full rounded-full transition-all ${
                      cart.requiresHighValueConfirm
                        ? "bg-red-500"
                        : cart.overBudget
                          ? "bg-amber-500"
                          : "bg-emerald-500"
                    }`}
                    style={{ width: `${Math.min(100, (cart.totalInr / Math.max(1, cart.budgetInr)) * 100)}%` }}
                  />
                </div>
              </div>
            </div>

            {cart.warnings.map((w, i) => (
              <div
                key={i}
                className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[10.5px] font-semibold text-amber-900"
              >
                ⚠ {w.message}
              </div>
            ))}

            <button
              onClick={() => {
                setCartDrawerOpen(false);
                void sendMessage("view my cart");
              }}
              className="w-full rounded-xl bg-stone-900 py-2.5 text-xs font-bold text-white transition hover:bg-orange-600"
            >
              Preview & Checkout in Genie →
            </button>

            {/* Schedule Order with Genie */}
            <button
              type="button"
              onClick={() => setShowScheduleBox((v) => !v)}
              className={`flex w-full items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-bold transition ${
                showScheduleBox
                  ? "border-orange-400 bg-orange-50 text-orange-800"
                  : "border-stone-200 bg-white text-stone-700 hover:border-orange-300 hover:bg-orange-50/50"
              }`}
            >
              <CalendarClock className="h-3.5 w-3.5 text-orange-500" />
              {showScheduleBox ? "Hide Scheduler" : "Schedule for Later"}
            </button>

            {showScheduleBox && (
              <div className="animate-group-pop space-y-2 rounded-2xl border border-orange-200 bg-orange-50/60 p-3 text-xs">
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: "30m", label: "+30 min" },
                    { id: "1h", label: "+1 hr" },
                    { id: "tonight8", label: "8:00 PM" },
                    { id: "tmrw1", label: "Tmrw 1 PM" },
                  ].map((slot) => (
                    <button
                      key={slot.id}
                      type="button"
                      onClick={() => setQuickSchedule(slot.id as "30m" | "1h" | "tonight8" | "tmrw1")}
                      className="rounded-lg border border-orange-200 bg-white px-2 py-1 text-[10px] font-bold text-orange-700 hover:bg-orange-100"
                    >
                      {slot.label}
                    </button>
                  ))}
                </div>
                <input
                  type="datetime-local"
                  value={scheduleWhen}
                  onChange={(e) => setScheduleWhen(e.target.value)}
                  className="h-8 w-full rounded-lg border border-stone-200 bg-white px-2 text-[11px] font-semibold outline-none focus:border-orange-500"
                />
                <input
                  value={scheduleNote}
                  onChange={(e) => setScheduleNote(e.target.value)}
                  placeholder="Optional note (e.g. keep piping hot!)"
                  className="h-8 w-full rounded-lg border border-stone-200 bg-white px-2.5 text-[11px] outline-none focus:border-orange-500"
                />
                <button
                  type="button"
                  disabled={scheduling}
                  onClick={() => void handleScheduleCart()}
                  className="w-full rounded-xl bg-orange-600 py-2 text-[11px] font-extrabold text-white shadow-sm transition hover:bg-orange-700 disabled:opacity-50"
                >
                  {scheduling ? "Scheduling..." : "⏰ Lock Scheduled Order"}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="border-t border-stone-100 bg-emerald-50/60 px-4 py-2.5 text-[10.5px] font-semibold text-emerald-800 flex items-center gap-1.5">
        <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
        <span className="truncate">
          {user.diet.toUpperCase()} {user.allergens.length ? `• No ${user.allergens.join(", ")}` : "• Guard active"}
        </span>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen bg-[#F8F5F0] text-stone-900 overflow-hidden">
      {/* ── Desktop Left Navigation Rail ─────────────────────────────────── */}
      <aside className="hidden w-[224px] shrink-0 flex-col border-r border-stone-200/80 bg-white md:flex">
        <div className="flex items-center gap-2.5 px-4 py-3.5 border-b border-stone-100">
          <button
            type="button"
            onClick={() => navigate("chat")}
            title="Twiggy Genie"
            className="shrink-0 transition-transform hover:scale-110 active:scale-95"
          >
            <GenieMascot mood={cartCount > 5 ? "heavy_bag" : sending ? "thinking" : "greeting"} size={40} />
          </button>
          <div className="min-w-0">
            <div className="text-[15px] font-extrabold tracking-tight leading-none">
              Twiggy Genie
            </div>
            <div className="mt-1 flex items-center gap-1 text-[10px] font-semibold text-stone-400">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
              MCP Live
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = page === item.key;
            return (
              <button
                key={item.key}
                data-tour={`nav-${item.key}`}
                onClick={() => navigate(item.key)}
                className={`group/nav relative flex w-full items-center justify-between overflow-hidden rounded-xl px-3 py-2.5 text-xs font-bold transition-all duration-200 ease-out active:scale-[0.97] ${
                  active
                    ? "bg-stone-900 text-white shadow-sm translate-x-0.5"
                    : "text-stone-600 hover:bg-stone-100 hover:text-stone-900 hover:translate-x-1"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon
                    className={`h-4 w-4 transition-transform duration-200 ${
                      active
                        ? "nav-icon-pop text-orange-400 scale-110"
                        : "text-stone-400 group-hover/nav:text-orange-500 group-hover/nav:scale-110"
                    }`}
                  />
                  {item.label}
                </span>
                {item.key === "orders" && activeOrdersCount > 0 ? (
                  <span className="rounded-full bg-orange-500 px-1.5 py-0.5 text-[9.5px] font-bold text-white shadow-sm">
                    {activeOrdersCount}
                  </span>
                ) : active ? (
                  <span className="nav-pill-bar h-2 w-2 shrink-0 rounded-full bg-orange-500 shadow-[0_0_8px_rgba(249,115,22,0.85)]" />
                ) : null}
              </button>
            );
          })}

          <div className="pt-3 mt-3 border-t border-stone-100">
            <button
              data-tour="group-btn"
              onClick={openGroupModal}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-orange-700 bg-orange-50 hover:bg-orange-100 transition"
            >
              <Users className="h-4 w-4" />
              Start Group Order
            </button>
          </div>

          {page === "chat" && convList.length > 0 && (
            <div className="pt-4">
              <div className="mb-1.5 flex items-center justify-between px-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                  Recent Chats
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void clearAllConversations()}
                    title="Clear all chat history"
                    className={`rounded px-1.5 py-0.5 text-[9.5px] font-bold transition ${
                      confirmClearChats
                        ? "bg-red-600 text-white shadow-sm"
                        : "text-stone-400 hover:bg-red-50 hover:text-red-600"
                    }`}
                  >
                    {confirmClearChats ? "Sure?" : "Clear"}
                  </button>
                  <button
                    onClick={() => void startNewChat()}
                    title="New chat"
                    className="text-stone-400 hover:text-orange-600"
                  >
                    <MessageSquarePlus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <div className="max-h-44 space-y-0.5 overflow-y-auto">
                {convList.slice(0, 12).map((c) => (
                  <div
                    key={c.id}
                    className={`group flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] transition ${
                      c.id === convId
                        ? "bg-stone-100 font-bold text-stone-900"
                        : "text-stone-500 hover:bg-stone-50"
                    }`}
                  >
                    <button
                      onClick={() => void loadConversation(c.id)}
                      className="min-w-0 flex-1 truncate py-0.5 text-left"
                    >
                      {c.title}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void deleteOneConversation(c.id);
                      }}
                      title="Delete chat"
                      aria-label={`Delete ${c.title}`}
                      className="shrink-0 rounded-md p-1 text-stone-400 opacity-80 transition hover:bg-red-50 hover:text-red-600 group-hover:opacity-100 active:scale-90"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </nav>

        {/* User Footer -> living city + diet animated card, click goes straight to Profile */}
        <div className="border-t border-stone-100 p-3">
          {(() => {
            const cityTheme: Record<string, { a: string; b: string; da: string; db: string; icon: string; anim: string }> = {
              Chennai: { a: "#e0f2fe", b: "#fef3c7", da: "rgba(14, 165, 233, 0.22)", db: "rgba(245, 158, 11, 0.16)", icon: "🌊", anim: "wave-bob" },
              Bengaluru: { a: "#dcfce7", b: "#fef9c3", da: "rgba(16, 185, 129, 0.2)", db: "rgba(234, 179, 8, 0.12)", icon: "🌿", anim: "leaf-sway" },
              Mumbai: { a: "#ffedd5", b: "#ffe4e6", da: "rgba(249, 115, 22, 0.22)", db: "rgba(244, 63, 94, 0.16)", icon: "🌅", anim: "wave-bob" },
              Delhi: { a: "#fef3c7", b: "#ffedd5", da: "rgba(245, 158, 11, 0.2)", db: "rgba(234, 88, 12, 0.14)", icon: "✨", anim: "genie-float" },
              Hyderabad: { a: "#ede9fe", b: "#fef3c7", da: "rgba(139, 92, 246, 0.22)", db: "rgba(245, 158, 11, 0.14)", icon: "💎", anim: "genie-float" },
              Pune: { a: "#ccfbf1", b: "#dcfce7", da: "rgba(20, 184, 166, 0.2)", db: "rgba(34, 197, 94, 0.14)", icon: "🍃", anim: "leaf-sway" },
            };
            const ct = cityTheme[user.city] ?? cityTheme.Chennai;
            const dietMeta =
              user.diet === "jain"
                ? { label: "Jain", dot: "bg-emerald-600" }
                : user.diet === "veg"
                  ? { label: "Veg", dot: "bg-green-500" }
                  : user.diet === "eggetarian"
                    ? { label: "Eggetarian", dot: "bg-amber-500" }
                    : { label: "Non-Veg", dot: "bg-red-500" };
            return (
              <div
                style={
                  {
                    "--city-a": ct.a,
                    "--city-b": ct.b,
                    "--city-dark-a": ct.da,
                    "--city-dark-b": ct.db,
                  } as React.CSSProperties
                }
                className="sidebar-profile-card group/prof relative flex items-center justify-between gap-1.5 overflow-hidden rounded-2xl border p-2 shadow-sm transition hover:shadow-md"
              >
                {/* Right-aligned landmark vignette so avatar & text stay crisp while the full landmark breathes cleanly */}
                {["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"].includes(user.city) && (
                  <>
                    <img
                      src={`/images/city_${user.city.toLowerCase()}.jpg`}
                      alt={user.city}
                      aria-hidden="true"
                      className={`city-photo-fade pointer-events-none absolute inset-0 h-full w-full object-cover transition-opacity duration-300 group-hover/prof:opacity-95 ${
                        user.city === "Hyderabad"
                          ? "object-[center_28%]"
                          : user.city === "Pune" || user.city === "Bengaluru" || user.city === "Delhi"
                            ? "object-[center_36%]"
                            : user.city === "Mumbai"
                              ? "object-[center_58%]"
                              : "object-[center_44%]"
                      }`}
                    />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-stone-900 via-stone-900/90 to-stone-900/20" />
                  </>
                )}
                <svg
                  viewBox="0 0 220 40"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                  className="sidebar-wave pointer-events-none absolute -bottom-1 left-0 right-0 h-5 w-[115%] opacity-30"
                >
                  <path
                    d="M0 24 Q28 10 56 22 T112 22 T168 22 T224 20 L224 40 L0 40 Z"
                    fill="currentColor"
                    className="text-orange-400/50"
                  />
                </svg>

                <button
                  onClick={() => navigate("profile")}
                  className="relative z-10 flex min-w-0 flex-1 items-center gap-2 text-left"
                >
                  <CharacterAvatar avatar={resolveAvatar(user.name, userAvatarId)} name={user.name} sizeClass="h-8 w-8 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[12px] font-extrabold leading-tight text-white drop-shadow">
                      {user.name}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 whitespace-nowrap text-[9.5px] font-bold text-white/90 drop-shadow">
                      <span>{user.city}</span>
                      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dietMeta.dot}`} />
                      <span>{dietMeta.label}</span>
                    </div>
                  </div>
                </button>
                <button
                  onClick={() => void handleLogout()}
                  title="Sign out"
                  className="relative z-10 shrink-0 rounded-lg p-1 text-white/80 transition hover:bg-white/20 hover:text-white"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })()}
        </div>
      </aside>

      {/* ── Center Content Area ──────────────────────────────────────────── */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden pb-14 md:pb-0">
        {/* Compact Top Bar */}
        <header className="relative z-40 flex shrink-0 items-center justify-between border-b border-stone-200/70 bg-white/85 px-4 py-2.5 backdrop-blur">
          <div className="flex min-w-0 items-center gap-2">
            <button
              onClick={() => navigate("profile")}
              className="group/loc inline-flex min-w-0 items-center gap-2 rounded-full border border-stone-200/90 bg-stone-50 px-3 py-1.5 text-xs font-semibold text-stone-800 transition-all duration-200 hover:border-orange-300 hover:bg-orange-50/70 hover:shadow-sm active:scale-[0.98]"
            >
              <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-orange-500/15">
                <MapPin className="h-3 w-3 text-orange-600 transition-transform duration-300 group-hover/loc:-translate-y-0.5 group-hover/loc:scale-110" />
              </span>
              <span className="truncate max-w-[160px] sm:max-w-xs">{user.addressText}</span>
              <ChevronRight className="h-3 w-3 shrink-0 text-stone-400 transition-transform duration-200 group-hover/loc:translate-x-0.5 group-hover/loc:text-orange-500" />
            </button>
            <button
              type="button"
              onClick={() => {
                playSound("toggle_on");
                handleTourStepChange(0);
                setDemoTourOpen(true);
              }}
              title="Start Genie's guided button-by-button demo tour"
              className="tour-launch-btn inline-flex shrink-0 items-center gap-1.5 rounded-full border border-orange-300/90 px-3 py-1.5 text-xs font-extrabold text-orange-700 shadow-sm transition hover:scale-[1.03] hover:shadow-md active:scale-95"
            >
              <Sparkles className="tour-launch-icon h-3.5 w-3.5 text-orange-500" />
              <span className="hidden sm:inline">Tour</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            {page === "chat" && (
              <button
                onClick={() => void startNewChat()}
                className="inline-flex items-center gap-1 rounded-xl border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
              >
                <MessageSquarePlus className="h-3.5 w-3.5 text-orange-500" />
                <span className="hidden sm:inline">New Chat</span>
              </button>
            )}
            <button
              type="button"
              data-tour="theme-btn"
              onClick={toggleTheme}
              title={theme === "dark" ? "Switch to light theme (Sun rise)" : "Switch to dark theme (Moon rise)"}
              aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
              className={`relative inline-flex h-8 w-8 items-center justify-center overflow-hidden rounded-xl border transition-colors duration-500 active:scale-90 ${
                theme === "dark"
                  ? "border-indigo-500/40 bg-indigo-950/70 text-indigo-200 hover:border-amber-400/60"
                  : "border-amber-200 bg-amber-50 text-amber-600 hover:border-indigo-300"
              }`}
            >
              {/* Subtle horizon line */}
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute inset-x-1 bottom-1 h-px rounded-full transition-colors duration-500 ${
                  theme === "dark" ? "bg-indigo-300/30" : "bg-amber-400/45"
                }`}
              />
              {/* Sun rises in light mode, sets below horizon in dark mode */}
              <span
                aria-hidden="true"
                className={`celestial-icon ${
                  theme === "light" ? "celestial-active text-amber-500" : "celestial-sun-set text-amber-400"
                }`}
              >
                <Sun className="h-4 w-4" />
              </span>
              {/* Moon rises in dark mode with tiny twinkle stars, sets below horizon in light mode */}
              <span
                aria-hidden="true"
                className={`celestial-icon ${
                  theme === "dark" ? "celestial-active text-amber-200" : "celestial-moon-set text-indigo-500"
                }`}
              >
                <Moon className="h-4 w-4" />
                {theme === "dark" && (
                  <>
                    <span className="absolute right-1.5 top-1.5 h-1 w-1 animate-pulse rounded-full bg-amber-200" />
                    <span className="absolute left-1.5 top-2 h-0.5 w-0.5 animate-pulse rounded-full bg-indigo-200" />
                  </>
                )}
              </span>
            </button>
            <div data-tour="voice-btn" className="shrink-0">
              <VoiceControl
                prefs={voicePrefs}
                isSpeaking={isSpeaking}
                voices={voices}
                onToggleMain={toggleVoiceMain}
                onChangePrefs={updateVoicePrefs}
                onPreview={(p) => speakText(VOICE_TONES[p.tone].sample, p, true)}
                onStop={stopSpeaking}
              />
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={incognitoMode}
              onClick={() => {
                const next = !incognitoMode;
                setIncognitoMode(next);
                playSound(next ? "toggle_on" : "toggle_off");
                triggerGenieReaction(
                  next
                    ? "AI Incognito ON — private orders won't train your usuals!"
                    : "AI Incognito OFF — normal preference memory active.",
                  next ? "spy" : "greeting",
                  undefined,
                  true
                );
              }}
              title={
                incognitoMode
                  ? "AI Incognito ON — click to turn off"
                  : "AI Incognito Mode — keep order private from memory"
              }
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border py-1 pl-1.5 pr-2.5 text-[11px] font-extrabold transition-all active:scale-95 ${
                incognitoMode
                  ? "incognito-pill-on border-indigo-400 bg-indigo-950 text-indigo-100"
                  : "border-stone-200 bg-white text-stone-600 hover:border-indigo-300 hover:bg-indigo-50/50"
              }`}
            >
              <span className={`flex items-center transition-transform duration-300 ${incognitoMode ? "scale-110" : "opacity-85"}`}>
                <GenieMascot mood="spy" size={24} />
              </span>
              <span className="hidden lg:inline">{incognitoMode ? "Incognito ON" : "Incognito"}</span>
            </button>
            <button
              data-tour="bag-btn"
              onClick={() => setCartDrawerOpen((v) => !v)}
              title={cartDrawerOpen ? "Close bag" : "Open bag"}
              className="relative inline-flex items-center gap-1.5 rounded-xl bg-stone-900 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-orange-600 active:scale-95"
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              {cartCount}
            </button>
          </div>
        </header>

        {/* Active Page (smooth fade + lift transition on every sidebar click!) */}
        <div key={page} className="page-enter relative z-10 flex min-h-0 flex-1 flex-col overflow-hidden">
        {page === "profile" && (
          <ProfilePage
            user={user}
            onSaved={(updated) => {
              const safetyChanged =
                updated.city !== user.city ||
                updated.diet !== user.diet ||
                [...updated.allergens].sort().join(",") !== [...user.allergens].sort().join(",");
              setUser(updated);
              if (safetyChanged) clearExploreCache();
              // Refresh cart/orders/weather in the background so Save & Apply feels instant!
              void refreshData(updated).catch(() => {});
            }}
          />
        )}

        {page === "explore" && (
          <ExplorePage
            user={user}
            currentCartRestaurantId={cart?.isEmpty ? null : cart?.restaurant?.id ?? null}
            currentCartRestaurantName={cart?.isEmpty ? null : cart?.restaurant?.name ?? null}
            initialRestaurantId={exploreTargetRestId}
            onInitialRestaurantHandled={() => setExploreTargetRestId(null)}
            onCartChanged={(next) => {
              setCart(next);
            }}
          />
        )}

        {page === "orders" && (
          <OrdersPage
            orders={orders}
            onRefresh={() => void api.getOrders().then((o) => setOrders(o.orders))}
            onReordered={(next) => {
              setCart(next);
            }}
          />
        )}

        {page === "architecture" && <ArchitecturePage />}

        {page === "support" && <SupportPage orders={orders} />}

        {page === "chat" && (
          <>
            <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-5 md:px-8">
              <div className="mx-auto max-w-3xl space-y-4">
                {messages.length === 0 && (
                  <div className="space-y-5 py-6">
                    {contextSug && (
                      <button
                        onClick={() => void sendMessage(contextSug.suggestionPrompt)}
                        className="flex w-full items-center justify-between gap-3 rounded-2xl border border-orange-200/70 bg-gradient-to-r from-orange-50 via-amber-50 to-white px-4 py-3 text-left shadow-sm transition hover:border-orange-300"
                      >
                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white shadow-sm">
                            {contextSug.isRainy ? (
                              <CloudRain className="h-5 w-5 text-sky-500" />
                            ) : /dinner|late|night|evening/i.test(contextSug.headline) || new Date().getHours() >= 19 || new Date().getHours() < 6 ? (
                              <Moon className="h-5 w-5 text-indigo-500" />
                            ) : (
                              <Sun className="h-5 w-5 text-orange-500" />
                            )}
                          </div>
                          <div>
                            <div className="text-xs font-extrabold text-stone-900">
                              {contextSug.headline}
                            </div>
                            <div className="text-[11px] text-stone-600">
                              Tap to ask: &ldquo;{contextSug.suggestionPrompt}&rdquo;
                            </div>
                          </div>
                        </div>
                        <Sparkles className="h-4 w-4 shrink-0 text-orange-500" />
                      </button>
                    )}

                    <div className="text-center pt-2">
                      <div className="mb-3 flex justify-center">
                        <GenieMascot
                          mood={voiceActive ? "listening" : isSpeaking ? "speaking" : "greeting"}
                          size={88}
                          showBadge
                        />
                      </div>
                      <h1 className="text-2xl font-extrabold tracking-tight text-stone-900">
                        Hey {user.name.split(" ")[0]}, what sounds good?
                      </h1>
                      <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-stone-500">
                        Speak or type in English or Hinglish. Every dish runs through deterministic diet, allergen, and prompt-injection checks over MCP.
                      </p>

                      {memory?.suggestionText && (
                        <button
                          onClick={() => void sendMessage("Order my usual please")}
                          className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-4 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                        >
                          <History className="h-3.5 w-3.5" />
                          {memory.suggestionText}
                        </button>
                      )}

                      <div data-tour="demo-chips" className="mt-6 space-y-2">
                        <div className="text-center text-[10px] font-bold uppercase tracking-wider text-stone-400">
                          Evaluator Guardrail Demos
                        </div>
                        <div className="flex flex-wrap justify-center gap-2">
                          {QUICK_PROMPTS.map((qp) => (
                            <button
                              key={qp.label}
                              onClick={() => void sendMessage(qp.text)}
                              className="rounded-full border border-stone-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-stone-700 shadow-sm transition hover:border-orange-300 hover:bg-orange-50 hover:text-orange-800"
                            >
                              {qp.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
                  >
                    <div
                      className={
                        msg.role === "user"
                          ? "max-w-[82%] rounded-2xl rounded-br-sm bg-stone-900 px-4 py-2.5 text-sm text-white shadow-sm"
                          : "w-full max-w-[92%]"
                      }
                    >
                      {msg.role === "assistant" ? (
                        <div className="flex items-start gap-2.5">
                          {(() => {
                            const msgMood = detectGenieMood({
                              text: msg.content,
                              streaming: msg.streaming,
                              activeTools: msg.activeTools,
                              hasBlocked: msg.toolTraces?.some((t) => t.status === "blocked"),
                              hasInjection: msg.toolTraces?.some((t) =>
                                t.guardrailBadges?.some((b) => b.includes("Injection"))
                              ),
                              hasOrderPlaced: msg.cards?.some((c) => c.type === "order_placed"),
                              hasHighValue: msg.cards?.some((c) => Boolean(c.requiresHighValueConfirm)),
                              hasPreview: msg.cards?.some((c) => c.type === "order_preview"),
                              hasRestaurants: msg.cards?.some((c) => c.type === "restaurant"),
                              isError: msg.content.startsWith("Error:") || msg.content.startsWith("Oops:"),
                              isSpeaking: isSpeaking && messages[messages.length - 1]?.id === msg.id,
                            });
                            return (
                              <button
                                type="button"
                                onClick={() => {
                                  if (msgMood === "question") playSound("genie_question");
                                  else if (msgMood === "alarm") playSound("block");
                                  else if (msgMood === "celebrate") playSound("order");
                                  else if (msgMood === "cooking" || msgMood === "delicious") playSound("add");
                                  else if (msgMood === "sad") playSound("remove");
                                  else playSound("genie_reply");
                                }}
                                title="Tap Genie for its mood chime!"
                                className="mt-1 hidden w-[74px] shrink-0 cursor-pointer justify-center transition-transform hover:scale-105 active:scale-95 sm:flex"
                              >
                                <GenieMascot size={62} showBadge mood={msgMood} />
                              </button>
                            );
                          })()}
                          <div className="min-w-0 flex-1">
                          <ToolTraceBox traces={msg.toolTraces} />
                          <div className="rounded-2xl rounded-tl-sm border border-stone-200/80 bg-white px-4 py-3 shadow-sm">
                            {msg.content ? (
                              <RichText content={msg.content} />
                            ) : msg.streaming ? (
                              <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500">
                                <span className="h-2 w-2 rounded-full bg-orange-500 animate-pulse-soft" />
                                {msg.activeTools && msg.activeTools.length > 0 ? (
                                  <span className="inline-flex flex-wrap items-center gap-1.5">
                                    <span>Running</span>
                                    {msg.activeTools.map((toolName) => (
                                      <code
                                        key={toolName}
                                        className="rounded-md border border-orange-200 bg-orange-50 px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-orange-700"
                                      >
                                        {toolName}()
                                      </code>
                                    ))}
                                  </span>
                                ) : (
                                  <span>Thinking &amp; calling Twiggy MCP tools...</span>
                                )}
                              </div>
                            ) : null}

                            {(() => {
                              const seenRestIds = new Set<string>();
                              const lastPreviewIdx = (msg.cards ?? []).reduce(
                                (last, c, idx) => (c.type === "order_preview" ? idx : last),
                                -1
                              );
                              return msg.cards?.map((card, ci) => {
                              if (card.type === "restaurant_suggestions") {
                                const rests = ((card.restaurants as Array<Record<string, unknown>>) ?? []).filter((r) => {
                                  const rid = String(r.id ?? "");
                                  if (!rid || seenRestIds.has(rid)) return false;
                                  seenRestIds.add(rid);
                                  return true;
                                });
                                if (rests.length === 0) return null;
                                return (
                                  <div key={ci} className="mt-3 grid gap-2 sm:grid-cols-3">
                                    {rests.map((r) => {
                                      const topDish = ((r.topDishes as Array<Record<string, unknown>>) ?? [])[0];
                                      const restId = String(r.id);
                                      const dishId = topDish ? String(topDish.dishId) : "";
                                      const dishName = topDish ? String(topDish.name ?? "") : "";
                                      const dishPrice = topDish ? String(topDish.priceInr ?? "") : "";
                                      const isAdding = addingDishId === dishId;
                                      return (
                                        <div
                                          key={restId}
                                          className="flex flex-col justify-between overflow-hidden rounded-xl border border-stone-200/80 bg-stone-50/70 text-xs transition hover:border-orange-300"
                                        >
                                          <button
                                            type="button"
                                            onClick={() => handleOpenRestaurantFromChat(restId)}
                                            className="w-full text-left"
                                          >
                                            <div className="relative h-20 w-full overflow-hidden">
                                              <FoodImage
                                                src={getRestaurantImageUrl(
                                                  String(r.name),
                                                  Array.isArray(r.cuisineTags) ? (r.cuisineTags as string[]) : [],
                                                  restId
                                                )}
                                                alt={String(r.name)}
                                                className="h-full w-full"
                                              />
                                              <span className="absolute right-1.5 top-1.5 rounded bg-emerald-600/95 px-1.5 py-0.5 text-[10px] font-bold text-white shadow">
                                                ★ {String(r.rating)}
                                              </span>
                                            </div>
                                            <div className="p-2.5 pb-1.5">
                                              <div className="font-bold text-stone-900 line-clamp-1 hover:text-orange-700">
                                                {String(r.name)}
                                              </div>
                                              <div className="mt-0.5 text-[10.5px] text-stone-500">
                                                {String(r.etaMin)} min • From ₹{String(r.minPriceInr)}
                                              </div>
                                              {Array.isArray(r.cuisineTags) && r.cuisineTags.length > 0 && (
                                                <div className="mt-0.5 text-[10px] text-stone-400 line-clamp-1">
                                                  {(r.cuisineTags as string[]).slice(0, 2).join(" • ")}
                                                </div>
                                              )}
                                              {Array.isArray(r.securityFlags) && r.securityFlags.length > 0 && (
                                                <div className="mt-1 inline-flex rounded-full bg-indigo-100 px-1.5 py-0.5 text-[9.5px] font-bold text-indigo-700">
                                                  🛡 Injection stripped
                                                </div>
                                              )}
                                            </div>
                                          </button>

                                          <div className="mx-2.5 mb-2.5 space-y-1.5 border-t border-stone-200/60 pt-2">
                                            <button
                                              type="button"
                                              onClick={() => handleOpenRestaurantFromChat(restId)}
                                              className="w-full rounded-lg border border-stone-200 bg-white py-1 text-[10.5px] font-bold text-stone-700 hover:border-orange-300 hover:text-orange-700 transition"
                                            >
                                              View Menu →
                                            </button>
                                            {topDish && (
                                              <button
                                                type="button"
                                                disabled={isAdding || Boolean(addingDishId)}
                                                onClick={() => void handleQuickAddDish(dishId, dishName)}
                                                title={`Add 1× ${dishName} (₹${dishPrice})`}
                                                className="flex w-full items-center justify-between gap-1 rounded-lg bg-orange-50 border border-orange-200 px-2 py-1 text-[10px] font-bold text-orange-800 hover:bg-orange-100 transition active:scale-95 disabled:opacity-50"
                                              >
                                                <span className="truncate">
                                                  {isAdding ? "Adding..." : `+ ${dishName}`}
                                                </span>
                                                <span className="shrink-0">₹{dishPrice}</span>
                                              </button>
                                            )}
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                );
                              }

                              if (card.type === "order_preview") {
                                if (ci !== lastPreviewIdx) return null;
                                const items = (card.items as Array<Record<string, unknown>>) ?? [];
                                const reqHV = Boolean(card.requiresHighValueConfirm);
                                const cfmId = String(card.confirmationId ?? "");
                                const isActivePreview = pendingCfm.id === cfmId;
                                return (
                                  <div
                                    key={ci}
                                    className={`mt-3 overflow-hidden rounded-2xl border shadow-sm ${
                                      reqHV ? "border-amber-300 bg-amber-50/50" : "border-orange-200 bg-orange-50/35"
                                    }`}
                                  >
                                    <div className="flex items-center justify-between border-b border-stone-200/70 bg-white/90 px-4 py-2">
                                      <span className="text-[11px] font-extrabold uppercase tracking-wide text-stone-700">
                                        Order Preview
                                      </span>
                                      <span className="font-mono text-[10px] text-stone-400">
                                        {cfmId.slice(0, 14)}…
                                      </span>
                                    </div>
                                    <div className="space-y-2 p-4 text-xs">
                                      <div className="flex justify-between font-bold text-stone-900">
                                        <span>{String((card.restaurant as Record<string, unknown>)?.name ?? "")}</span>
                                        <span className="inline-flex items-center gap-1 text-orange-700">
                                          <Clock className="h-3.5 w-3.5" /> {String(card.etaMin)} min
                                        </span>
                                      </div>
                                      <div className="space-y-1 border-y border-stone-200/70 py-2">
                                        {items.map((it) => (
                                          <div key={String(it.dishId)} className="flex justify-between text-stone-700">
                                            <span>
                                              {String(it.name)} ×{String(it.quantity)}
                                            </span>
                                            <span className="font-semibold">₹{formatInr(it.lineTotalInr as number)}</span>
                                          </div>
                                        ))}
                                      </div>
                                      <div className="flex justify-between text-sm font-extrabold text-stone-900">
                                        <span>Total</span>
                                        <span>₹{formatInr(card.totalInr as number)}</span>
                                      </div>
                                      {reqHV && (
                                        <div className="flex items-center gap-1.5 rounded-lg bg-amber-100 px-2.5 py-1.5 text-[11px] font-bold text-amber-900">
                                          <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                                          Exceeds ₹2,000 safety limit — confirm explicitly
                                        </div>
                                      )}
                                      {isActivePreview && (
                                        <div className="flex flex-wrap gap-2 pt-1">
                                          <button
                                            disabled={sending}
                                            onClick={() =>
                                              void sendMessage(
                                                reqHV
                                                  ? `Yes, I confirm this ₹${card.totalInr} high-value order`
                                                  : "Yes, confirm and place the order",
                                                reqHV ? "confirm_high_value" : "confirm_order"
                                              )
                                            }
                                            className="flex-1 rounded-xl bg-orange-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-orange-700 disabled:opacity-50"
                                          >
                                            {reqHV
                                              ? `Confirm High-Value ₹${formatInr(card.totalInr as number)}`
                                              : `Confirm & Order (₹${formatInr(card.totalInr as number)})`}
                                          </button>
                                          <button
                                            disabled={sending}
                                            onClick={() => void sendMessage("No wait, don't place it")}
                                            className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-semibold text-stone-600 hover:bg-stone-50"
                                          >
                                            Cancel
                                          </button>
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                );
                              }

                              if (card.type === "order_placed" || card.type === "order_status") {
                                const oid = String(card.orderId ?? "");
                                const hasNewerSameOrder =
                                  Boolean(oid) &&
                                  msg.cards!.slice(ci + 1).some(
                                    (later) =>
                                      (later.type === "order_placed" || later.type === "order_status") &&
                                      String(later.orderId ?? "") === oid
                                  );
                                if (hasNewerSameOrder) return null;
                                return (
                                  <OrderTrackerCard
                                    key={oid || ci}
                                    initialOrder={card as unknown as OrderSummary}
                                    onUpdated={() => void api.getOrders().then((o) => setOrders(o.orders))}
                                  />
                                );
                              }

                              return null;
                            });
                            })()}
                          </div>
                          </div>
                        </div>
                      ) : (
                        msg.content
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Sleek Animated Composer */}
            <div className="shrink-0 border-t border-stone-200/70 bg-white/95 px-4 py-3 backdrop-blur md:px-8">
              <form
                data-tour="chat-input"
                onSubmit={(e) => {
                  e.preventDefault();
                  void sendMessage(input);
                }}
                className="composer-shell mx-auto flex max-w-3xl items-center gap-2 rounded-3xl border border-stone-200/90 bg-stone-50/80 p-1.5 transition-all duration-200"
              >
                <button
                  type="button"
                  onClick={toggleVoice}
                  title={voiceActive ? "Stop listening" : "Speak your order (English / Hinglish)"}
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border transition-all active:scale-95 ${
                    voiceActive
                      ? "border-red-500 bg-gradient-to-br from-red-500 to-orange-500 text-white shadow-lg shadow-red-500/30"
                      : "border-orange-200/80 bg-gradient-to-br from-orange-50 to-white text-orange-600 hover:border-orange-400 hover:shadow-sm"
                  }`}
                >
                  {voiceActive ? <VoiceWaveBars active speaking /> : <Mic className="h-4 w-4" />}
                </button>
                <input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Tab" && !input.trim() && activePlaceholder) {
                      e.preventDefault();
                      setInput(activePlaceholder);
                    }
                  }}
                  disabled={sending}
                  placeholder={
                    voiceActive
                      ? "Listening in English or Hinglish..."
                      : `Ask Genie: "${activePlaceholder}" (Tab)`
                  }
                  className="h-10 flex-1 bg-transparent px-2 text-sm font-medium outline-none"
                />
                <button
                  type="submit"
                  disabled={sending || !input.trim()}
                  className="group/send flex h-10 shrink-0 items-center gap-1.5 rounded-2xl bg-gradient-to-r from-orange-500 to-orange-600 px-5 text-sm font-bold text-white shadow-sm shadow-orange-500/25 transition hover:from-orange-600 hover:to-red-500 active:scale-95 disabled:opacity-45"
                >
                  <Send className="h-4 w-4 transition-transform group-hover/send:translate-x-0.5 group-hover/send:-translate-y-0.5" />
                  <span className="hidden sm:inline">Send</span>
                </button>
              </form>
            </div>
          </>
        )}
        </div>
      </div>

      {/* ── Slide-Over Cart Drawer (all viewports — opens & closes cleanly via Bag button, X, backdrop, or Esc!) ─ */}
      {cartDrawerOpen && (
        <div
          className="fixed inset-0 z-[105] flex justify-end bg-black/40 backdrop-blur-xs"
          onClick={() => setCartDrawerOpen(false)}
        >
          <div
            data-tour="bag-panel"
            className="h-full w-full max-w-[320px] bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {cartPanelBody}
          </div>
        </div>
      )}

      {/* ── Mobile Bottom Navigation Bar ─────────────────────────────────── */}
      <nav className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-around border-t border-stone-200 bg-white/95 py-1.5 backdrop-blur md:hidden">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = page === item.key;
          return (
            <button
              key={item.key}
              data-tour={`nav-${item.key}`}
              onClick={() => navigate(item.key)}
              className={`flex flex-col items-center gap-0.5 rounded-xl px-2 py-1 text-[10px] font-bold ${
                active ? "text-orange-600" : "text-stone-400"
              }`}
            >
              <Icon className="h-4 w-4" />
              {item.label.split(" ")[0]}
            </button>
          );
        })}
      </nav>

      {/* ── Create Group Order Modal ─────────────────────────────────────── */}
      {showGroupModal && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          onClick={() => setShowGroupModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Start a Group Order"
            className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-stone-900">Start a Group Order</h3>
              <button onClick={() => setShowGroupModal(false)} className="text-stone-400 hover:text-stone-700">
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mb-4 text-xs text-stone-500">
              Share one link so friends can browse the menu & add dishes safely — checked against each friend&apos;s own diet & allergens!
            </p>
            <div className="space-y-3">
              <input
                value={groupTitle}
                onChange={(e) => setGroupTitle(e.target.value)}
                placeholder="Room title (e.g. Friday Team Lunch)"
                className="h-10 w-full rounded-xl border border-stone-200 bg-stone-50/70 px-3 text-sm font-semibold outline-none transition focus:border-orange-500 focus:bg-white"
              />
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] font-bold text-stone-500">
                  <span>Pick a restaurant</span>
                  <span>{groupRestList.length} kitchens</span>
                </div>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
                  <input
                    value={groupRestSearch}
                    onChange={(e) => setGroupRestSearch(e.target.value)}
                    placeholder="Filter kitchens or areas..."
                    className="h-9 w-full rounded-xl border border-stone-200 bg-stone-50/70 pl-8 pr-3 text-xs outline-none transition focus:border-orange-500 focus:bg-white"
                  />
                </div>
                <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                  {groupRestList
                    .filter((r) => {
                      const q = groupRestSearch.trim().toLowerCase();
                      if (!q) return true;
                      return `${r.name} ${r.area} ${(r.cuisineTags ?? []).join(" ")}`.toLowerCase().includes(q);
                    })
                    .map((r, idx) => {
                      const selected = r.id === groupRestId;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          style={{ animationDelay: `${Math.min(idx * 25, 220)}ms` }}
                          onClick={() => {
                            setGroupRestId(r.id);
                            playSound("select");
                          }}
                          className={`sort-card-anim group/gr flex w-full items-center gap-2.5 rounded-2xl border p-2 text-left transition active:scale-[0.985] ${
                            selected
                              ? "border-orange-500 bg-orange-50/90 shadow-sm ring-1 ring-orange-400/50"
                              : "border-stone-200/80 bg-white hover:-translate-y-0.5 hover:border-orange-300 hover:shadow-sm"
                          }`}
                        >
                          <div className="h-11 w-14 shrink-0 overflow-hidden rounded-xl">
                            <FoodImage
                              src={getRestaurantImageUrl(r.name, r.cuisineTags, r.id)}
                              alt={r.name}
                              className="h-full w-full transition-transform duration-300 group-hover/gr:scale-110"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-extrabold text-stone-900">{r.name}</div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-stone-500">
                              <span className="truncate">{r.area}</span>
                              {r.rating != null && (
                                <span className="inline-flex items-center gap-0.5 rounded bg-emerald-50 px-1.5 py-0.5 font-bold text-emerald-700">
                                  <Star className="h-2.5 w-2.5 fill-emerald-600 text-emerald-600" />
                                  {r.rating}
                                </span>
                              )}
                              {r.etaMin != null && <span>• {r.etaMin}m</span>}
                            </div>
                          </div>
                          <span
                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition ${
                              selected
                                ? "scale-105 border-orange-500 bg-orange-500 text-white shadow-sm"
                                : "border-stone-200 bg-stone-50 text-transparent group-hover/gr:border-orange-300"
                            }`}
                          >
                            <Check className="h-3.5 w-3.5" />
                          </span>
                        </button>
                      );
                    })}
                </div>
              </div>
              <button
                onClick={() => void handleCreateGroup()}
                className="w-full rounded-xl bg-orange-600 py-2.5 text-sm font-bold text-white hover:bg-orange-700"
              >
                Create Shareable Link
              </button>
            </div>
          </div>
        </div>
      )}

      <GenieDemoTour
        open={demoTourOpen}
        stepIndex={demoTourStep}
        onStepChange={handleTourStepChange}
        onClose={handleCloseTour}
      />

      <GenieReactionToast />
    </div>
  );
}
