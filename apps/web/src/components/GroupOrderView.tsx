import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, CalendarClock, Check, Copy, Eye, EyeOff, MessageSquare, Minus, Plus, Send, ShieldCheck, ShoppingBag, Sparkles, Trash2, Users, X } from "lucide-react";
import { api } from "../api";
import { FoodImage, getDishImageUrl, getDishVariantInfo, getRestaurantImageUrl } from "../lib/foodImages";
import { CharacterAvatar, GROUP_AVATARS, resolveAvatar, type GroupAvatarOption } from "../lib/avatars";
import { GenieMascot, triggerGenieReaction, type GenieMood } from "./GenieMascot";
import { playAvatarSound, playDietSound, playSound } from "../lib/sounds";
import { RichText } from "./RichText";

const DIET_THEME_META: Record<string, { label: string; badgeClass: string; activePill: string; dot: string; mood: GenieMood }> = {
  veg: {
    label: "🌿 Banana-Leaf Theme",
    badgeClass: "bg-emerald-600/90 text-white border-emerald-400/50",
    activePill: "border-emerald-500 bg-gradient-to-r from-emerald-500 to-green-600 text-white shadow-md shadow-emerald-500/30",
    dot: "bg-emerald-500",
    mood: "delicious",
  },
  jain: {
    label: "🪷 Pure Sattvik Theme",
    badgeClass: "bg-teal-600/90 text-white border-teal-400/50",
    activePill: "border-teal-500 bg-gradient-to-r from-teal-500 to-emerald-500 text-white shadow-md shadow-teal-500/30",
    dot: "bg-teal-500",
    mood: "shield",
  },
  eggetarian: {
    label: "🍳 Golden Sunrise Theme",
    badgeClass: "bg-amber-600/90 text-white border-amber-400/50",
    activePill: "border-amber-500 bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-md shadow-amber-500/30",
    dot: "bg-amber-500",
    mood: "greeting",
  },
  nonveg: {
    label: "🔥 Royal Tandoor Theme",
    badgeClass: "bg-red-600/90 text-white border-red-400/50",
    activePill: "border-red-500 bg-gradient-to-r from-red-600 to-orange-600 text-white shadow-md shadow-red-500/30",
    dot: "bg-red-500",
    mood: "spicy",
  },
};

function buildDishDescription(d: { name: string; diet: string; jainFriendly?: boolean }): string {
  const n = d.name.toLowerCase();
  if (n.includes("dosa")) return "Crisp golden roast, served hot with fresh chutneys.";
  if (n.includes("idli")) return "Steamed pillowy-soft & paired with warm sambar.";
  if (n.includes("biryani")) return "Slow-dum fragrant rice layered with bold house masala.";
  if (n.includes("crab") || n.includes("prawn") || n.includes("fish")) return "Coastal-spiced catch cooked fresh to order.";
  if (n.includes("thali")) return "Balanced platter of house curries, bread & sides.";
  if (n.includes("paneer")) return "Soft seared paneer simmered in rich aromatic masala.";
  if (n.includes("noodle") || n.includes("fried rice") || n.includes("manchurian") || n.includes("chilli")) return "Wok-tossed smoky crunch with zesty glaze.";
  if (n.includes("paratha") || n.includes("chole") || n.includes("naan")) return "Warm, flaky comfort paired with slow-cooked masala.";
  if (n.includes("puri") || n.includes("bhaji") || n.includes("chaat") || n.includes("samosa")) return "Tangy, crunchy street-style favorite packed fresh.";
  if (n.includes("salad") || n.includes("bowl")) return "Fresh crisp greens tossed in zingy house dressing.";
  if (/\b(dessert|rasmalai|custard|gulab|jamun|halwa|kheer|ice\s*cream|brownie|cake|pastry|sweet|mithai|ladoo|laddu|jalebi|barfi|payasam|pudding|mousse)\b/i.test(n)) {
    return "Freshly finished sweet indulgence, packed with care.";
  }
  if (d.jainFriendly) return "Clean sattvik prep with zero onion or garlic.";
  if (d.diet === "eggetarian") return "Protein-rich egg classic seasoned fresh to order.";
  if (d.diet === "nonveg") return "Tender slow-spiced non-veg favorite cooked fresh.";
  return "Wholesome freshly prepared kitchen classic.";
}

const inrFmt = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const formatInr = (n: number | string | null | undefined) => {
  const num = Number(n ?? 0);
  return Number.isFinite(num) ? inrFmt.format(num) : "0.00";
};

interface GroupChatMsg {
  id: string;
  senderRole: "USER" | "GENIE" | "GENIE_AVATAR";
  senderName: string;
  avatarId?: string | null;
  mood?: string | null;
  body: string;
  createdAt: string;
}

function parseAvatarEventBody(body: string): {
  actorName: string;
  avatarId: string;
  avatarLabel: string;
  selfLine: string;
  othersLine: string;
} | null {
  try {
    const parsed = JSON.parse(body);
    if (parsed && typeof parsed.actorName === "string" && typeof parsed.selfLine === "string" && typeof parsed.othersLine === "string") {
      return parsed;
    }
  } catch {
    // not JSON
  }
  return null;
}

interface GroupItem {
  id: string;
  participantName: string;
  participantDiet: string;
  participantAllergens?: string[];
  avatarId?: string | null;
  dishName: string;
  unitPriceInr: number;
  quantity: number;
  lineTotalInr: number;
  conflictReason?: string | null;
}

interface GroupRoom {
  code: string;
  title: string;
  status: string;
  restaurant: {
    id: string;
    name: string;
    city: string;
    area: string;
    rating: number;
    cuisineTags?: string[];
  };
  items: GroupItem[];
  subtotal: number;
  deliveryFee: number;
  taxes: number;
  total: number;
}

export const GroupOrderView: React.FC<{
  code: string;
  isAuthed: boolean;
  defaultUserName?: string;
  onExit: () => void;
  onPreviewReady?: (conversationId?: string) => void;
}> = ({ code, isAuthed, defaultUserName, onExit, onPreviewReady }) => {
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
  const [name, setName] = useState(() => {
    try {
      const saved = localStorage.getItem("twiggy_group_name")?.trim();
      if (saved && saved.toLowerCase() !== "guest") return saved;
    } catch {
      // ignore
    }
    return defaultUserName?.trim() || "";
  });

  useEffect(() => {
    if (!name.trim() && defaultUserName?.trim()) {
      setName(defaultUserName.trim());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultUserName]);
  const [diet, setDiet] = useState("veg");
  const [allergens, setAllergens] = useState("");
  const [selectedAvatarId, setSelectedAvatarId] = useState<string>(() => {
    try {
      const saved = localStorage.getItem("twiggy_group_avatar_v1");
      if (saved && GROUP_AVATARS.some((a) => a.id === saved)) return saved;
    } catch {
      // ignore
    }
    return GROUP_AVATARS[0].id;
  });
  const [error, setError] = useState<string | null>(null);
  const [liveConnected, setLiveConnected] = useState(false);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [addedBurstMap, setAddedBurstMap] = useState<Record<string, number>>({});
  const [bagDrawerOpen, setBagDrawerOpen] = useState(false);
  const [hideBlockedDishes, setHideBlockedDishes] = useState(false);
  const [importConflict, setImportConflict] = useState<{
    existingRestaurantName: string;
    existingTotalInr: number;
    existingItemCount: number;
    newRestaurantName: string;
  } | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const [showSchedulePicker, setShowSchedulePicker] = useState(false);
  const [scheduleAt, setScheduleAt] = useState(() => {
    const dt = new Date(Date.now() + 60 * 60 * 1000);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
  });
  useEffect(() => {
    if (!importConflict) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setImportConflict(null);
        setShowSchedulePicker(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [importConflict]);
  useEffect(() => {
    if (!bagDrawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setBagDrawerOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [bagDrawerOpen]);

  const [copied, setCopied] = useState(false);
  const [chatMsgs, setChatMsgs] = useState<GroupChatMsg[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [chatSending, setChatSending] = useState(false);
  const [askGenieMode, setAskGenieMode] = useState(true);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const pendingAvatarRef = useRef<string | null>(null);
  const lastAnnouncedKeyRef = useRef<string>("");
  const announceDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const allergenSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingAddsRef = useRef<Map<string, number>>(new Map());
  const addSummaryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nameRef = useRef(name);
  const avatarIdRef = useRef(selectedAvatarId);
  const dietRef = useRef(diet);
  const allergensRef = useRef(allergens);
  useEffect(() => {
    nameRef.current = name;
  }, [name]);
  useEffect(() => {
    avatarIdRef.current = selectedAvatarId;
  }, [selectedAvatarId]);
  useEffect(() => {
    dietRef.current = diet;
  }, [diet]);
  useEffect(() => {
    allergensRef.current = allergens;
  }, [allergens]);

  const syncParticipantProfile = (patch: {
    avatarId?: string;
    participantDiet?: string;
    participantAllergens?: string[];
  }) => {
    const cleanName = nameRef.current.trim();
    if (!cleanName) return;
    const targetKey = cleanName.toLowerCase();
    // Instant optimistic update in UI so pills, bag items & chat avatars reflect changes in 0ms!
    setRoom((prev) => {
      if (!prev) return prev;
      let changed = false;
      const nextItems = prev.items.map((it) => {
        if (it.participantName.trim().toLowerCase() !== targetKey) return it;
        changed = true;
        return {
          ...it,
          ...(patch.avatarId ? { avatarId: patch.avatarId } : {}),
          ...(patch.participantDiet ? { participantDiet: patch.participantDiet } : {}),
          ...(patch.participantAllergens ? { participantAllergens: patch.participantAllergens } : {}),
        };
      });
      return changed ? { ...prev, items: nextItems } : prev;
    });
    void api
      .updateGroupParticipant(code, {
        participantName: cleanName,
        ...patch,
      })
      .then((updated) => {
        setRoom(updated as unknown as GroupRoom);
      })
      .catch(() => {
        // ignore transient sync errors — next item add or poll re-syncs cleanly
      });
  };

  const flushPendingAdds = async () => {
    if (addSummaryTimerRef.current) {
      clearTimeout(addSummaryTimerRef.current);
      addSummaryTimerRef.current = null;
    }
    const entries = Array.from(pendingAddsRef.current.entries());
    if (entries.length === 0) return;
    pendingAddsRef.current.clear();
    const actor = nameRef.current.trim();
    if (!actor) return;
    try {
      const res = await api.postGroupItemSummary(code, {
        participantName: actor,
        avatarId: avatarIdRef.current,
        items: entries.map(([dishName, quantity]) => ({ dishName, quantity })),
      });
      const msg = res.message as GroupChatMsg;
      setChatMsgs((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
    } catch {
      // ignore non-critical summary error
    }
  };

  useEffect(() => {
    return () => {
      if (addSummaryTimerRef.current) {
        clearTimeout(addSummaryTimerRef.current);
      }
      if (pendingAddsRef.current.size > 0) {
        void flushPendingAdds();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  const fireAvatarAnnouncement = async (participantName: string, avatarId: string) => {
    const cleanName = participantName.trim();
    if (!cleanName || cleanName.toLowerCase() === "guest") {
      pendingAvatarRef.current = avatarId;
      return;
    }
    const dedupeKey = `${cleanName.toLowerCase()}|${avatarId}`;
    if (lastAnnouncedKeyRef.current === dedupeKey) return;
    lastAnnouncedKeyRef.current = dedupeKey;
    pendingAvatarRef.current = null;
    const av = GROUP_AVATARS.find((a) => a.id === avatarId);
    try {
      const res = await api.announceGroupAvatar(code, {
        participantName: cleanName,
        avatarId,
        avatarLabel: av?.label ?? avatarId,
      });
      // Show as sleek floating Genie notification instead of flooding Group Chat bubbles!
      const ev = res.event as GroupChatMsg;
      const parsed = parseAvatarEventBody(ev.body);
      if (parsed) {
        triggerGenieReaction(parsed.selfLine.replace(/\*\*/g, ""), (ev.mood as GenieMood) || "celebrate", undefined, true);
      }
    } catch {
      // ignore non-critical announcement errors
    }
  };

  // If user chose a Bitmoji FIRST and typed their name AFTER, announce automatically once they stop typing!
  useEffect(() => {
    if (!pendingAvatarRef.current) return;
    const cleanName = name.trim();
    if (cleanName.length < 2 || cleanName.toLowerCase() === "guest") return;
    if (announceDebounceRef.current) clearTimeout(announceDebounceRef.current);
    announceDebounceRef.current = setTimeout(() => {
      if (pendingAvatarRef.current) {
        void fireAvatarAnnouncement(cleanName, pendingAvatarRef.current);
      }
    }, 650);
    return () => {
      if (announceDebounceRef.current) clearTimeout(announceDebounceRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name]);

  const showLiveToast = (msg: string, mood: GenieMood = "greeting") => {
    // Route live events to Genie floating notification toast (silent so rapid adds stay peaceful!)
    triggerGenieReaction(msg, mood, undefined, true);
  };

  useEffect(() => {
    try {
      if (name.trim()) localStorage.setItem("twiggy_group_name", name.trim());
    } catch {
      // ignore
    }
  }, [name]);

  useEffect(() => {
    try {
      localStorage.setItem("twiggy_group_avatar_v1", selectedAvatarId);
    } catch {
      // ignore
    }
  }, [selectedAvatarId]);

  // Real-time SSE sync + automatic 3s polling fallback if SSE drops (e.g. serverless hosts!)
  useEffect(() => {
    let cancelled = false;
    let pollTimer: ReturnType<typeof setInterval> | null = null;

    const loadRoomOnce = async () => {
      try {
        const [data, chatData] = await Promise.all([
          api.getGroupOrder(code) as Promise<unknown>,
          api.getGroupChat(code).catch(() => ({ messages: [] })),
        ]);
        if (!cancelled) {
          setRoom(data as GroupRoom);
          if (chatData.messages.length > 0 || chatMsgs.length === 0) {
            setChatMsgs(chatData.messages);
          }
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Failed to load group order");
      }
    };

    const startPolling = () => {
      if (pollTimer || cancelled) return;
      pollTimer = setInterval(() => {
        void loadRoomOnce();
      }, 3000);
    };

    const stopPolling = () => {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    };

    void loadRoomOnce();

    const es = new EventSource(`/api/group-orders/${encodeURIComponent(code)}/stream`);

    es.onopen = () => {
      if (cancelled) return;
      setLiveConnected(true);
      stopPolling();
    };

    es.addEventListener("snapshot", (e) => {
      try {
        const snap = JSON.parse((e as MessageEvent).data) as GroupRoom;
        if (cancelled) return;
        setLiveConnected(true);
        stopPolling();
        setRoom(snap);
      } catch {
        // ignore
      }
    });

    es.addEventListener("update", (e) => {
      try {
        const ev = JSON.parse((e as MessageEvent).data) as {
          action: "item_added" | "item_updated" | "item_removed" | "participant_updated";
          actor: string;
          dishName: string;
          room: GroupRoom;
        };
        if (cancelled) return;
        setLiveConnected(true);
        stopPolling();
        setRoom(ev.room);
        if (ev.action === "participant_updated") {
          return;
        }
        const verb =
          ev.action === "item_added"
            ? "added"
            : ev.action === "item_removed"
              ? "removed"
              : "updated";
        showLiveToast(`${ev.actor} ${verb} ${ev.dishName}`);
      } catch {
        // ignore
      }
    });

    es.addEventListener("chat", (e) => {
      try {
        const msg = JSON.parse((e as MessageEvent).data) as GroupChatMsg;
        if (cancelled) return;
        if (msg.senderRole === "GENIE_AVATAR") {
          const parsed = parseAvatarEventBody(msg.body);
          if (parsed) {
            const viewer = (nameRef.current.trim() || defaultUserName?.trim() || "").toLowerCase();
            const isMe = Boolean(viewer) && parsed.actorName.trim().toLowerCase() === viewer;
            const line = (isMe ? parsed.selfLine : parsed.othersLine).replace(/\*\*/g, "");
            triggerGenieReaction(line, (msg.mood as GenieMood) || "celebrate", undefined, true);
          }
          return;
        }
        setChatMsgs((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      } catch {
        // ignore
      }
    });

    es.onerror = () => {
      if (cancelled) return;
      setLiveConnected(false);
      startPolling();
    };

    return () => {
      cancelled = true;
      stopPolling();
      es.close();
    };
  }, [code]);

  useEffect(() => {
    let cancelled = false;
    api
      .getGroupOrderMenu(code, diet, allergens)
      .then((menu) => {
        if (!cancelled) setDishes(menu.dishes);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [code, diet, allergens]);

  const { participants, avatarByPerson } = useMemo(() => {
    const map = new Map<string, { name: string; diet: string; qty: number; avatar: GroupAvatarOption }>();
    const usedIds = new Set<string>();
    const pickUnique = (explicit?: string | null, personName = "") => {
      if (explicit) {
        const found = GROUP_AVATARS.find((a) => a.id === explicit);
        if (found) {
          usedIds.add(found.id);
          return found;
        }
      }
      // Pick first unused avatar deterministically so two people in the room never collide!
      const candidate = resolveAvatar(personName);
      if (!usedIds.has(candidate.id)) {
        usedIds.add(candidate.id);
        return candidate;
      }
      const free = GROUP_AVATARS.find((a) => !usedIds.has(a.id)) ?? candidate;
      usedIds.add(free.id);
      return free;
    };
    for (const it of room?.items ?? []) {
      const key = it.participantName.trim().toLowerCase();
      const existing = map.get(key);
      if (existing) {
        existing.qty += it.quantity;
        if (it.avatarId) {
          const found = GROUP_AVATARS.find((a) => a.id === it.avatarId);
          if (found) existing.avatar = found;
        }
      } else {
        map.set(key, {
          name: it.participantName.trim(),
          diet: it.participantDiet,
          qty: it.quantity,
          avatar: pickUnique(it.avatarId, it.participantName),
        });
      }
    }
    const lookup = new Map<string, GroupAvatarOption>();
    for (const [k, v] of map.entries()) lookup.set(k, v.avatar);
    return { participants: [...map.values()], avatarByPerson: lookup };
  }, [room?.items]);

  const totalQty = (room?.items ?? []).reduce((s, it) => s + it.quantity, 0);

  useEffect(() => {
    requestAnimationFrame(() => {
      chatScrollRef.current?.scrollTo({ top: chatScrollRef.current.scrollHeight, behavior: "smooth" });
    });
  }, [chatMsgs]);

  const latestGenieMood: GenieMood = (() => {
    if (chatSending) return "thinking";
    const lastG = [...chatMsgs].reverse().find((m) => m.senderRole === "GENIE" && m.mood);
    return (lastG?.mood as GenieMood) || "greeting";
  })();

  const handleSendChat = async (overrideText?: string, forceGenie?: boolean) => {
    const text = (overrideText ?? chatInput).trim();
    if (!text || chatSending) return;
    setError(null);
    const sender = name.trim() || defaultUserName?.trim() || "";
    if (!sender) {
      setError("Please enter your name above first so Genie knows who you are!");
      return;
    }
    try {
      localStorage.setItem("twiggy_group_name", sender);
    } catch {
      // ignore
    }
    setChatSending(true);
    setChatInput("");
    playSound("chat_send");
    try {
      const res = await api.sendGroupChat(code, {
        senderName: sender,
        avatarId: selectedAvatarId,
        message: text,
        askGenie: forceGenie ?? askGenieMode,
      });
      setChatMsgs((prev) => {
        const next = prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message];
        if (res.genieReply && !next.some((m) => m.id === res.genieReply!.id)) {
          return [...next, res.genieReply];
        }
        return next;
      });
      if (res.genieReply) {
        playSound(res.genieReply.mood === "question" ? "genie_question" : "genie_reply");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not send message");
      setChatInput(text);
    } finally {
      setChatSending(false);
    }
  };

  const handleAdd = async (dishId: string) => {
    setError(null);
    const cleanName = name.trim();
    if (!cleanName) {
      setError("Enter your name before adding a dish.");
      return;
    }
    const addedDish = dishes.find((x) => x.id === dishId);
    const dName = addedDish?.name ?? "dish";
    const prevRoom = room;

    // Show +1 burst and update Shared Bag OPTIMISTICALLY in 0ms for zero lag on Vercel!
    if (addedDish && addedDish.safeForParticipant && prevRoom) {
      const burstKey = Date.now();
      setAddedBurstMap((prev) => ({ ...prev, [dishId]: burstKey }));
      window.setTimeout(() => {
        setAddedBurstMap((prev) => {
          if (prev[dishId] !== burstKey) return prev;
          const next = { ...prev };
          delete next[dishId];
          return next;
        });
      }, 750);

      const targetKey = cleanName.toLowerCase();
      const existingIdx = prevRoom.items.findIndex(
        (i) => i.participantName.trim().toLowerCase() === targetKey && i.dishName === addedDish.name
      );
      const nextItems =
        existingIdx >= 0
          ? prevRoom.items.map((i, idx) =>
              idx === existingIdx
                ? {
                    ...i,
                    quantity: Math.min(10, i.quantity + 1),
                    avatarId: selectedAvatarId,
                    participantDiet: diet,
                    lineTotalInr: Math.round(i.unitPriceInr * Math.min(10, i.quantity + 1) * 100) / 100,
                  }
                : i
            )
          : [
              ...prevRoom.items,
              {
                id: `opt_${Date.now()}_${dishId}`,
                participantName: cleanName,
                participantDiet: diet,
                participantAllergens: allergens.split(",").map((s) => s.trim()).filter(Boolean),
                avatarId: selectedAvatarId,
                dishName: addedDish.name,
                unitPriceInr: addedDish.priceInr,
                quantity: 1,
                lineTotalInr: addedDish.priceInr,
              },
            ];
      const sub = Math.round(nextItems.reduce((s, i) => s + i.lineTotalInr, 0) * 100) / 100;
      const taxes = Math.round(sub * 0.05 * 100) / 100;
      const del = prevRoom.deliveryFee || 29;
      setRoom({
        ...prevRoom,
        items: nextItems,
        subtotal: sub,
        deliveryFee: del,
        taxes,
        total: Math.round((sub + del + 5 + taxes) * 100) / 100,
      });
    }

    setBusyItemId(dishId);
    try {
      const updated = (await api.addGroupItem(code, {
        participantName: cleanName,
        participantDiet: diet,
        participantAllergens: allergens
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        avatarId: selectedAvatarId,
        dishId,
        quantity: 1,
      })) as unknown as GroupRoom;
      setRoom(updated);
      // Queue batched Genie summary message posted once user finishes adding (2.5s idle)
      pendingAddsRef.current.set(dName, (pendingAddsRef.current.get(dName) ?? 0) + 1);
      if (addSummaryTimerRef.current) clearTimeout(addSummaryTimerRef.current);
      addSummaryTimerRef.current = setTimeout(() => {
        void flushPendingAdds();
      }, 2500);
      triggerGenieReaction(`+1 ${dName} added to shared bag!`, "delicious", undefined, true);
    } catch (e) {
      // Roll back optimistic insert immediately if safety guardrail rejected!
      if (prevRoom) setRoom(prevRoom);
      setAddedBurstMap((prev) => {
        const next = { ...prev };
        delete next[dishId];
        return next;
      });
      setError(e instanceof Error ? e.message : "Dish blocked by safety rules");
    } finally {
      setBusyItemId(null);
    }
  };

  const handleUpdateQty = async (itemId: string, nextQty: number) => {
    setError(null);
    const prevRoom = room;
    // Instant 0ms optimistic update for snappy buttons on Vercel/Neon!
    if (prevRoom) {
      const nextItems =
        nextQty <= 0
          ? prevRoom.items.filter((i) => i.id !== itemId)
          : prevRoom.items.map((i) =>
              i.id === itemId
                ? { ...i, quantity: nextQty, lineTotalInr: Math.round(i.unitPriceInr * nextQty * 100) / 100 }
                : i
            );
      const sub = Math.round(nextItems.reduce((s, i) => s + i.lineTotalInr, 0) * 100) / 100;
      const del = nextItems.length === 0 ? 0 : prevRoom.deliveryFee;
      const taxes = nextItems.length === 0 ? 0 : Math.round(sub * 0.05 * 100) / 100;
      const plat = nextItems.length === 0 ? 0 : 5;
      setRoom({
        ...prevRoom,
        items: nextItems,
        subtotal: sub,
        deliveryFee: del,
        taxes,
        total: Math.round((sub + del + plat + taxes) * 100) / 100,
      });
    }
    setBusyItemId(itemId);
    try {
      const updated = (await api.updateGroupItem(code, itemId, nextQty)) as unknown as GroupRoom;
      setRoom(updated);
    } catch (e) {
      if (prevRoom) setRoom(prevRoom);
      setError(e instanceof Error ? e.message : "Could not update item");
    } finally {
      setBusyItemId(null);
    }
  };

  const handleRemove = async (itemId: string, dishName: string) => {
    setError(null);
    const prevRoom = room;
    const removedItem = room?.items.find((i) => i.id === itemId);
    // Instant 0ms optimistic removal from Shared Bag!
    if (prevRoom) {
      const nextItems = prevRoom.items.filter((i) => i.id !== itemId);
      const sub = Math.round(nextItems.reduce((s, i) => s + i.lineTotalInr, 0) * 100) / 100;
      const del = nextItems.length === 0 ? 0 : prevRoom.deliveryFee;
      const taxes = nextItems.length === 0 ? 0 : Math.round(sub * 0.05 * 100) / 100;
      const plat = nextItems.length === 0 ? 0 : 5;
      setRoom({
        ...prevRoom,
        items: nextItems,
        subtotal: sub,
        deliveryFee: del,
        taxes,
        total: Math.round((sub + del + plat + taxes) * 100) / 100,
      });
    }
    setBusyItemId(itemId);
    try {
      const updated = (await api.removeGroupItem(code, itemId)) as unknown as GroupRoom;
      setRoom(updated);
      showLiveToast(`Removed ${dishName}`);
      if (removedItem) {
        triggerGenieReaction(
          `Removed ${dishName} from group bag.`,
          "sad",
          "remove",
          false,
          {
            undoLabel: "Undo",
            durationMs: 5000,
            onUndo: () => {
              const dish = dishes.find((d) => d.name.toLowerCase() === removedItem.dishName.toLowerCase());
              if (!dish) return;
              void api
                .addGroupItem(code, {
                  participantName: removedItem.participantName,
                  participantDiet: removedItem.participantDiet,
                  participantAllergens: [],
                  avatarId: removedItem.avatarId ?? undefined,
                  dishId: dish.id,
                  quantity: removedItem.quantity,
                })
                .then((r) => {
                  setRoom(r as unknown as GroupRoom);
                  showLiveToast(`Restored ${dishName}!`);
                })
                .catch(() => {});
            },
          }
        );
      }
    } catch (e) {
      if (prevRoom) setRoom(prevRoom);
      setError(e instanceof Error ? e.message : "Could not remove item");
    } finally {
      setBusyItemId(null);
    }
  };

  const handleCopy = () => {
    const url = `${window.location.origin}/group/${code}`;
    void navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleHostPreview = async (clearExisting = false) => {
    setError(null);
    setImportBusy(true);
    try {
      const res = await api.previewGroupOrder(code, { clearExisting });
      const warnings = res?.hostSafetyWarnings ?? [];
      setImportConflict(null);
      setShowSchedulePicker(false);
      if (warnings.length > 0) {
        triggerGenieReaction(
          `Imported group chat & safe items! Skipped ${warnings.length} item(s) (${warnings.map((w) => w.dishName).join(", ")}) for your safety.`,
          "shield"
        );
      } else {
        triggerGenieReaction("Group chat & shared bag imported! Ready to review & confirm.", "celebrate");
      }
      onPreviewReady?.(res.conversationId);
      onExit();
    } catch (e) {
      const err = e as Error & { code?: string; details?: Record<string, unknown> | null };
      if (err.code === "CART_RESTAURANT_CONFLICT" && err.details) {
        setImportConflict({
          existingRestaurantName: String(err.details.existingRestaurantName ?? "another restaurant"),
          existingTotalInr: Number(err.details.existingTotalInr ?? 0),
          existingItemCount: Number(err.details.existingItemCount ?? 1),
          newRestaurantName: String(err.details.newRestaurantName ?? room?.restaurant.name ?? "this group"),
        });
        return;
      }
      setError(err instanceof Error ? err.message : "Could not load group cart");
    } finally {
      setImportBusy(false);
    }
  };

  const handleScheduleExistingAndImport = async () => {
    setError(null);
    const parsed = new Date(scheduleAt);
    if (Number.isNaN(parsed.getTime()) || parsed.getTime() <= Date.now()) {
      setError("Pick a future date & time to schedule your existing bag.");
      return;
    }
    setImportBusy(true);
    try {
      await api.scheduleOrder({
        scheduledFor: parsed.toISOString(),
        note: `Saved before importing group order ${code}`,
        clearCart: true,
      });
      triggerGenieReaction("Scheduled your existing bag! Importing group order now...", "cooking");
      await handleHostPreview(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not schedule existing bag");
      setImportBusy(false);
    }
  };

  const heroImg = room
    ? getRestaurantImageUrl(room.restaurant.name, room.restaurant.cuisineTags)
    : "";

  const activeDietTheme = DIET_THEME_META[diet] ?? DIET_THEME_META.veg;

  return (
    <div
      data-diet-theme={diet}
      className="group-order-shell min-h-screen bg-[#FBF8F3] px-4 py-8 transition-all duration-500"
    >
      <div className="mx-auto max-w-5xl">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <button
            onClick={onExit}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-stone-600 hover:text-stone-900"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Twiggy Genie
          </button>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold ${
              liveConnected
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-amber-200 bg-amber-50 text-amber-800"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                liveConnected ? "bg-emerald-500 animate-pulse" : "bg-amber-500"
              }`}
            />
            {liveConnected ? "Live Sync ON" : "Auto-syncing..."}
          </span>
        </div>

        {!room ? (
          <div className="rounded-2xl border border-stone-200 bg-white p-8 text-center text-stone-500">
            {error ?? "Loading group order room..."}
          </div>
        ) : (
          <div className="space-y-5">
            {/* Hero Header with Food Photo */}
            <div className="group-hero-card overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-sm transition-all duration-300">
              <div className="relative h-36 w-full overflow-hidden">
                <FoodImage src={heroImg} alt={room.restaurant.name} className="h-full w-full" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent" />
                <div className="absolute inset-x-5 bottom-4 flex flex-wrap items-end justify-between gap-3 text-white">
                  <div>
                    <div className="mb-1 flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-bold backdrop-blur">
                        <Users className="h-3.5 w-3.5" />
                        Group Order • {room.code}
                      </span>
                      <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold backdrop-blur ${activeDietTheme.badgeClass}`}>
                        {activeDietTheme.label}
                      </span>
                    </div>
                    <h1 className="text-2xl font-extrabold leading-tight">{room.title}</h1>
                    <p className="text-xs text-stone-200">
                      {room.restaurant.name} • {room.restaurant.area}, {room.restaurant.city}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={handleCopy}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-white/95 px-3.5 py-2 text-xs font-bold text-stone-900 shadow-sm hover:bg-white"
                    >
                      {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                      {copied ? "Link Copied!" : "Copy Share Link"}
                    </button>
                    {isAuthed && room.items.length > 0 && (
                      <button
                        disabled={importBusy}
                        onClick={() => void handleHostPreview(false)}
                        className="rounded-xl bg-orange-600 px-4 py-2 text-xs font-bold text-white shadow-md hover:bg-orange-700 disabled:opacity-60"
                      >
                        {importBusy ? "Importing..." : "Import to Host Cart"}
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Animated People Ordering Together Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 px-5 py-3 bg-stone-50/60">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                    Ordering ({participants.length})
                  </span>
                  {participants.length === 0 ? (
                    <span className="text-xs text-stone-400">
                      Share the link — friends pop in here live as they add dishes!
                    </span>
                  ) : (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {participants.map((p) => (
                        <div
                          key={p.name.toLowerCase()}
                          className="animate-group-pop inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-white py-0.5 pl-0.5 pr-2.5 shadow-sm"
                        >
                          <CharacterAvatar avatar={p.avatar} name={p.name} sizeClass="h-7 w-7" />
                          <span className="text-[11px] font-bold text-stone-800">{p.name}</span>
                          <span className="rounded-full bg-orange-100 px-1.5 text-[9.5px] font-bold text-orange-700">
                            {p.qty}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
                🛡 {error}
              </div>
            )}

            <div className="grid items-start gap-5 lg:grid-cols-12">
              <div className="space-y-4 lg:col-span-8">
                <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
                  <div className="mb-3 flex items-center gap-2 text-sm font-bold text-[#1C1917]">
                    <ShieldCheck className="h-4 w-4 text-emerald-600" />
                    Your safety profile for this order
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <input
                      value={name}
                      onChange={(e) => {
                        setName(e.target.value);
                        try {
                          if (e.target.value.trim()) localStorage.setItem("twiggy_group_name", e.target.value.trim());
                        } catch {
                          // ignore
                        }
                      }}
                      placeholder="Your name (e.g. Priya)"
                      className="h-10 rounded-xl border border-stone-200 bg-stone-50/50 px-3 text-sm font-semibold outline-none transition focus:border-orange-500 focus:bg-white"
                    />
                    <input
                      value={allergens}
                      onChange={(e) => {
                        const val = e.target.value;
                        setAllergens(val);
                        if (allergenSyncTimerRef.current) clearTimeout(allergenSyncTimerRef.current);
                        allergenSyncTimerRef.current = setTimeout(() => {
                          const list = val
                            .split(",")
                            .map((s) => s.trim())
                            .filter(Boolean);
                          syncParticipantProfile({
                            participantAllergens: list,
                          });
                        }, 450);
                      }}
                      placeholder="Allergens (e.g. peanut, dairy)"
                      className="h-10 rounded-xl border border-stone-200 bg-stone-50/50 px-3 text-sm outline-none transition focus:border-orange-500 focus:bg-white"
                    />
                  </div>
                  {/* 4 Theme-Switching Diet Pills */}
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {[
                      { id: "veg", label: "Veg" },
                      { id: "jain", label: "Jain" },
                      { id: "eggetarian", label: "Eggetarian" },
                      { id: "nonveg", label: "Non-Veg" },
                    ].map((opt) => {
                      const active = diet === opt.id;
                      const meta = DIET_THEME_META[opt.id];
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setDiet(opt.id);
                            playDietSound(opt.id);
                            syncParticipantProfile({ participantDiet: opt.id });
                            triggerGenieReaction(`Switched to ${meta.label}!`, meta.mood, undefined, true);
                          }}
                          className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold transition-all active:scale-95 ${
                            active
                              ? meta.activePill
                              : "border-stone-200 bg-stone-50 text-stone-700 hover:border-orange-300 hover:bg-orange-50/60"
                          }`}
                        >
                          <span className={`h-2 w-2 rounded-full ${active ? "bg-white" : meta.dot}`} />
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* 10 Distinct Character Avatar Picker — equal-height grid, zero baseline shift */}
                  <div className="mt-4 border-t border-stone-100 pt-3">
                    <div className="mb-2 flex items-center justify-between text-[11px]">
                      <span className="font-bold text-stone-600">Pick your avatar</span>
                      <span className="font-semibold text-orange-600">
                        {GROUP_AVATARS.find((a) => a.id === selectedAvatarId)?.label}
                      </span>
                    </div>
                    <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-10">
                      {GROUP_AVATARS.map((av) => {
                        const active = av.id === selectedAvatarId;
                        return (
                          <button
                            key={av.id}
                            type="button"
                            onClick={() => {
                              setSelectedAvatarId(av.id);
                              playAvatarSound(av.id);
                              try {
                                localStorage.setItem("twiggy_group_avatar_v1", av.id);
                              } catch {
                                // ignore
                              }
                              const currentName = name.trim();
                              if (currentName && currentName.toLowerCase() !== "guest") {
                                syncParticipantProfile({ avatarId: av.id });
                                void fireAvatarAnnouncement(currentName, av.id);
                              } else {
                                pendingAvatarRef.current = av.id;
                                showLiveToast(`Type your name above so Genie can announce your ${av.label} look!`);
                              }
                            }}
                            title={av.label}
                            className={`flex flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 transition ${
                              active ? "bg-orange-50 ring-1 ring-orange-200" : "hover:bg-stone-50"
                            }`}
                          >
                            <CharacterAvatar
                              avatar={av}
                              name={av.label}
                              sizeClass="h-9 w-9"
                              className={active ? "ring-[2.5px] shadow-md" : "opacity-80 hover:opacity-100 ring-1"}
                            />
                            <span
                              className={`text-[9.5px] font-bold leading-none ${
                                active ? "text-orange-700" : "text-stone-400"
                              }`}
                            >
                              {av.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {dishes.length > 0 && (() => {
                  const safeDishes = dishes.filter((d) => d.safeForParticipant);
                  const blockedDishes = dishes.filter((d) => !d.safeForParticipant);
                  const renderDishCard = (d: (typeof dishes)[number]) => {
                    const variant = getDishVariantInfo(d.name);
                    return (
                      <div
                        key={d.id}
                        className={`dish-magic-card group/gd relative flex items-center justify-between gap-2.5 overflow-hidden rounded-2xl border p-2.5 transition-all duration-200 ${
                          d.safeForParticipant
                            ? "border-stone-200/80 bg-white hover:-translate-y-0.5 hover:border-orange-300 hover:shadow-md hover:shadow-orange-500/10"
                            : "border-red-200/70 bg-red-50/40"
                        }`}
                      >
                        {d.safeForParticipant && <span className="dish-sheen pointer-events-none" />}
                        <div className={`relative z-10 h-16 w-16 shrink-0 overflow-hidden rounded-xl ${variant.frameClass}`}>
                          <FoodImage
                            src={getDishImageUrl(d.name)}
                            alt={d.name}
                            className={`h-full w-full transition-transform duration-300 group-hover/gd:scale-110 ${variant.imgClass}`}
                          />
                          {variant.label && (
                            <span className={`absolute bottom-0.5 left-0.5 rounded px-1 py-0.5 text-[7.5px] font-black leading-none ${variant.badgeClass}`}>
                              {variant.label}
                            </span>
                          )}
                        </div>
                        <div className="relative z-10 min-w-0 flex-1">
                          <div className="text-xs font-extrabold leading-snug text-stone-900 group-hover/gd:text-orange-700 transition">
                            {d.name}
                          </div>
                          <p className="dish-desc-text mt-0.5 text-[11px] leading-snug text-stone-600">
                            {buildDishDescription(d)}
                          </p>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10.5px] font-extrabold text-stone-800">
                            <span>₹{d.priceInr}</span>
                            {d.jainFriendly && (
                              <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[8.5px] font-bold text-emerald-800">Jain</span>
                            )}
                            <span className="font-semibold text-stone-500">{d.diet}</span>
                            {!d.safeForParticipant && (
                              <span className="font-bold text-red-600">• Blocked</span>
                            )}
                          </div>
                        </div>
                        <div className="relative z-10 shrink-0">
                          {addedBurstMap[d.id] && (
                            <span
                              key={addedBurstMap[d.id]}
                              className="animate-add-burst pointer-events-none absolute -top-5 left-1/2 -translate-x-1/2 z-30 whitespace-nowrap rounded-full border border-emerald-300 bg-emerald-600 px-2 py-0.5 text-[10px] font-black text-white shadow-md"
                            >
                              +1
                            </span>
                          )}
                          <button
                            disabled={busyItemId === d.id}
                            onClick={() => void handleAdd(d.id)}
                            className={`relative rounded-xl p-2 text-white shadow-sm transition-all duration-200 active:scale-90 disabled:opacity-50 ${
                              addedBurstMap[d.id]
                                ? "scale-110 bg-emerald-500 shadow-emerald-500/35"
                                : d.safeForParticipant
                                  ? "bg-gradient-to-br from-orange-500 to-orange-600 hover:from-orange-600 hover:to-red-500"
                                  : "bg-red-500 hover:bg-red-600"
                            }`}
                            title={
                              d.safeForParticipant
                                ? "Add dish to group bag"
                                : (d.blockedReason ?? "Blocked by safety rules")
                            }
                          >
                            {addedBurstMap[d.id] ? (
                              <Check className="h-4 w-4 animate-bounce" />
                            ) : (
                              <Plus className="h-4 w-4 transition-transform duration-200 group-hover/gd:rotate-90" />
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  };

                  return (
                    <div className="flex flex-col rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
                      <div className="mb-3 flex shrink-0 flex-wrap items-center justify-between gap-2">
                        <h2 className="text-sm font-bold text-[#1C1917]">
                          Add from {room.restaurant.name} ({safeDishes.length} safe{!hideBlockedDishes && blockedDishes.length > 0 ? ` • ${blockedDishes.length} blocked` : ""})
                        </h2>
                        {blockedDishes.length > 0 && (
                          <button
                            type="button"
                            role="switch"
                            aria-checked={hideBlockedDishes}
                            onClick={() => {
                              const next = !hideBlockedDishes;
                              setHideBlockedDishes(next);
                              playSound(next ? "toggle_on" : "toggle_off");
                            }}
                            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold transition active:scale-95 ${
                              hideBlockedDishes
                                ? "border-emerald-400 bg-emerald-600 text-white shadow-sm"
                                : "border-stone-200 bg-stone-50 text-stone-700 hover:border-orange-300"
                            }`}
                          >
                            {hideBlockedDishes ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                            {hideBlockedDishes ? `Showing safe only` : `Hide blocked (${blockedDishes.length})`}
                          </button>
                        )}
                      </div>

                      <div className="max-h-[480px] space-y-4 overflow-y-auto pr-1">
                        {safeDishes.length > 0 ? (
                          <div className="grid gap-3 sm:grid-cols-2">
                            {safeDishes.map(renderDishCard)}
                          </div>
                        ) : (
                          <p className="rounded-xl border border-stone-200 bg-stone-50 p-4 text-center text-xs text-stone-500">
                            No dishes here match your selected diet/allergens. Try switching diet or toggling off Hide blocked.
                          </p>
                        )}

                        {!hideBlockedDishes && blockedDishes.length > 0 && (
                          <div className="space-y-2.5 border-t border-red-200/70 pt-3">
                            <div className="flex items-center justify-between text-[11px] font-extrabold uppercase tracking-wider text-red-600">
                              <span>Blocked for your profile ({blockedDishes.length})</span>
                            </div>
                            <div className="grid gap-3 sm:grid-cols-2">
                              {blockedDishes.map(renderDishCard)}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Sticky Scrollable Shared Bag — pinned header + totals so items never hide totals! */}
              <div id="shared-bag" className="flex max-h-[600px] flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm lg:col-span-4 lg:sticky lg:top-6">
                <div className="flex shrink-0 items-center justify-between border-b border-stone-100 px-5 py-4">
                  <h2 className="text-sm font-extrabold text-[#1C1917]">
                    Shared Bag ({totalQty})
                  </h2>
                  <span className="rounded-full bg-orange-50 px-2.5 py-0.5 text-[10px] font-bold text-orange-700">
                    {participants.length} {participants.length === 1 ? "person" : "people"}
                  </span>
                </div>

                {room.items.length === 0 ? (
                  <p className="px-5 py-10 text-center text-xs text-stone-400">
                    No items added yet. Share this link — updates appear here in real time!
                  </p>
                ) : (
                  <>
                    <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-4 py-3">
                      {room.items.map((it) => (
                        <div
                          key={it.id}
                          className="animate-group-slide rounded-xl border border-stone-100 bg-stone-50/70 p-2.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex min-w-0 items-start gap-2">
                              <CharacterAvatar
                                avatar={
                                  avatarByPerson.get(it.participantName.trim().toLowerCase()) ??
                                  resolveAvatar(it.participantName, it.avatarId)
                                }
                                name={it.participantName}
                                sizeClass="h-7 w-7 mt-0.5"
                              />
                              <div className="min-w-0">
                                <div className="truncate text-xs font-bold text-stone-900">
                                  {it.dishName}
                                </div>
                                <div className="truncate text-[10.5px] text-stone-500">
                                  {it.participantName} ({it.participantDiet})
                                  {it.participantAllergens && it.participantAllergens.length > 0
                                    ? ` • no ${it.participantAllergens.join(", ")}`
                                    : ""}
                                </div>
                                {it.conflictReason && (
                                  <div className="mt-0.5 text-[10px] font-bold text-red-600">
                                    ⚠ {it.conflictReason}
                                  </div>
                                )}
                              </div>
                            </div>
                            <span className="shrink-0 text-xs font-extrabold text-stone-900">
                              ₹{formatInr(it.lineTotalInr)}
                            </span>
                          </div>

                          <div className="mt-2 flex items-center justify-between border-t border-stone-200/60 pt-2">
                            <div className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-1 py-0.5">
                              <button
                                type="button"
                                disabled={busyItemId === it.id}
                                onClick={() => void handleUpdateQty(it.id, it.quantity - 1)}
                                className="p-0.5 text-stone-600 hover:text-orange-600 disabled:opacity-40"
                                title={it.quantity <= 1 ? "Remove item" : "Decrease quantity"}
                              >
                                <Minus className="h-3 w-3" />
                              </button>
                              <span className="min-w-[18px] text-center text-[11px] font-bold">
                                {it.quantity}
                              </span>
                              <button
                                type="button"
                                disabled={busyItemId === it.id || it.quantity >= 10}
                                onClick={() => void handleUpdateQty(it.id, it.quantity + 1)}
                                className="p-0.5 text-stone-600 hover:text-orange-600 disabled:opacity-40"
                                title="Increase quantity"
                              >
                                <Plus className="h-3 w-3" />
                              </button>
                            </div>

                            <button
                              type="button"
                              disabled={busyItemId === it.id}
                              onClick={() => void handleRemove(it.id, it.dishName)}
                              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10.5px] font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-40"
                              title="Remove from group bag"
                            >
                              <Trash2 className="h-3 w-3" />
                              Remove
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="shrink-0 space-y-1 border-t border-stone-200 bg-stone-50/80 px-5 py-3.5 text-xs text-stone-600">
                      <div className="flex justify-between">
                        <span>Subtotal</span>
                        <span>₹{formatInr(room.subtotal)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Delivery + GST</span>
                        <span>₹{formatInr(room.deliveryFee + room.taxes)}</span>
                      </div>
                      <div className="flex justify-between pt-1 text-sm font-extrabold text-[#1C1917]">
                        <span>Estimated Total</span>
                        <span>₹{formatInr(room.total)}</span>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
            {/* Interactive Live Group Chat with Animated Genie */}
            <section className="overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-sm">
              <div className="group-chat-header flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 bg-gradient-to-r from-orange-50/80 via-amber-50/60 to-white px-5 py-3">
                <div className="flex items-center gap-3">
                  <GenieMascot mood={latestGenieMood} size={46} />
                  <div>
                    <div className="flex items-center gap-1.5 text-sm font-extrabold text-stone-900">
                      <MessageSquare className="h-4 w-4 text-orange-500" />
                      Group Chat with Genie
                    </div>
                    <p className="text-[11px] text-stone-500">
                      Chat live with friends or ask <strong>@Genie</strong> about who ordered what, bill splits, allergies &amp; spicy picks!
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setBagDrawerOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-orange-200 bg-white px-3 py-1 text-[11px] font-bold text-stone-800 shadow-sm transition hover:border-orange-400 hover:bg-orange-50 active:scale-95"
                  >
                    <ShoppingBag className="h-3.5 w-3.5 text-orange-600" />
                    Shared Bag ({totalQty}) • ₹{formatInr(room.total)}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAskGenieMode((v) => !v)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold transition ${
                      askGenieMode
                        ? "border-orange-300 bg-orange-500 text-white shadow-sm"
                        : "border-stone-200 bg-white text-stone-600 hover:bg-stone-50"
                    }`}
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Genie {askGenieMode ? "ON" : "Auto"}
                  </button>
                </div>
              </div>

              <div
                ref={chatScrollRef}
                className="group-chat-body max-h-72 space-y-3 overflow-y-auto bg-[#FBF8F3]/70 p-4"
              >
                {chatMsgs.filter((m) => m.senderRole !== "GENIE_AVATAR").length === 0 ? (
                  <div className="flex flex-col items-center justify-center gap-2 py-6 text-center">
                    <GenieMascot mood="greeting" size={58} showBadge />
                    <div className="text-xs font-bold text-stone-700">
                      No chat yet — say hi or ask Genie to split the bill!
                    </div>
                  </div>
                ) : (
                  chatMsgs
                    .filter((m) => m.senderRole !== "GENIE_AVATAR")
                    .map((m) => {
                    return m.senderRole === "GENIE" ? (
                      <div key={m.id} className="animate-group-slide flex items-start gap-2.5">
                        <GenieMascot mood={(m.mood as GenieMood) || "greeting"} size={38} />
                        <div className="max-w-[82%] rounded-2xl rounded-tl-sm border border-orange-200/80 bg-white px-3.5 py-2.5 text-xs shadow-sm">
                          <div className="mb-0.5 text-[10px] font-extrabold text-orange-600">
                            Genie AI
                          </div>
                          <RichText content={m.body} />
                        </div>
                      </div>
                    ) : (
                      <div key={m.id} className="animate-group-slide flex items-start justify-end gap-2">
                        <div className="max-w-[78%] rounded-2xl rounded-tr-sm bg-stone-900 px-3.5 py-2 text-xs text-white shadow-sm">
                          <div className="mb-0.5 text-[10px] font-bold text-orange-300">
                            {m.senderName}
                          </div>
                          <div>{m.body}</div>
                        </div>
                        <CharacterAvatar
                          avatar={
                            avatarByPerson.get(m.senderName.trim().toLowerCase()) ??
                            resolveAvatar(m.senderName, m.avatarId)
                          }
                          name={m.senderName}
                          sizeClass="h-8 w-8 mt-0.5"
                        />
                      </div>
                    );
                  })
                )}
                {chatSending && (
                  <div className="flex items-center gap-2.5 text-xs text-stone-500">
                    <GenieMascot mood="thinking" size={34} />
                    <span>Genie is checking everyone&apos;s order...</span>
                  </div>
                )}
              </div>

              <div className="space-y-2 border-t border-stone-100 bg-white px-4 py-3">
                <div className="flex flex-wrap gap-1.5">
                  {[
                    "Who ordered what?",
                    "Split the bill",
                    "Check everyone's allergies",
                    "Suggest spicy veg under 300",
                  ].map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      disabled={chatSending}
                      onClick={() => void handleSendChat(chip, true)}
                      className="rounded-full border border-orange-200 bg-orange-50 px-3 py-1 text-[10.5px] font-bold text-orange-800 transition hover:bg-orange-100 disabled:opacity-50"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleSendChat();
                  }}
                  className="composer-shell flex items-center gap-2 rounded-2xl border border-stone-200 bg-stone-50/80 p-1.5 transition-all"
                >
                  <input
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    disabled={chatSending}
                    placeholder={
                      name.trim()
                        ? `Message as ${name.trim()}... (@Genie or chat live!)`
                        : "Enter your name above, then chat with the group..."
                    }
                    className="h-9 flex-1 bg-transparent px-3 text-xs font-medium outline-none"
                  />
                  <button
                    type="submit"
                    disabled={chatSending || !chatInput.trim()}
                    className="group/send inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-500 to-orange-600 px-4 text-xs font-bold text-white shadow-sm transition hover:from-orange-600 hover:to-red-500 active:scale-95 disabled:opacity-45"
                  >
                    <Send className="h-3.5 w-3.5 transition-transform group-hover/send:translate-x-0.5 group-hover/send:-translate-y-0.5" />
                    Send
                  </button>
                </form>
              </div>
            </section>
          </div>
        )}
      </div>

      {/* Slide-over Shared Bag Drawer accessible directly while using Group Chat */}
      {bagDrawerOpen && room && (
        <div
          className="fixed inset-0 z-[105] flex justify-end bg-black/40 backdrop-blur-xs"
          onClick={() => setBagDrawerOpen(false)}
        >
          <div
            className="flex h-full w-full max-w-[340px] flex-col bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex shrink-0 items-center justify-between border-b border-stone-100 px-5 py-4">
              <div className="flex items-center gap-2">
                <ShoppingBag className="h-4 w-4 text-orange-600" />
                <h2 className="text-sm font-extrabold text-stone-900">Shared Bag ({totalQty})</h2>
              </div>
              <button
                type="button"
                onClick={() => setBagDrawerOpen(false)}
                className="rounded-lg p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {room.items.length === 0 ? (
              <p className="px-5 py-10 text-center text-xs text-stone-400">
                No items in the shared bag yet.
              </p>
            ) : (
              <>
                <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-4 py-3">
                  {room.items.map((it) => (
                    <div
                      key={`drw_${it.id}`}
                      className="rounded-xl border border-stone-100 bg-stone-50/70 p-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-start gap-2">
                          <CharacterAvatar
                            avatar={
                              avatarByPerson.get(it.participantName.trim().toLowerCase()) ??
                              resolveAvatar(it.participantName, it.avatarId)
                            }
                            name={it.participantName}
                            sizeClass="h-7 w-7 mt-0.5"
                          />
                          <div className="min-w-0">
                            <div className="truncate text-xs font-bold text-stone-900">{it.dishName}</div>
                            <div className="truncate text-[10.5px] text-stone-500">
                              {it.participantName} ({it.participantDiet})
                            </div>
                            {it.conflictReason && (
                              <div className="mt-0.5 text-[10px] font-bold text-red-600">
                                ⚠ {it.conflictReason}
                              </div>
                            )}
                          </div>
                        </div>
                        <span className="shrink-0 text-xs font-extrabold text-stone-900">
                          ₹{formatInr(it.lineTotalInr)}
                        </span>
                      </div>
                      <div className="mt-2 flex items-center justify-between border-t border-stone-200/60 pt-2">
                        <div className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-1 py-0.5">
                          <button
                            type="button"
                            disabled={busyItemId === it.id}
                            onClick={() => void handleUpdateQty(it.id, it.quantity - 1)}
                            className="p-0.5 text-stone-600 hover:text-orange-600 disabled:opacity-40"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="min-w-[18px] text-center text-[11px] font-bold">{it.quantity}</span>
                          <button
                            type="button"
                            disabled={busyItemId === it.id || it.quantity >= 10}
                            onClick={() => void handleUpdateQty(it.id, it.quantity + 1)}
                            className="p-0.5 text-stone-600 hover:text-orange-600 disabled:opacity-40"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                        <button
                          type="button"
                          disabled={busyItemId === it.id}
                          onClick={() => void handleRemove(it.id, it.dishName)}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10.5px] font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-40"
                        >
                          <Trash2 className="h-3 w-3" />
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="shrink-0 space-y-1 border-t border-stone-200 bg-stone-50/80 px-5 py-3.5 text-xs text-stone-600">
                  <div className="flex justify-between">
                    <span>Subtotal</span>
                    <span>₹{formatInr(room.subtotal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Delivery + GST</span>
                    <span>₹{formatInr(room.deliveryFee + room.taxes)}</span>
                  </div>
                  <div className="flex justify-between pt-1 text-sm font-extrabold text-[#1C1917]">
                    <span>Estimated Total</span>
                    <span>₹{formatInr(room.total)}</span>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
      {/* Existing Cart Conflict Modal — Clear & Import, Schedule Existing for Later, or Cancel */}
      {importConflict &&
        createPortal(
          <div
            className="fixed inset-0 z-[110] flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
            onClick={() => {
              setImportConflict(null);
              setShowSchedulePicker(false);
            }}
          >
            <div
              className="w-full max-w-md space-y-4 rounded-3xl border border-stone-200 bg-white p-6 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <GenieMascot mood="question" size={50} />
                  <div>
                    <h3 className="text-base font-extrabold text-stone-900">
                      Bag has items from another kitchen
                    </h3>
                    <p className="text-xs text-stone-500">
                      You can&apos;t order from two restaurants in one cart.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setImportConflict(null);
                    setShowSchedulePicker(false);
                  }}
                  className="rounded-lg p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-stone-700">
                Current bag: <strong>{importConflict.existingRestaurantName}</strong> ({importConflict.existingItemCount} item{importConflict.existingItemCount === 1 ? "" : "s"} • <strong>₹{formatInr(importConflict.existingTotalInr)}</strong>)
                <br />
                Group order: <strong>{importConflict.newRestaurantName}</strong>
              </div>

              {showSchedulePicker && (
                <div className="space-y-2 rounded-2xl border border-orange-200 bg-orange-50/70 p-3">
                  <label className="block text-[11px] font-bold text-stone-700">
                    Schedule your {importConflict.existingRestaurantName} bag for:
                  </label>
                  <input
                    type="datetime-local"
                    value={scheduleAt}
                    onChange={(e) => setScheduleAt(e.target.value)}
                    className="h-10 w-full rounded-xl border border-stone-200 bg-white px-3 text-xs font-semibold outline-none focus:border-orange-500"
                  />
                  <button
                    type="button"
                    disabled={importBusy}
                    onClick={() => void handleScheduleExistingAndImport()}
                    className="w-full rounded-xl bg-indigo-600 px-4 py-2 text-xs font-extrabold text-white transition hover:bg-indigo-700 disabled:opacity-50"
                  >
                    {importBusy ? "Scheduling & importing..." : "Confirm Schedule & Import Group"}
                  </button>
                </div>
              )}

              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  disabled={importBusy}
                  onClick={() => void handleHostPreview(true)}
                  className="w-full rounded-xl bg-orange-600 px-4 py-2.5 text-xs font-extrabold text-white shadow-sm transition hover:bg-orange-700 disabled:opacity-50"
                >
                  {importBusy ? "Clearing & importing..." : "Clear Existing Bag & Import Group"}
                </button>
                <button
                  type="button"
                  disabled={importBusy}
                  onClick={() => setShowSchedulePicker((v) => !v)}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-xs font-bold text-indigo-800 transition hover:bg-indigo-100 disabled:opacity-50"
                >
                  <CalendarClock className="h-4 w-4" />
                  Schedule Existing Cart for Later
                </button>
                <button
                  type="button"
                  disabled={importBusy}
                  onClick={() => {
                    setImportConflict(null);
                    setShowSchedulePicker(false);
                  }}
                  className="w-full rounded-xl border border-stone-200 bg-stone-50 px-4 py-2 text-xs font-bold text-stone-700 transition hover:bg-stone-100"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
