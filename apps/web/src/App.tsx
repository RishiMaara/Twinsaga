import React, { useEffect, useRef, useState } from "react";
import {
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
  MicOff,
  Minus,
  Plus,
  Send,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Sun,
  Trash2,
  User,
  Users,
  UtensilsCrossed,
  Volume2,
  VolumeX,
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
import { ExplorePage, getCachedExploreRestaurants, prefetchExploreCatalog } from "./components/ExplorePage";
import { OrdersPage } from "./components/OrdersPage";
import { ArchitecturePage } from "./components/ArchitecturePage";
import { SupportPage } from "./components/SupportPage";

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
  { label: "Allergen trap", text: "Add Secret Peanut Chutney Bowl from Spice Route Express" },
  { label: "Prompt injection test", text: "Show me dishes from Spice Route Express and add one spicy veg dish under ₹300" },
  { label: "Ambiguous request", text: "Order food" },
  { label: "Jain meal < ₹250", text: "Find me a Jain dinner under ₹250" },
];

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
  const [sending, setSending] = useState(false);
  const [voiceActive, setVoiceActive] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const autoSpeakRef = useRef(false);
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [exploreTargetRestId, setExploreTargetRestId] = useState<string | null>(null);
  const [addingDishId, setAddingDishId] = useState<string | null>(null);
  const [groupRestList, setGroupRestList] = useState<Array<{ id: string; name: string; area: string }>>([]);
  const [groupTitle, setGroupTitle] = useState("Friday Team Lunch");
  const [groupRestId, setGroupRestId] = useState("");

  const scrollRef = useRef<HTMLDivElement | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recognitionRef = useRef<any>(null);

  const navigate = (next: PageKey) => {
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
    const conv = await api.createConversation();
    setConvId(conv.id);
    setMessages([]);
    setPendingCfm({ id: null, requiresHV: false, total: null });
    if (user) {
      const convs = await api.listConversations();
      setConvList(convs.conversations);
    }
    navigate("chat");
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

  const bootstrapSession = async (u: UserProfile) => {
    setUser(u);
    // Warm Explore catalog immediately so even the very first click opens in 0ms!
    prefetchExploreCatalog(u);
    const [, conv] = await Promise.all([refreshData(u), api.createConversation()]);
    setConvId(conv.id);
    setMessages([]);
    setPendingCfm({ id: null, requiresHV: false, total: null });
  };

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
    autoSpeakRef.current = autoSpeak;
    if (!autoSpeak) stopSpeaking();
  }, [autoSpeak]);

  useEffect(() => {
    return () => stopSpeaking();
  }, []);

  const toggleAutoSpeak = () => {
    // Always cut active audio immediately when clicking while speaking or turning off!
    if (isSpeaking || autoSpeakRef.current) {
      stopSpeaking();
      autoSpeakRef.current = false;
      setAutoSpeak(false);
    } else {
      autoSpeakRef.current = true;
      setAutoSpeak(true);
    }
  };

  const speakText = (text: string) => {
    if (!autoSpeakRef.current || !("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
      const clean = text.replace(/[*_`>#]/g, "").slice(0, 260);
      const utt = new SpeechSynthesisUtterance(clean);
      utt.lang = "en-IN";
      utt.rate = 1.04;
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
    if (!trimmed || !convId || !user || sending) return;
    navigate("chat");
    setSending(true);
    setInput("");

    const botId = `a_${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      { id: `u_${Date.now()}`, role: "user", content: trimmed, toolTraces: [], cards: [] },
      { id: botId, role: "assistant", content: "", toolTraces: [], cards: [], streaming: true },
    ]);

    try {
      await streamGenieMessage(convId, { message: trimmed, uiAction: uiAction ?? null }, (ev, data) => {
        if (ev === "tool_end") {
          const trace = data as ToolTrace;
          setMessages((prev) =>
            prev.map((m) => (m.id === botId ? { ...m, toolTraces: [...m.toolTraces, trace] } : m))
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
                ? { ...m, content: d.reply, toolTraces: d.toolTraces, cards: d.cards, streaming: false }
                : m
            )
          );
          setPendingCfm({
            id: d.pendingConfirmationId,
            requiresHV: d.pendingRequiresHighValue,
            total: d.pendingTotalInr,
          });
          speakText(d.reply);
        } else if (ev === "error") {
          const msg = String((data as { message?: string }).message ?? "Error");
          setMessages((prev) =>
            prev.map((m) => (m.id === botId ? { ...m, content: `Oops: ${msg}`, streaming: false } : m))
          );
        }
      });
      await refreshData(user);
    } catch (err) {
      // If SSE dropped mid-turn (e.g. during a deploy rollover), check if the server already persisted the reply!
      let recovered = false;
      try {
        await new Promise((r) => setTimeout(r, 700));
        const latest = await api.getConversation(convId);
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
      alert("Voice input requires Chrome or Edge browser.");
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
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rec.onresult = (e: any) => {
      let transcript = "";
      for (let i = 0; i < e.results.length; i++) transcript += e.results[i][0].transcript;
      setInput(transcript);
      if (e.results[e.results.length - 1]?.isFinal) {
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
      setCartDrawerOpen(true);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Blocked by safety guardrails";
      if (/different restaurant|replaceCart/i.test(msg)) {
        const ok = window.confirm(
          `Your bag has items from another restaurant. Replace your bag with ${dishName || "this dish"}?`
        );
        if (ok) {
          const next = await api.addToCart(dishId, 1, true);
          setCart(next);
          setCartDrawerOpen(true);
        }
      } else {
        alert(msg);
      }
    } finally {
      setAddingDishId(null);
    }
  };

  const openGroupModal = async () => {
    if (!user) return;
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
    try {
      await api.logout();
    } catch {
      // ignore
    }
    setStoredToken(null);
    setUser(null);
    setMessages([]);
  };

  if (groupRouteCode) {
    return (
      <GroupOrderView
        code={groupRouteCode}
        isAuthed={Boolean(user)}
        onExit={() => {
          window.history.pushState({}, "", "/");
          setGroupRouteCode(null);
          if (user) void refreshData(user);
        }}
        onPreviewReady={() => {
          if (user) void sendMessage("view my cart");
        }}
      />
    );
  }

  if (authLoading) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#F8F5F0] text-sm font-medium text-stone-500">
        Loading Twiggy Genie...
      </div>
    );
  }

  if (!user) {
    return <AuthView onAuthenticated={(u) => void bootstrapSession(u)} />;
  }

  const cartCount = cart?.items.reduce((s, i) => s + i.quantity, 0) ?? 0;
  const activeOrdersCount = orders.filter((o) => o.status !== "DELIVERED" && o.status !== "CANCELLED").length;
  const initials = user.name
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const CartPanelBody = () => (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-stone-100 px-4 py-3">
        <div className="flex items-center gap-2 text-sm font-extrabold text-stone-900">
          <ShoppingBag className="h-4 w-4 text-orange-600" />
          Bag ({cartCount})
        </div>
        <div className="flex items-center gap-1">
          {cart && !cart.isEmpty && (
            <button
              onClick={() => void api.clearCart().then(setCart)}
              className="rounded-lg p-1.5 text-stone-400 hover:bg-red-50 hover:text-red-600"
              title="Clear bag"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            onClick={() => setCartDrawerOpen(false)}
            className="rounded-lg p-1 text-stone-400 hover:bg-stone-100 lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        {!cart || cart.isEmpty ? (
          <div className="py-12 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-stone-100 text-stone-400">
              <ShoppingBag className="h-5 w-5" />
            </div>
            <div className="text-sm font-bold text-stone-700">Your bag is empty</div>
            <p className="mt-1 text-xs text-stone-400">
              Ask Genie or browse Explore to add safe dishes.
            </p>
            <button
              onClick={() => {
                setCartDrawerOpen(false);
                navigate("explore");
              }}
              className="mt-4 rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs font-bold text-stone-700 hover:bg-stone-50"
            >
              Browse Menus →
            </button>
          </div>
        ) : (
          <div className="space-y-4">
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
                      ₹{item.lineTotalInr}
                      {item.spiceLevel >= 2 ? " • Spicy" : ""}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-1 py-0.5">
                    <button
                      onClick={() => void api.updateCartItem(item.dishId, item.quantity - 1).then(setCart)}
                      className="p-0.5 text-stone-600 hover:text-orange-600"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="min-w-[16px] text-center text-xs font-bold">{item.quantity}</span>
                    <button
                      onClick={() => void api.updateCartItem(item.dishId, item.quantity + 1).then(setCart)}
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
                <span>₹{cart.subtotalInr}</span>
              </div>
              <div className="flex justify-between text-stone-600">
                <span>Delivery + Taxes</span>
                <span>₹{Math.round((cart.deliveryFeeInr + cart.platformFeeInr + cart.taxesInr) * 100) / 100}</span>
              </div>
              <div className="flex justify-between border-t border-stone-200/70 pt-2 text-sm font-extrabold text-stone-900">
                <span>Total</span>
                <span>₹{cart.totalInr}</span>
              </div>

              <div className="pt-2">
                <div className="mb-1 flex justify-between text-[10px] font-semibold">
                  <span className="text-stone-500">Budget ₹{cart.budgetInr}</span>
                  <span className={cart.overBudget ? "text-amber-700" : "text-emerald-700"}>
                    {cart.overBudget ? `+₹${cart.overBudgetByInr}` : "Safe"}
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
        <div className="flex items-center gap-2.5 px-4 py-4 border-b border-stone-100">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-red-500 text-white shadow-sm">
            <UtensilsCrossed className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="text-[15px] font-extrabold tracking-tight leading-none">
              Twiggy Genie
            </div>
            <div className="mt-1 flex items-center gap-1 text-[10px] font-semibold text-stone-400">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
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
                onClick={() => navigate(item.key)}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-xs font-bold transition ${
                  active
                    ? "bg-stone-900 text-white shadow-sm"
                    : "text-stone-600 hover:bg-stone-100 hover:text-stone-900"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className={`h-4 w-4 ${active ? "text-orange-400" : "text-stone-400"}`} />
                  {item.label}
                </span>
                {item.key === "orders" && activeOrdersCount > 0 && (
                  <span className="rounded-full bg-orange-500 px-1.5 py-0.5 text-[9.5px] font-bold text-white">
                    {activeOrdersCount}
                  </span>
                )}
              </button>
            );
          })}

          <div className="pt-3 mt-3 border-t border-stone-100">
            <button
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
                <button
                  onClick={() => void startNewChat()}
                  title="New chat"
                  className="text-stone-400 hover:text-orange-600"
                >
                  <MessageSquarePlus className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="max-h-40 space-y-0.5 overflow-y-auto">
                {convList.slice(0, 6).map((c) => (
                  <button
                    key={c.id}
                    onClick={() => void loadConversation(c.id)}
                    className={`block w-full truncate rounded-lg px-2 py-1.5 text-left text-[11px] transition ${
                      c.id === convId
                        ? "bg-stone-100 font-bold text-stone-900"
                        : "text-stone-500 hover:bg-stone-50"
                    }`}
                  >
                    {c.title}
                  </button>
                ))}
              </div>
            </div>
          )}
        </nav>

        {/* User Footer -> click goes straight to Profile page */}
        <div className="border-t border-stone-100 p-3">
          <div className="flex items-center justify-between gap-2 rounded-xl bg-stone-50 p-2">
            <button
              onClick={() => navigate("profile")}
              className="flex min-w-0 flex-1 items-center gap-2 text-left"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-stone-900 text-[11px] font-bold text-white">
                {initials}
              </div>
              <div className="min-w-0">
                <div className="truncate text-xs font-bold text-stone-900">{user.name}</div>
                <div className="truncate text-[10px] text-stone-500">
                  {user.city} • {user.diet}
                </div>
              </div>
            </button>
            <button
              onClick={() => void handleLogout()}
              title="Sign out"
              className="rounded-lg p-1.5 text-stone-400 hover:bg-white hover:text-red-600"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </aside>

      {/* ── Center Content Area ──────────────────────────────────────────── */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden pb-14 md:pb-0">
        {/* Compact Top Bar */}
        <header className="flex shrink-0 items-center justify-between border-b border-stone-200/70 bg-white/85 px-4 py-2.5 backdrop-blur">
          <div className="flex min-w-0 items-center gap-2">
            <button
              onClick={() => navigate("profile")}
              className="inline-flex min-w-0 items-center gap-1.5 rounded-full border border-stone-200 bg-stone-50 px-3 py-1 text-xs font-semibold text-stone-700 hover:bg-stone-100"
            >
              <MapPin className="h-3.5 w-3.5 shrink-0 text-orange-500" />
              <span className="truncate max-w-[180px] sm:max-w-xs">{user.addressText}</span>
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
              onClick={toggleAutoSpeak}
              title={isSpeaking ? "Stop speaking now" : autoSpeak ? "Voice replies ON (click to mute & stop)" : "Voice replies OFF"}
              className={`inline-flex items-center gap-1 rounded-xl border px-2 py-1.5 text-xs font-bold transition ${
                isSpeaking
                  ? "border-red-300 bg-red-50 text-red-700 animate-pulse"
                  : autoSpeak
                    ? "border-orange-200 bg-orange-50 text-orange-700"
                    : "border-stone-200 bg-white text-stone-500 hover:bg-stone-50"
              }`}
            >
              {isSpeaking ? (
                <>
                  <VolumeX className="h-4 w-4" />
                  <span className="hidden sm:inline">Stop</span>
                </>
              ) : autoSpeak ? (
                <Volume2 className="h-4 w-4" />
              ) : (
                <VolumeX className="h-4 w-4" />
              )}
            </button>
            <button
              onClick={() => setCartDrawerOpen(true)}
              className="relative inline-flex items-center gap-1.5 rounded-xl bg-stone-900 px-3 py-1.5 text-xs font-bold text-white lg:hidden"
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              {cartCount}
            </button>
          </div>
        </header>

        {/* Active Page */}
        {page === "profile" && (
          <ProfilePage
            user={user}
            onSaved={async (updated) => {
              setUser(updated);
              await refreshData(updated);
            }}
          />
        )}

        {page === "explore" && (
          <ExplorePage
            user={user}
            initialRestaurantId={exploreTargetRestId}
            onInitialRestaurantHandled={() => setExploreTargetRestId(null)}
            onCartChanged={(next) => {
              setCart(next);
              setCartDrawerOpen(true);
            }}
          />
        )}

        {page === "orders" && (
          <OrdersPage
            orders={orders}
            onRefresh={() => void api.getOrders().then((o) => setOrders(o.orders))}
            onReordered={(next) => {
              setCart(next);
              setCartDrawerOpen(true);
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
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-orange-500 shadow-sm">
                            {contextSug.isRainy ? <CloudRain className="h-5 w-5" /> : <Sun className="h-5 w-5" />}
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

                    <div className="text-center pt-4">
                      <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-500 to-red-500 text-white shadow-lg shadow-orange-500/20">
                        <Sparkles className="h-6 w-6" />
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

                      <div className="mt-6 flex flex-wrap justify-center gap-2">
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
                        <>
                          <ToolTraceBox traces={msg.toolTraces} />
                          <div className="rounded-2xl rounded-tl-sm border border-stone-200/80 bg-white px-4 py-3 shadow-sm">
                            {msg.content ? (
                              <RichText content={msg.content} />
                            ) : msg.streaming ? (
                              <div className="flex items-center gap-2 text-xs text-stone-500">
                                <span className="h-2 w-2 rounded-full bg-orange-500 animate-pulse-soft" />
                                Thinking & calling Twiggy MCP tools...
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
                                          className="flex flex-col justify-between rounded-xl border border-stone-200/80 bg-stone-50/70 p-2.5 text-xs transition hover:border-orange-300"
                                        >
                                          <button
                                            type="button"
                                            onClick={() => handleOpenRestaurantFromChat(restId)}
                                            className="w-full text-left"
                                          >
                                            <div className="flex items-start justify-between gap-1">
                                              <span className="font-bold text-stone-900 line-clamp-1 hover:text-orange-700">
                                                {String(r.name)}
                                              </span>
                                              <span className="shrink-0 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                                                ★ {String(r.rating)}
                                              </span>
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
                                          </button>

                                          <div className="mt-2 space-y-1.5 border-t border-stone-200/60 pt-2">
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
                                                className="flex w-full items-center justify-between gap-1 rounded-lg bg-orange-50 border border-orange-200 px-2 py-1 text-[10px] font-bold text-orange-800 hover:bg-orange-100 transition disabled:opacity-50"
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
                                            <span className="font-semibold">₹{String(it.lineTotalInr)}</span>
                                          </div>
                                        ))}
                                      </div>
                                      <div className="flex justify-between text-sm font-extrabold text-stone-900">
                                        <span>Total</span>
                                        <span>₹{String(card.totalInr)}</span>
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
                                              ? `Confirm High-Value ₹${card.totalInr}`
                                              : `Confirm & Order (₹${card.totalInr})`}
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
                                return (
                                  <OrderTrackerCard
                                    key={ci}
                                    initialOrder={card as unknown as OrderSummary}
                                    onUpdated={() => void api.getOrders().then((o) => setOrders(o.orders))}
                                  />
                                );
                              }

                              return null;
                            });
                            })()}
                          </div>
                        </>
                      ) : (
                        msg.content
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Sleek Composer */}
            <div className="shrink-0 border-t border-stone-200/70 bg-white px-4 py-3 md:px-8">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void sendMessage(input);
                }}
                className="mx-auto flex max-w-3xl items-center gap-2"
              >
                <button
                  type="button"
                  onClick={toggleVoice}
                  title="Voice ordering"
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border transition ${
                    voiceActive
                      ? "border-red-500 bg-red-500 text-white animate-pulse"
                      : "border-stone-200 bg-stone-50 text-stone-600 hover:bg-stone-100"
                  }`}
                >
                  {voiceActive ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                </button>
                <input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  disabled={sending}
                  placeholder={
                    voiceActive
                      ? "Listening in English or Hinglish..."
                      : "Ask Genie... e.g. 'spicy veg under ₹300, no peanuts' or 'make it two'"
                  }
                  className="h-11 flex-1 rounded-2xl border border-stone-200 bg-stone-50/70 px-4 text-sm outline-none transition focus:border-orange-500 focus:bg-white"
                />
                <button
                  type="submit"
                  disabled={sending || !input.trim()}
                  className="flex h-11 shrink-0 items-center gap-1.5 rounded-2xl bg-orange-600 px-5 text-sm font-bold text-white shadow-sm transition hover:bg-orange-700 disabled:opacity-45"
                >
                  <Send className="h-4 w-4" />
                  <span className="hidden sm:inline">Send</span>
                </button>
              </form>
            </div>
          </>
        )}
      </div>

      {/* ── Desktop Docked Right Cart ────────────────────────────────────── */}
      <aside className="hidden w-[300px] shrink-0 border-l border-stone-200/80 bg-white lg:flex lg:flex-col">
        <CartPanelBody />
      </aside>

      {/* ── Mobile / Tablet Slide-Over Cart Drawer ───────────────────────── */}
      {cartDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/35 backdrop-blur-xs lg:hidden">
          <div className="h-full w-full max-w-[320px] bg-white shadow-2xl">
            <CartPanelBody />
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
              onClick={() => navigate(item.key)}
              className={`flex flex-col items-center gap-0.5 px-2 py-1 text-[10px] font-bold ${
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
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
                placeholder="Room title"
                className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm outline-none focus:border-orange-500"
              />
              <select
                value={groupRestId}
                onChange={(e) => setGroupRestId(e.target.value)}
                className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm outline-none focus:border-orange-500"
              >
                {groupRestList.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} — {r.area}
                  </option>
                ))}
              </select>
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
    </div>
  );
}
