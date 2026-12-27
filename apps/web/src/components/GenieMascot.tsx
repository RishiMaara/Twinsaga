import React, { useEffect, useState } from "react";
import { playSound, type SoundKind } from "../lib/sounds";

/**
 * 18 expressive cartoon facial expressions for Twiggy Genie (Bitmoji-style mascot!).
 * Pure vector SVG + CSS keyframes — 0ms load, zero external failures, works offline.
 */
export type GenieMood =
  | "idle"
  | "greeting"
  | "thinking"
  | "cooking"
  | "spicy"
  | "delicious"
  | "celebrate"
  | "shield"
  | "alarm"
  | "money"
  | "question"
  | "sad"
  | "support"
  | "detective"
  | "listening"
  | "speaking"
  | "delivery"
  | "laugh"
  | "heavy_bag"
  | "spy";

export const GENIE_MOOD_META: Record<GenieMood, { label: string; bg: string; ring: string }> = {
  idle: { label: "Ready!", bg: "from-orange-100 to-amber-50", ring: "ring-orange-300" },
  greeting: { label: "Hey!", bg: "from-amber-100 to-orange-100", ring: "ring-orange-400" },
  thinking: { label: "Hmm…", bg: "from-indigo-100 to-sky-50", ring: "ring-indigo-300" },
  cooking: { label: "Cooking!", bg: "from-orange-100 to-yellow-50", ring: "ring-amber-400" },
  spicy: { label: "Fiery!", bg: "from-red-100 to-orange-100", ring: "ring-red-400" },
  delicious: { label: "Yummy!", bg: "from-pink-100 to-amber-50", ring: "ring-pink-400" },
  celebrate: { label: "Woohoo!", bg: "from-emerald-100 to-amber-100", ring: "ring-emerald-400" },
  shield: { label: "Protected!", bg: "from-indigo-100 to-emerald-50", ring: "ring-indigo-400" },
  alarm: { label: "Blocked!", bg: "from-red-100 to-rose-50", ring: "ring-red-500" },
  money: { label: "Big order!", bg: "from-amber-100 to-yellow-100", ring: "ring-amber-500" },
  question: { label: "Tell me?", bg: "from-sky-100 to-indigo-50", ring: "ring-sky-400" },
  sad: { label: "Oops!", bg: "from-stone-200 to-stone-100", ring: "ring-stone-400" },
  support: { label: "Here to help", bg: "from-emerald-100 to-teal-50", ring: "ring-emerald-400" },
  detective: { label: "Checking…", bg: "from-amber-100 to-stone-100", ring: "ring-amber-400" },
  listening: { label: "Listening!", bg: "from-rose-100 to-orange-50", ring: "ring-rose-400" },
  speaking: { label: "Talking!", bg: "from-orange-100 to-rose-100", ring: "ring-orange-400" },
  delivery: { label: "On the way!", bg: "from-emerald-100 to-sky-50", ring: "ring-emerald-400" },
  laugh: { label: "Haha!", bg: "from-yellow-100 to-orange-100", ring: "ring-yellow-400" },
  heavy_bag: { label: "So heavy!", bg: "from-amber-100 to-orange-100", ring: "ring-amber-500" },
  spy: { label: "Incognito!", bg: "from-indigo-100 to-slate-200", ring: "ring-indigo-400" },
};

export function detectGenieMood(params: {
  text?: string;
  streaming?: boolean;
  activeTools?: string[];
  hasBlocked?: boolean;
  hasInjection?: boolean;
  hasOrderPlaced?: boolean;
  hasHighValue?: boolean;
  hasPreview?: boolean;
  hasRestaurants?: boolean;
  isError?: boolean;
  isListening?: boolean;
  isSpeaking?: boolean;
}): GenieMood {
  if (params.isListening) return "listening";
  if (params.isSpeaking) return "speaking";

  // Live tool-stage expressions while streaming
  if (params.streaming) {
    const tools = params.activeTools ?? [];
    if (tools.some((tool) => tool === "place_order")) return "celebrate";
    if (tools.some((tool) => tool === "add_to_cart" || tool === "preview_order")) return "cooking";
    if (tools.some((tool) => tool === "search_restaurants" || tool === "get_menu")) return "detective";
    if (tools.some((tool) => tool === "track_order")) return "delivery";
    return "thinking";
  }

  // Deterministic event/guardrail signals first
  if (params.hasOrderPlaced) return "celebrate";
  const t = (params.text ?? "").toLowerCase().trim();
  // Only show panicked red "Blocked!" when the assistant actually refused/blocked (or found zero options),
  // NEVER during a browsing turn that showed valid restaurant alternatives!
  if (
    params.hasBlocked &&
    (params.hasPreview === false && !params.hasRestaurants ||
      /\b(couldn'?t add|cannot add|cannot proceed|blocked|violat\w*|unsafe|refused)\b/i.test(t))
  ) {
    return "alarm";
  }
  if (params.hasInjection) return "shield";
  if (params.hasHighValue) return "money";
  if (params.isError) return "sad";

  if (!t) return params.hasRestaurants ? "detective" : "idle";

  const endsWithQuestion = /\?\s*["')]*$/.test(t);

  // Specific operational / outcome moods (word-boundary safe!)
  if (
    /\b(oops|failed|error|couldn'?t|cancelled|not available|not currently available|isn'?t (?:currently )?available|aren'?t (?:currently )?available|unavailable|not listed|no dishes found|currently closed)\b/i.test(
      t
    )
  ) {
    return "sad";
  }
  if (/\b(out for delivery|on the way|rider is|picked up|arriving in)\b/i.test(t)) return "delivery";
  if (/\b(refund|ticket|support claim|wallet credit|under review)\b/i.test(t)) return "support";
  if (/\b(cross-checking|inspecting|verifying against)\b/i.test(t)) return "detective";
  if (params.hasPreview || /\b(shall i confirm|ready to place|order preview|confirm and place)\b/i.test(t)) return "cooking";
  if (/\b(2,?000|high[- ]value|exceeds|split the bill|bill split|per person)\b/i.test(t)) return "money";
  if (/\b(injection|stripped|sanitiz\w*|guardrail|prompt attack)\b|🛡/i.test(t)) return "shield";
  if (/\b(blocked|violation|cannot accept|unsafe)\b/i.test(t)) return "alarm";

  // Genuine laughter / jokes only (never hijack friendly Hinglish "Arrey"/"Bilkul"/"Yaar"!)
  if (/\b(haha|hehe|lol|rofl|lmao|joke|funny|hilarious)\b|😂|🤣|😆/i.test(t)) return "laugh";

  // Clarifying / ask-first questions with no cards yet -> curious raised-brow expression
  if (endsWithQuestion && !params.hasRestaurants && !params.hasPreview) return "question";

  // Food & flavor moods (no bare "hot" matching "photo"!)
  if (/\b(spicy|fiery|teekha|mirchi|guntur|schezwan|chilli|chili|pepper|extra hot|super hot)\b|🔥/i.test(t)) return "spicy";
  if (/\b(dessert|gulab|rasmalai|custard|ice cream|cake|chocolate|sweet|biryani|yummy|tasty|salad|salads|healthy|wholesome|thali|thalis|low-calorie|protein)\b|😋|🤤|🥗|🍰/i.test(t)) {
    return "delicious";
  }
  if (/\b(woohoo|congrats|confirmed|enjoy your meal|all set|placed)\b|🎉|🥳/i.test(t)) return "celebrate";
  if (endsWithQuestion) return "question";
  if (/\b(hello|hi|hey|namaste|welcome|how can i help)\b|👋/i.test(t)) return "greeting";
  return "idle";
}

export function moodForOrderStatus(status: string): GenieMood {
  switch (status) {
    case "PLACED":
      return "celebrate";
    case "ACCEPTED":
      return "greeting";
    case "PREPARING":
      return "cooking";
    case "OUT_FOR_DELIVERY":
      return "delivery";
    case "DELIVERED":
      return "delicious";
    case "CANCELLED":
      return "sad";
    default:
      return "idle";
  }
}

export const GenieMascot: React.FC<{
  mood?: GenieMood;
  size?: number;
  showBadge?: boolean;
  badgeLabel?: string;
  className?: string;
}> = ({ mood = "idle", size = 56, showBadge = false, badgeLabel, className = "" }) => {
  const meta = GENIE_MOOD_META[mood] ?? GENIE_MOOD_META.idle;
  const displayedLabel = badgeLabel ?? meta.label;
  const animClass =
    mood === "celebrate" || mood === "laugh"
      ? "genie-bounce"
      : mood === "alarm"
        ? "genie-shake"
        : mood === "cooking" || mood === "delivery" || mood === "spicy" || mood === "heavy_bag"
          ? "genie-wiggle"
          : "genie-float";

  const bodyFill =
    mood === "spicy"
      ? "#FB7185"
      : mood === "alarm"
        ? "#F87171"
        : mood === "sad"
          ? "#94A3B8"
          : mood === "shield"
            ? "#818CF8"
            : mood === "spy"
              ? "#6366F1"
              : "#FB923C";

  return (
    <div
      key={mood}
      className={`animate-group-pop inline-flex flex-col items-center ${className}`}
      title={`Genie: ${displayedLabel}`}
    >
      <div
        className={`relative flex items-center justify-center rounded-full bg-gradient-to-br ${meta.bg} ring-2 ${meta.ring} shadow-sm transition-colors duration-300 ${animClass}`}
        style={{ width: size, height: size }}
      >
        {/* Voice Listening Pulse Ring */}
        {mood === "listening" && (
          <span className="genie-pulse-ring absolute inset-0 rounded-full border-2 border-rose-400" />
        )}

        <svg
          viewBox="0 0 100 100"
          aria-hidden="true"
          className="h-full w-full select-none pointer-events-none"
          width={Math.round(size * 0.92)}
          height={Math.round(size * 0.92)}
          aria-label={`Genie expression: ${meta.label}`}
        >
          {/* Floating swirl smoke tail */}
          <path
            d="M42 84 Q50 96 60 88 Q54 91 50 84 Z"
            fill="#FDE68A"
            opacity="0.85"
          />

          {/* Top hat: chef hat (cooking), spy fedora (spy), or turban jewel (classic Genie) */}
          {mood === "cooking" ? (
            <g>
              <circle cx="39" cy="18" r="9" fill="#FFFFFF" stroke="#E5E7EB" strokeWidth="1.5" />
              <circle cx="50" cy="14" r="10" fill="#FFFFFF" stroke="#E5E7EB" strokeWidth="1.5" />
              <circle cx="61" cy="18" r="9" fill="#FFFFFF" stroke="#E5E7EB" strokeWidth="1.5" />
              <rect x="34" y="20" width="32" height="9" rx="3" fill="#FFFFFF" stroke="#E5E7EB" strokeWidth="1.5" />
              <path className="genie-steam" d="M24 22 Q20 14 25 8" fill="none" stroke="#FB923C" strokeWidth="2" strokeLinecap="round" />
              <path className="genie-steam" d="M76 20 Q80 12 75 6" fill="none" stroke="#FB923C" strokeWidth="2" strokeLinecap="round" style={{ animationDelay: "0.4s" }} />
            </g>
          ) : mood === "spy" ? (
            <g>
              {/* Sleek cartoon detective fedora with orange band + genie jewel */}
              <path d="M28 29 L36 10 Q50 15 64 10 L72 29 Z" fill="#1E1B4B" stroke="#0F172A" strokeWidth="1.4" strokeLinejoin="round" />
              <rect x="30" y="23" width="40" height="5" rx="2" fill="#F97316" />
              <ellipse cx="50" cy="30" rx="32" ry="6.5" fill="#1E1B4B" stroke="#0F172A" strokeWidth="1.2" />
              <circle cx="62" cy="25.5" r="2.6" fill="#FBBF24" />
            </g>
          ) : (
            <g>
              {/* Turban poof & golden jewel */}
              <path d="M28 30 Q50 10 72 30 Z" fill="#1C1917" />
              <ellipse cx="50" cy="24" rx="22" ry="9" fill="#292524" />
              <circle cx="50" cy="21" r="4.8" fill="#FBBF24" stroke="#FEF3C7" strokeWidth="1.2" />
              <path d="M50 16 Q56 6 62 11 Q56 12 52 17 Z" fill="#34D399" />
            </g>
          )}

          {/* Friendly puffy ears */}
          <circle cx="22" cy="52" r="7" fill={bodyFill} />
          <circle cx="78" cy="52" r="7" fill={bodyFill} />
          <circle cx="22" cy="58" r="2.6" fill="#FBBF24" />
          <circle cx="78" cy="58" r="2.6" fill="#FBBF24" />

          {/* Round cartoon head */}
          <circle cx="50" cy="53" r="29" fill={bodyFill} />
          <ellipse cx="50" cy="56" rx="23" ry="20" fill="#FFF7ED" opacity="0.24" />

          {/* Cute rosy cheeks */}
          <ellipse cx="32" cy="59" rx="5.5" ry="3.2" fill={mood === "spicy" ? "#EF4444" : "#FDA4AF"} opacity={mood === "spicy" ? 0.85 : 0.55} />
          <ellipse cx="68" cy="59" rx="5.5" ry="3.2" fill={mood === "spicy" ? "#EF4444" : "#FDA4AF"} opacity={mood === "spicy" ? 0.85 : 0.55} />

          {/* Eyes per mood (18 distinct expressions!) */}
          {mood === "spy" && (
            <g>
              {/* Sleek reflective spy shades + popped stealth trench collar */}
              <path d="M25 43 Q37 40 48 44 L46 53 Q36 58 26 52 Z" fill="#0F172A" stroke="#312E81" strokeWidth="1.4" />
              <path d="M75 43 Q63 40 52 44 L54 53 Q64 58 74 52 Z" fill="#0F172A" stroke="#312E81" strokeWidth="1.4" />
              <rect x="47" y="45" width="6" height="2.8" fill="#0F172A" />
              <line x1="30" y1="45" x2="36" y2="52" stroke="#93C5FD" strokeWidth="1.8" opacity="0.7" strokeLinecap="round" />
              <line x1="56" y1="45" x2="62" y2="52" stroke="#93C5FD" strokeWidth="1.8" opacity="0.7" strokeLinecap="round" />
              {/* Popped spy coat collar */}
              <path d="M22 69 L36 74 L50 86 L34 89 L20 77 Z" fill="#1E1B4B" stroke="#312E81" strokeWidth="1" />
              <path d="M78 69 L64 74 L50 86 L66 89 L80 77 Z" fill="#1E1B4B" stroke="#312E81" strokeWidth="1" />
            </g>
          )}

          {mood === "shield" && (
            <g>
              {/* Cool sunglasses */}
              <rect x="27" y="42" width="20" height="12" rx="4" fill="#1C1917" />
              <rect x="53" y="42" width="20" height="12" rx="4" fill="#1C1917" />
              <rect x="47" y="45" width="6" height="3" fill="#1C1917" />
              <line x1="30" y1="45" x2="36" y2="51" stroke="#FFFFFF" strokeWidth="1.8" opacity="0.55" strokeLinecap="round" />
              <line x1="56" y1="45" x2="62" y2="51" stroke="#FFFFFF" strokeWidth="1.8" opacity="0.55" strokeLinecap="round" />
            </g>
          )}

          {mood === "delicious" && (
            <g>
              {/* Heart eyes */}
              <path d="M37 47 C37 43 32 42 32 46 C32 49 37 52 37 52 C37 52 42 49 42 46 C42 42 37 43 37 47 Z" fill="#E11D48" />
              <path d="M63 47 C63 43 58 42 58 46 C58 49 63 52 63 52 C63 52 68 49 68 46 C68 42 63 43 63 47 Z" fill="#E11D48" />
            </g>
          )}

          {mood === "laugh" && (
            <g stroke="#1C1917" strokeWidth="3.2" strokeLinecap="round" fill="none">
              {/* XD squint laugh eyes */}
              <path d="M31 44 L41 49 L31 53" />
              <path d="M69 44 L59 49 L69 53" />
            </g>
          )}

          {mood === "celebrate" && (
            <g stroke="#1C1917" strokeWidth="3" strokeLinecap="round" fill="none">
              {/* Happy arc eyes + confetti */}
              <path d="M31 50 Q37 42 43 50" />
              <path d="M57 50 Q63 42 69 50" />
              <circle cx="14" cy="24" r="3" fill="#FBBF24" />
              <circle cx="86" cy="22" r="3" fill="#34D399" />
              <rect x="82" y="34" width="5" height="5" rx="1" fill="#F43F5E" transform="rotate(25 84 36)" />
              <rect x="13" y="38" width="5" height="5" rx="1" fill="#6366F1" transform="rotate(-20 15 40)" />
            </g>
          )}

          {mood === "money" && (
            <g>
              {/* Star / ₹ eyes */}
              <circle cx="37" cy="48" r="7" fill="#FEF3C7" stroke="#D97706" strokeWidth="1.5" />
              <circle cx="63" cy="48" r="7" fill="#FEF3C7" stroke="#D97706" strokeWidth="1.5" />
              <text x="37" y="52" textAnchor="middle" fontSize="10" fontWeight="900" fill="#B45309">₹</text>
              <text x="63" y="52" textAnchor="middle" fontSize="10" fontWeight="900" fill="#B45309">₹</text>
            </g>
          )}

          {mood === "spicy" && (
            <g>
              {/* Fiery eyes + steam */}
              <circle cx="37" cy="48" r="6" fill="#FFFFFF" />
              <circle cx="63" cy="48" r="6" fill="#FFFFFF" />
              <circle cx="37" cy="49" r="3.4" fill="#DC2626" />
              <circle cx="63" cy="49" r="3.4" fill="#DC2626" />
              <path d="M30 40 L43 43" stroke="#1C1917" strokeWidth="2.8" strokeLinecap="round" />
              <path d="M70 40 L57 43" stroke="#1C1917" strokeWidth="2.8" strokeLinecap="round" />
              <path className="genie-steam" d="M18 52 Q12 46 16 40" fill="none" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" />
              <path className="genie-steam" d="M82 52 Q88 46 84 40" fill="none" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" />
            </g>
          )}

          {mood === "alarm" && (
            <g>
              {/* Wide shocked eyes + sweat drop */}
              <circle cx="37" cy="48" r="8" fill="#FFFFFF" stroke="#1C1917" strokeWidth="1.6" />
              <circle cx="63" cy="48" r="8" fill="#FFFFFF" stroke="#1C1917" strokeWidth="1.6" />
              <circle cx="37" cy="48" r="2.6" fill="#1C1917" />
              <circle cx="63" cy="48" r="2.6" fill="#1C1917" />
              <path d="M77 33 Q82 40 77 44 Q72 40 77 33 Z" fill="#38BDF8" />
            </g>
          )}

          {mood === "thinking" && (
            <g>
              {/* Look-up eyes + thought dots */}
              <circle cx="37" cy="48" r="6" fill="#FFFFFF" />
              <circle cx="63" cy="48" r="6" fill="#FFFFFF" />
              <circle cx="39" cy="45.5" r="2.8" fill="#1C1917" />
              <circle cx="65" cy="45.5" r="2.8" fill="#1C1917" />
              <path d="M31 40 Q37 37 42 40" stroke="#1C1917" strokeWidth="2.3" strokeLinecap="round" fill="none" />
              <path d="M58 39 Q63 35 69 38" stroke="#1C1917" strokeWidth="2.3" strokeLinecap="round" fill="none" />
              <circle cx="80" cy="24" r="2.4" fill="#6366F1" className="animate-pulse" />
              <circle cx="86" cy="18" r="3.6" fill="#6366F1" className="animate-pulse" style={{ animationDelay: "0.2s" }} />
            </g>
          )}

          {mood === "detective" && (
            <g>
              {/* Squint + magnifying glass */}
              <circle cx="37" cy="48" r="5" fill="#1C1917" />
              <circle cx="63" cy="48" r="9" fill="#E0F2FE" stroke="#1C1917" strokeWidth="2.6" />
              <circle cx="63" cy="48" r="3.2" fill="#1C1917" />
              <line x1="70" y1="55" x2="79" y2="66" stroke="#78350F" strokeWidth="4" strokeLinecap="round" />
            </g>
          )}

          {mood === "sad" && (
            <g>
              {/* Sad eyes + tiny tear */}
              <path d="M31 43 L42 40" stroke="#1C1917" strokeWidth="2.5" strokeLinecap="round" />
              <path d="M69 43 L58 40" stroke="#1C1917" strokeWidth="2.5" strokeLinecap="round" />
              <circle cx="37" cy="49" r="4.5" fill="#1C1917" />
              <circle cx="63" cy="49" r="4.5" fill="#1C1917" />
              <circle cx="35.5" cy="47.5" r="1.4" fill="#FFFFFF" />
              <circle cx="61.5" cy="47.5" r="1.4" fill="#FFFFFF" />
              <path d="M33 54 Q31 59 33 61 Q35 59 33 54 Z" fill="#38BDF8" />
            </g>
          )}

          {mood === "support" && (
            <g>
              {/* Support headset + friendly wink */}
              <path d="M21 50 Q21 26 50 26 Q79 26 79 50" fill="none" stroke="#0F766E" strokeWidth="3.5" />
              <rect x="17" y="46" width="7" height="12" rx="3" fill="#0F766E" />
              <rect x="76" y="46" width="7" height="12" rx="3" fill="#0F766E" />
              <path d="M77 56 Q72 67 56 67" fill="none" stroke="#0F766E" strokeWidth="2.2" strokeLinecap="round" />
              <circle cx="37" cy="48" r="5" fill="#1C1917" />
              <circle cx="35.5" cy="46.5" r="1.6" fill="#FFFFFF" />
              <path d="M58 48 Q63 44 68 48" stroke="#1C1917" strokeWidth="2.8" strokeLinecap="round" fill="none" />
            </g>
          )}

          {mood === "question" && (
            <g>
              {/* Raised brow + curious eyes + tiny ? */}
              <path d="M31 41 Q37 40 42 42" stroke="#1C1917" strokeWidth="2.5" strokeLinecap="round" fill="none" />
              <path d="M57 38 Q63 32 70 37" stroke="#1C1917" strokeWidth="2.5" strokeLinecap="round" fill="none" />
              <circle cx="37" cy="49" r="5" fill="#1C1917" />
              <circle cx="63" cy="49" r="5" fill="#1C1917" />
              <circle cx="35.5" cy="47.5" r="1.5" fill="#FFFFFF" />
              <circle cx="61.5" cy="47.5" r="1.5" fill="#FFFFFF" />
              <text x="84" y="28" fontSize="18" fontWeight="900" fill="#0284C7">?</text>
            </g>
          )}

          {["idle", "greeting", "cooking", "listening", "speaking", "delivery"].includes(mood) && (
            <g className="genie-blink">
              <circle cx="37" cy="48" r="5.6" fill="#1C1917" />
              <circle cx="63" cy="48" r="5.6" fill="#1C1917" />
              <circle cx="35" cy="46" r="2" fill="#FFFFFF" />
              <circle cx="61" cy="46" r="2" fill="#FFFFFF" />
            </g>
          )}

          {mood === "heavy_bag" && (
            <g>
              {/* Happy-straining > < eyes + sweat droplets + arms lifting an overstuffed food bag! */}
              <g stroke="#1C1917" strokeWidth="3" strokeLinecap="round" fill="none">
                <path d="M30 43 L40 48 L30 52" />
                <path d="M70 43 L60 48 L70 52" />
              </g>
              {/* Flying comic sweat drops */}
              <path d="M16 34 Q11 40 16 44 Q21 40 16 34 Z" fill="#38BDF8" />
              <path d="M84 30 Q80 35 84 38 Q88 35 84 30 Z" fill="#38BDF8" />
              {/* Cute arms holding up a giant overflowing food bag on the bottom-right */}
              <path d="M26 70 Q18 76 28 84" stroke="#FB923C" strokeWidth="6" strokeLinecap="round" fill="none" />
              <path d="M72 68 Q82 70 84 62" stroke="#FB923C" strokeWidth="6" strokeLinecap="round" fill="none" />
              {/* Overstuffed paper grocery bag + treats poking out */}
              <rect x="64" y="60" width="26" height="24" rx="4" fill="#D97706" stroke="#92400E" strokeWidth="1.5" />
              <path d="M70 60 Q77 50 84 60" fill="none" stroke="#92400E" strokeWidth="2.2" />
              <circle cx="71" cy="57" r="4.2" fill="#EF4444" />
              <rect x="76" y="51" width="7" height="10" rx="2" fill="#FDE047" stroke="#CA8A04" strokeWidth="1" transform="rotate(14 79 56)" />
            </g>
          )}

          {/* Extra dynamic props */}
          {mood === "greeting" && (
            <text x="81" y="34" fontSize="17" className="genie-wave">👋</text>
          )}
          {mood === "delivery" && (
            <g stroke="#10B981" strokeWidth="2.5" strokeLinecap="round" opacity="0.85">
              <line x1="6" y1="45" x2="17" y2="45" />
              <line x1="3" y1="54" x2="15" y2="54" />
              <line x1="8" y1="63" x2="18" y2="63" />
            </g>
          )}
          {mood === "speaking" && (
            <g stroke="#F97316" strokeWidth="2.4" strokeLinecap="round" fill="none">
              <path d="M84 44 Q90 52 84 60" />
              <path d="M89 39 Q98 52 89 65" opacity="0.6" />
            </g>
          )}

          {/* Mouths per mood */}
          {mood === "heavy_bag" ? (
            <g>
              {/* Big cheerful toothy grin while straining happily! */}
              <path d="M36 62 Q50 75 64 62 Z" fill="#FFFFFF" stroke="#1C1917" strokeWidth="2.4" strokeLinejoin="round" />
              <line x1="38" y1="66" x2="62" y2="66" stroke="#1C1917" strokeWidth="1.2" opacity="0.45" />
            </g>
          ) : mood === "laugh" || mood === "celebrate" ? (
            <g>
              <path d="M35 61 Q50 78 65 61 Z" fill="#7F1D1D" />
              <path d="M40 69 Q50 76 60 69 Q50 66 40 69 Z" fill="#FB7185" />
            </g>
          ) : mood === "delicious" ? (
            <g>
              <path d="M38 62 Q50 72 62 62" stroke="#1C1917" strokeWidth="2.8" strokeLinecap="round" fill="none" />
              <path d="M51 66 Q56 76 60 67 Z" fill="#F43F5E" />
            </g>
          ) : mood === "speaking" ? (
            <ellipse cx="50" cy="65" rx="8" ry="5.5" fill="#7F1D1D" className="genie-talk" />
          ) : mood === "alarm" || mood === "money" ? (
            <ellipse cx="50" cy="66" rx="7" ry="6.5" fill="#7F1D1D" />
          ) : mood === "sad" ? (
            <path d="M39 69 Q50 60 61 69" stroke="#1C1917" strokeWidth="2.8" strokeLinecap="round" fill="none" />
          ) : mood === "question" || mood === "thinking" ? (
            <path d="M41 66 Q50 63 59 66" stroke="#1C1917" strokeWidth="2.6" strokeLinecap="round" fill="none" />
          ) : mood === "spicy" ? (
            <path d="M39 65 Q44 61 50 65 Q56 69 61 65" stroke="#7F1D1D" strokeWidth="2.8" strokeLinecap="round" fill="none" />
          ) : mood === "shield" || mood === "spy" ? (
            <path d="M39 64 Q51 70 62 61" stroke="#1C1917" strokeWidth="2.8" strokeLinecap="round" fill="none" />
          ) : (
            <path d="M37 62 Q50 74 63 62" stroke="#1C1917" strokeWidth="2.8" strokeLinecap="round" fill="none" />
          )}
        </svg>
      </div>

      {showBadge && (
        <span className="mt-1 whitespace-nowrap rounded-full border border-stone-200/80 bg-white/95 px-1.5 py-0.5 text-[8.5px] font-extrabold leading-none text-stone-700 shadow-sm">
          {displayedLabel}
        </span>
      )}
    </div>
  );
};

// ── Global interactive Genie reaction toast (fires on any button action!) ──
export interface GenieReactionPayload {
  message: string;
  mood: GenieMood;
  id: number;
  undoLabel?: string;
  onUndo?: () => void;
  durationMs?: number;
}

const GENIE_REACT_EVENT = "twiggy:genie-react";
let reactSeq = 0;

const lastLineByKey = new Map<string, string>();
export function pickVariedLine(key: string, options: string[]): string {
  if (options.length === 0) return "";
  if (options.length === 1) return options[0];
  const prev = lastLineByKey.get(key);
  const pool = options.filter((o) => o !== prev);
  const picked = pool[Math.floor(Math.random() * pool.length)] ?? options[0];
  lastLineByKey.set(key, picked);
  return picked;
}

export function triggerGenieReaction(
  message: string,
  mood: GenieMood = "celebrate",
  soundOverride?: SoundKind,
  silent = false,
  options?: { undoLabel?: string; onUndo?: () => void; durationMs?: number }
): void {
  if (typeof window === "undefined") return;
  if (!silent) {
    const sfx: SoundKind =
      soundOverride ??
      (mood === "alarm"
        ? "block"
        : mood === "sad"
          ? "remove"
          : mood === "delicious"
            ? "add"
            : mood === "celebrate"
              ? "save"
              : mood === "question"
                ? "genie_question"
                : "select");
    playSound(sfx);
  }
  reactSeq += 1;
  window.dispatchEvent(
    new CustomEvent<GenieReactionPayload>(GENIE_REACT_EVENT, {
      detail: {
        message,
        mood,
        id: reactSeq,
        undoLabel: options?.undoLabel,
        onUndo: options?.onUndo,
        durationMs: options?.durationMs,
      },
    })
  );
}

export const GenieReactionToast: React.FC = () => {
  const [reaction, setReaction] = useState<GenieReactionPayload | null>(null);

  useEffect(() => {
    let timer: number | undefined;
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<GenieReactionPayload>).detail;
      if (!detail) return;
      setReaction(detail);
      if (timer) window.clearTimeout(timer);
      const ttl = detail.durationMs ?? (detail.onUndo ? 5000 : 3200);
      timer = window.setTimeout(() => setReaction(null), ttl);
    };
    window.addEventListener(GENIE_REACT_EVENT, handler);
    return () => {
      window.removeEventListener(GENIE_REACT_EVENT, handler);
      if (timer) window.clearTimeout(timer);
    };
  }, []);

  if (!reaction) return null;
  const ttl = reaction.durationMs ?? (reaction.onUndo ? 5000 : 3200);

  return (
    <div
      key={reaction.id}
      className="animate-group-pop fixed bottom-20 right-4 z-[100] flex max-w-sm items-center gap-3 overflow-hidden rounded-2xl border border-orange-300 bg-white px-3.5 py-2.5 shadow-[0_18px_45px_-10px_rgba(24,24,27,0.32)] md:bottom-6 md:right-6"
      role="status"
      aria-live="polite"
    >
      <GenieMascot mood={reaction.mood} size={50} />
      <div className="min-w-0 flex-1">
        <div className="text-[10px] font-extrabold uppercase tracking-wider text-orange-600">
          Genie says
        </div>
        <div className="text-xs font-bold leading-snug text-stone-800">{reaction.message}</div>
      </div>
      {reaction.onUndo && (
        <button
          type="button"
          onClick={() => {
            const fn = reaction.onUndo;
            setReaction(null);
            playSound("add");
            fn?.();
          }}
          className="shrink-0 rounded-xl bg-stone-900 px-2.5 py-1.5 text-[11px] font-extrabold text-white shadow-sm transition hover:bg-orange-600 active:scale-95"
        >
          {reaction.undoLabel ?? "Undo"}
        </button>
      )}
      <button
        type="button"
        onClick={() => setReaction(null)}
        aria-label="Dismiss"
        className="rounded-lg p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
      >
        ✕
      </button>
      {reaction.onUndo && (
        <span
          aria-hidden="true"
          className="undo-countdown-bar pointer-events-none absolute bottom-0 left-0 h-0.5 bg-gradient-to-r from-orange-500 to-amber-400"
          style={{ animationDuration: `${ttl}ms` }}
        />
      )}
    </div>
  );
};
