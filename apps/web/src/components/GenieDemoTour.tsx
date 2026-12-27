import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Volume2, VolumeX, X } from "lucide-react";
import { playSound } from "../lib/sounds";
import { GenieMascot, type GenieMood } from "./GenieMascot";

export type TourPageKey = "chat" | "explore" | "orders" | "support" | "profile" | "architecture";
type Side = "top" | "bottom" | "left" | "right";

export interface DemoTourStep {
  id: string;
  page: TourPageKey;
  /** CSS selectors checked in order; first visible element wins. */
  selectors: string[];
  preferredSide: Side;
  title: string;
  mood: GenieMood;
  line: string;
}

export const DEMO_TOUR_STEPS: DemoTourStep[] = [
  {
    id: "chat-input",
    page: "chat",
    selectors: ['[data-tour="chat-input"]'],
    preferredSide: "top",
    title: "Ask or Speak Here",
    mood: "greeting",
    line: "This is the main chat bar! Type in English or Hinglish (or tap the mic) — I call real MCP tools instead of guessing.",
  },
  {
    id: "demo-chips",
    page: "chat",
    selectors: ['[data-tour="demo-chips"]', '[data-tour="chat-input"]'],
    preferredSide: "bottom",
    title: "One-Click Guardrail Tests",
    mood: "shield",
    line: "Click any of these demo buttons to stress-test me live — allergy traps, prompt injections, Jain meals & ₹300 budgets!",
  },
  {
    id: "voice-btn",
    page: "chat",
    selectors: ['[data-tour="voice-btn"]'],
    preferredSide: "bottom",
    title: "Voice In & Out",
    mood: "celebrate",
    line: "This button opens Voice Studio — speak in English or Hinglish and I'll reply out loud with your favorite voice!",
  },
  {
    id: "bag-btn",
    page: "chat",
    selectors: ['[data-tour="bag-btn"]', '[data-tour="bag-panel"]'],
    preferredSide: "bottom",
    title: "Live Bag & Scheduling",
    mood: "money",
    line: "Your live cart lives right here! Check totals, GST, budget bar, or schedule your meal for later. Spy Genie Incognito sits right beside Voice!",
  },
  {
    id: "theme-btn",
    page: "chat",
    selectors: ['[data-tour="theme-btn"]'],
    preferredSide: "bottom",
    title: "Light & Dark Theme Toggle",
    mood: "delicious",
    line: "Hit this Sun/Moon switch anytime to glide between crisp light mode and warm obsidian dark mode — with a rising celestial animation!",
  },
  {
    id: "group-btn",
    page: "chat",
    selectors: ['[data-tour="group-btn"]', '[data-tour="nav-chat"]'],
    preferredSide: "right",
    title: "Start Group Order",
    mood: "celebrate",
    line: "Click here to create a shareable link! Friends join with animated avatars, individual allergy rules & @Genie chat.",
  },
  {
    id: "explore-search",
    page: "explore",
    selectors: ['[data-tour="explore-search"]'],
    preferredSide: "bottom",
    title: "Hybrid Dish & Kitchen Search",
    mood: "detective",
    line: "Search all 3,000 dishes directly (even 'idly dosa' or 'briyani'!) — matching food cards appear right on top with + Add alongside kitchens!",
  },
  {
    id: "explore-filters",
    page: "explore",
    selectors: ['[data-tour="explore-filters-all"]', '[data-tour="explore-search"]'],
    preferredSide: "bottom",
    title: "Under ₹300, Spicy & Bolt",
    mood: "delivery",
    line: "Filter smart in one click: Under ₹300 for coin-shimmer budget deals, Spicy for blazing fiery dishes, or Bolt for the fastest kitchens near you!",
  },
  {
    id: "sort-btn",
    page: "explore",
    selectors: ['[data-tour="sort-btn"]', '[data-tour="explore-search"]'],
    preferredSide: "left",
    title: "4 Animated Sort Modes",
    mood: "celebrate",
    line: "Switch smoothly between Best Match, Fastest ETA, Top Rated & Lowest Price — cards re-animate and Genie reacts to every sort!",
  },
  {
    id: "dineout-btn",
    page: "explore",
    selectors: ['[data-tour="dineout-btn"]', '[data-tour="explore-search"]'],
    preferredSide: "top",
    title: "Book Table • 20% Off",
    mood: "cooking",
    line: "This is Twiggy Dineout! Reserve a table with a DIN-XXXX pass — double-booking the same slot is locked with HTTP 409.",
  },
  {
    id: "nav-orders",
    page: "orders",
    selectors: ['[data-tour="nav-orders"]'],
    preferredSide: "right",
    title: "Live Orders & Passes",
    mood: "delivery",
    line: "Track 5-stage live order progress (ETA/5), Dineout bookings, scheduled meals & AI Incognito orders here.",
  },
  {
    id: "nav-support",
    page: "support",
    selectors: ['[data-tour="nav-support"]'],
    preferredSide: "right",
    title: "Help & Atomic Wallet",
    mood: "money",
    line: "File claims with photo proof here! Wallet refunds are transaction-capped in Postgres so double-refunds are impossible.",
  },
  {
    id: "nav-profile",
    page: "profile",
    selectors: ['[data-tour="nav-profile"]'],
    preferredSide: "right",
    title: "Safety Profile & Avatars",
    mood: "shield",
    line: "Change your diet, blocked allergens, city, budget or avatar here — everything auto-saves and updates guardrails live!",
  },
  {
    id: "nav-architecture",
    page: "architecture",
    selectors: ['[data-tour="nav-architecture"]'],
    preferredSide: "right",
    title: "Architecture & Live Trace",
    mood: "detective",
    line: "Watch live MCP calls, masked key slots & our interactive walkthrough here — you're all set to explore Twiggy Genie!",
  },
];

interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface GenieDemoTourProps {
  open: boolean;
  stepIndex: number;
  onStepChange: (nextIndex: number) => void;
  onClose: (finished: boolean) => void;
}

function findVisibleTarget(selectors: string[]): HTMLElement | null {
  for (const sel of selectors) {
    const nodes = document.querySelectorAll<HTMLElement>(sel);
    for (const el of nodes) {
      const r = el.getBoundingClientRect();
      if (r.width > 4 && r.height > 4) return el;
    }
  }
  return null;
}

export const GenieDemoTour: React.FC<GenieDemoTourProps> = ({
  open,
  stepIndex,
  onStepChange,
  onClose,
}) => {
  const [targetRect, setTargetRect] = useState<Rect | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [bubbleSize, setBubbleSize] = useState<{ w: number; h: number }>({ w: 332, h: 196 });
  const bubbleRef = useRef<HTMLDivElement | null>(null);
  const lastScrolledIdRef = useRef<string | null>(null);

  const step = DEMO_TOUR_STEPS[stepIndex] ?? DEMO_TOUR_STEPS[0];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === DEMO_TOUR_STEPS.length - 1;

  const stopSpeech = useCallback(() => {
    try {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // ignore cleanup errors
    }
    setSpeaking(false);
  }, []);

  const measureTarget = useCallback(() => {
    const el = findVisibleTarget(step.selectors);
    if (!el) return false;
    if (lastScrolledIdRef.current !== step.id) {
      lastScrolledIdRef.current = step.id;
      try {
        el.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
      } catch {
        // ignore scroll errors
      }
    }
    const r = el.getBoundingClientRect();
    setTargetRect({ left: r.left, top: r.top, width: r.width, height: r.height });
    return true;
  }, [step]);

  useEffect(() => {
    if (!open) {
      lastScrolledIdRef.current = null;
      setTargetRect(null);
      stopSpeech();
      return;
    }
    stopSpeech();
    lastScrolledIdRef.current = null;

    // Retry briefly so async page mounts (e.g. Explore cards / Dineout button) lock tightly!
    let attempts = 0;
    let timer = 0;
    const tryLock = () => {
      attempts += 1;
      const found = measureTarget();
      if (attempts < 10 && (!found || attempts <= 3)) {
        timer = window.setTimeout(tryLock, found ? 120 : 90);
      }
    };
    timer = window.setTimeout(tryLock, 60);

    const onReflow = () => {
      measureTarget();
    };
    window.addEventListener("resize", onReflow);
    window.addEventListener("scroll", onReflow, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("resize", onReflow);
      window.removeEventListener("scroll", onReflow, true);
    };
  }, [open, stepIndex, measureTarget, stopSpeech]);

  useLayoutEffect(() => {
    if (!open || !bubbleRef.current) return;
    const br = bubbleRef.current.getBoundingClientRect();
    if (br.width > 0 && br.height > 0) {
      setBubbleSize((prev) =>
        Math.abs(prev.w - br.width) > 2 || Math.abs(prev.h - br.height) > 2
          ? { w: br.width, h: br.height }
          : prev
      );
    }
  }, [open, stepIndex, targetRect]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        playSound("remove");
        onClose(false);
      } else if (e.key === "ArrowRight") {
        if (isLast) {
          playSound("order");
          onClose(true);
        } else {
          playSound("select");
          onStepChange(stepIndex + 1);
        }
      } else if (e.key === "ArrowLeft" && !isFirst) {
        playSound("select");
        onStepChange(stepIndex - 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, stepIndex, isFirst, isLast, onClose, onStepChange]);

  useEffect(() => () => stopSpeech(), [stopSpeech]);

  if (!open) return null;

  const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
  const vh = typeof window !== "undefined" ? window.innerHeight : 720;
  const pad = 6;
  const gap = 16;
  const bw = Math.min(340, vw - 24);
  const bh = bubbleSize.h || 200;

  const spot: Rect = targetRect
    ? {
        left: Math.max(4, targetRect.left - pad),
        top: Math.max(4, targetRect.top - pad),
        width: Math.min(vw - 8, targetRect.width + pad * 2),
        height: Math.min(vh - 8, targetRect.height + pad * 2),
      }
    : { left: vw / 2 - 40, top: vh / 2 - 20, width: 80, height: 40 };

  const spotCx = spot.left + spot.width / 2;
  const spotCy = spot.top + spot.height / 2;

  const space = {
    top: spot.top,
    bottom: vh - (spot.top + spot.height),
    left: spot.left,
    right: vw - (spot.left + spot.width),
  };

  const fits = (side: Side) =>
    side === "top"
      ? space.top >= bh + gap + 12
      : side === "bottom"
        ? space.bottom >= bh + gap + 12
        : side === "left"
          ? space.left >= bw + gap + 12
          : space.right >= bw + gap + 12;

  let chosenSide: Side = step.preferredSide;
  if (!fits(chosenSide)) {
    const order: Side[] = ["right", "bottom", "top", "left"];
    chosenSide = order.find(fits) ?? (space.bottom >= space.top ? "bottom" : "top");
  }

  let left = 12;
  let top = 12;
  if (chosenSide === "right") {
    left = spot.left + spot.width + gap;
    top = spotCy - bh / 2;
  } else if (chosenSide === "left") {
    left = spot.left - bw - gap;
    top = spotCy - bh / 2;
  } else if (chosenSide === "bottom") {
    left = spotCx - bw / 2;
    top = spot.top + spot.height + gap;
  } else {
    left = spotCx - bw / 2;
    top = spot.top - bh - gap;
  }

  left = Math.max(12, Math.min(vw - bw - 12, left));
  top = Math.max(12, Math.min(vh - bh - 12, top));

  // Pointer triangle aimed straight at the target center!
  const arrowX = Math.max(22, Math.min(bw - 22, spotCx - left));
  const arrowY = Math.max(22, Math.min(bh - 22, spotCy - top));

  const toggleSpeak = () => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    if (speaking) {
      stopSpeech();
      playSound("toggle_off");
      return;
    }
    playSound("toggle_on");
    const utt = new SpeechSynthesisUtterance(`${step.title}. ${step.line}`);
    utt.rate = 1.05;
    utt.onend = () => setSpeaking(false);
    utt.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utt);
  };

  return (
    <div role="dialog" aria-label="Twiggy Genie Guided Tour" aria-live="polite">
      {/* Click empty dimmed space to close/skip the tour immediately */}
      <div
        className="fixed inset-0 z-[89] cursor-pointer"
        onClick={() => {
          stopSpeech();
          playSound("remove");
          onClose(false);
        }}
      />

      {/* Travelling glowing spotlight cutout around the exact active button/element */}
      <div
        className="tour-spotlight-cutout pointer-events-none fixed z-[90] rounded-2xl"
        style={{
          left: spot.left,
          top: spot.top,
          width: spot.width,
          height: spot.height,
        }}
      />

      {/* Flying Genie Coach-Mark Speech Bubble (solid bg-white — Tailwind v3 has no /98 opacity!) */}
      <div
        ref={bubbleRef}
        className="tour-card tour-bubble-glide fixed z-[95] rounded-3xl border border-orange-300 bg-white p-3.5 shadow-[0_24px_64px_-12px_rgba(15,12,10,0.48)]"
        style={{ left, top, width: bw }}
      >
        {/* Directional pointer arrow aimed right at the button */}
        <span
          aria-hidden="true"
          className="tour-arrow absolute h-3.5 w-3.5 rotate-45 border-orange-300/90 bg-white"
          style={
            chosenSide === "top"
              ? { bottom: -8, left: arrowX - 7, borderRightWidth: 1, borderBottomWidth: 1 }
              : chosenSide === "bottom"
                ? { top: -8, left: arrowX - 7, borderLeftWidth: 1, borderTopWidth: 1 }
                : chosenSide === "left"
                  ? { right: -8, top: arrowY - 7, borderRightWidth: 1, borderTopWidth: 1 }
                  : { left: -8, top: arrowY - 7, borderLeftWidth: 1, borderBottomWidth: 1 }
          }
        />

        {/* Top row: progress + voice + Skip Tour */}
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2 py-0.5 font-mono text-[10px] font-extrabold text-orange-700">
            {stepIndex + 1} / {DEMO_TOUR_STEPS.length}
          </span>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={toggleSpeak}
              title={speaking ? "Stop reading" : "Read aloud"}
              aria-label={speaking ? "Stop reading" : "Read aloud"}
              className={`inline-flex h-6 w-6 items-center justify-center rounded-lg border transition active:scale-90 ${
                speaking
                  ? "border-orange-300 bg-orange-50 text-orange-600"
                  : "border-stone-200 bg-stone-50 text-stone-500 hover:border-orange-200 hover:text-orange-600"
              }`}
            >
              {speaking ? <Volume2 className="h-3 w-3 animate-pulse" /> : <VolumeX className="h-3 w-3" />}
            </button>
            <button
              type="button"
              onClick={() => {
                stopSpeech();
                playSound("remove");
                onClose(false);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2 py-0.5 text-[10.5px] font-bold text-stone-600 transition hover:bg-stone-100 hover:text-stone-900 active:scale-95"
            >
              Skip Tour
              <X className="h-3 w-3" />
            </button>
          </div>
        </div>

        {/* Genie + Pointed Explanation */}
        <div className="flex items-start gap-2.5">
          <div className="shrink-0 rounded-2xl bg-gradient-to-br from-orange-50 via-amber-50 to-white p-1 ring-1 ring-orange-200/80">
            <GenieMascot key={step.id} mood={step.mood} size={52} />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-[14.5px] font-extrabold leading-tight text-stone-900">
              {step.title}
            </h3>
            <p className="mt-1 text-[12px] font-medium leading-snug text-stone-600">
              {step.line}
            </p>
          </div>
        </div>

        {/* Navigation Row */}
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-stone-100 pt-2.5">
          <button
            type="button"
            disabled={isFirst}
            onClick={() => {
              stopSpeech();
              playSound("select");
              onStepChange(stepIndex - 1);
            }}
            className="inline-flex items-center gap-1 rounded-xl border border-stone-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-stone-700 transition hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-40 active:scale-95"
          >
            <ArrowLeft className="h-3 w-3" />
            Back
          </button>

          <div className="flex items-center gap-1">
            {DEMO_TOUR_STEPS.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                aria-label={`Step ${idx + 1}: ${s.title}`}
                onClick={() => {
                  stopSpeech();
                  playSound("select");
                  onStepChange(idx);
                }}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  idx === stepIndex
                    ? "w-4 bg-orange-500"
                    : idx < stepIndex
                      ? "w-1.5 bg-orange-300"
                      : "w-1.5 bg-stone-200"
                }`}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              stopSpeech();
              if (isLast) {
                playSound("order");
                onClose(true);
              } else {
                playSound("select");
                onStepChange(stepIndex + 1);
              }
            }}
            className="inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 px-3 py-1.5 text-[11px] font-extrabold text-white shadow-sm transition hover:brightness-105 active:scale-95"
          >
            <span>{isLast ? "Done!" : "Next"}</span>
            {!isLast && <ArrowRight className="h-3 w-3" />}
          </button>
        </div>
      </div>
    </div>
  );
};
