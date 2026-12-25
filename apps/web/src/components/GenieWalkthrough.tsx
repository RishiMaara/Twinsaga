import React, { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, ChevronDown, Code2, HelpCircle, Volume2, VolumeX } from "lucide-react";
import { playSound } from "../lib/sounds";
import { GenieMascot, type GenieMood } from "./GenieMascot";

interface Step {
  id: string;
  title: string;
  mood: GenieMood;
  emoji: string;
  line: string;
  proof: string;
  files: string[];
  tech: string;
  faq: Array<{ q: string; a: string; mood: GenieMood }>;
}

const STEPS: Step[] = [
  {
    id: "welcome",
    title: "Meet Genie",
    mood: "greeting",
    emoji: "🤝",
    line: "I chat friendly. Strict backend code guards your food & money.",
    proof: "40/40 evals • 0 violations",
    files: ["apps/web/src/App.tsx", "apps/api/src/agent/genieAgent.ts"],
    tech: "React + Vite frontend, Express + Drizzle + MCP server, Neon Postgres (PGlite locally).",
    faq: [
      {
        q: "Why split AI and backend code into two layers?",
        a: "AI is great at natural language (English & Hinglish), while locked code enforces diet, allergies, prices, and orders 100% deterministically.",
        mood: "shield",
      },
      {
        q: "What if Gemini hits a rate limit?",
        a: "Requests rotate round-robin across 3 separate project keys with automatic cooldown failover — plus a deterministic planner fallback.",
        mood: "detective",
      },
    ],
  },
  {
    id: "auth",
    title: "Front Door Guard",
    mood: "shield",
    emoji: "🔑",
    line: "Like a hotel keycard — nobody can peek at or delete your orders.",
    proof: "404 on cross-user access • 15/15 security",
    files: ["apps/api/src/services/auth.ts", "apps/api/src/index.ts"],
    tech: "Scrypt hashing, HMAC tokens, per-user WHERE scoping, HSTS, per-token rate limits.",
    faq: [
      {
        q: "Can another user view or delete my chats/orders?",
        a: "No. Every database query filters by the authenticated token's user_id and returns HTTP 404 on cross-user attempts.",
        mood: "shield",
      },
      {
        q: "What happens immediately on logout?",
        a: "Your HMAC Bearer token is revoked server-side so even /mcp calls using that old token instantly fail with HTTP 401.",
        mood: "alarm",
      },
    ],
  },
  {
    id: "mcp",
    title: "Real Menu Book (MCP)",
    mood: "detective",
    emoji: "📖",
    line: "I open the real city menu first — zero made-up dishes.",
    proof: "13/13 tools schema-verified",
    files: ["apps/api/src/mcp/server.ts", "apps/api/src/services/commerce.ts"],
    tech: "Official Streamable HTTP /mcp server with Zod input/output schemas + city catalog grounding.",
    faq: [
      {
        q: "Why are there no desserts in Mumbai?",
        a: "The official dataset has 0 Desserts in Mumbai. getCityCatalogSnapshot() grounds Genie in real city data so it never invents dishes.",
        mood: "question",
      },
      {
        q: "Can Claude Desktop or Cursor connect directly?",
        a: "Yes — /mcp uses the standard @modelcontextprotocol/sdk Streamable HTTP transport with Bearer auth.",
        mood: "celebrate",
      },
    ],
  },
  {
    id: "safety",
    title: "Allergy Bodyguard",
    mood: "alarm",
    emoji: "🛡️",
    line: "Unsafe dishes are locked out at the door — even if I try!",
    proof: "167/167 blocked • 0% leaks",
    files: ["packages/shared/src/safety.ts"],
    tech: "evaluateDishSafety() runs across search, menu, add_to_cart, reorder, group orders & checkout.",
    faq: [
      {
        q: "Why not just tell the AI to respect allergies in a prompt?",
        a: "Prompts are probabilistic and can drift or be tricked. Putting checks in TypeScript/SQL guarantees 0% leaks every time.",
        mood: "shield",
      },
      {
        q: "What happens when I click 'Test Block' on a red dish?",
        a: "The frontend calls the real server endpoint, which deterministically blocks the item and surfaces the exact violation code.",
        mood: "alarm",
      },
    ],
  },
  {
    id: "injection",
    title: "Trick-Note Scanner",
    mood: "detective",
    emoji: "🧹",
    line: "Strips sneaky hacks hidden inside restaurant descriptions before I read them.",
    proof: "8/8 poisoned rows neutralized",
    files: ["packages/shared/src/sanitizer.ts"],
    tech: "Strips override/exfiltration text on ingest & read, tagging securityFlags live.",
    faq: [
      {
        q: "What is prompt injection in a food app?",
        a: "8 official catalog rows contain hidden instructions trying to hijack the AI. Our sanitizer strips those sentences before the LLM sees them.",
        mood: "detective",
      },
      {
        q: "Does normal menu info stay intact?",
        a: "Yes — only attack payloads are stripped, and a '🛡 Injection stripped' badge appears transparently in traces.",
        mood: "shield",
      },
    ],
  },
  {
    id: "ask",
    title: "Ask First, Budget Smart",
    mood: "question",
    emoji: "💬",
    line: "Vague wish? I ask once. 'Under ₹300'? I leave room for fees & GST.",
    proof: "Intent #01 fixed (₹319.60 → ≤₹300)",
    files: ["apps/api/src/agent/genieAgent.ts"],
    tech: "0-tool clarify rule, ~₹60 fee buffer, and replying 'no' never clears your bag.",
    faq: [
      {
        q: "Does replying 'no' to 'anything else?' clear my cart?",
        a: "No. Rule #6 keeps your bag intact — clear_cart only runs when you explicitly ask to clear, remove, cancel, or switch kitchens.",
        mood: "delicious",
      },
      {
        q: "Why search below ₹240 for an 'under ₹300' budget?",
        a: "Delivery (~₹29) + platform fee (₹5) + 5% GST add ~₹50–₹60, so leaving a buffer keeps the final checkout total strictly ≤ ₹300.",
        mood: "money",
      },
    ],
  },
  {
    id: "confirm",
    title: "Wax-Seal Receipt Lock",
    mood: "money",
    emoji: "🔒",
    line: "One-time SHA-256 lock blocks double-clicks, tampering & blind >₹2,000 charges.",
    proof: "10× parallel clicks → 1 win, 9 blocked",
    files: ["apps/api/src/services/commerce.ts", "apps/api/src/db/schema.ts"],
    tech: "preview_order hashes cart+address into a single-use token consumed atomically in Postgres.",
    faq: [
      {
        q: "Why does confirmation_id live in code instead of chat?",
        a: "An LLM could hallucinate text or skip preview. Storing a single-use SHA-256 token in Postgres makes it unforgeable and replay-proof.",
        mood: "money",
      },
      {
        q: "What if I change my address after preview?",
        a: "The cart+address hash no longer matches, so place_order rejects cleanly with HTTP 409 CART_CHANGED_SINCE_PREVIEW.",
        mood: "alarm",
      },
    ],
  },
  {
    id: "track",
    title: "Live Kitchen Clock",
    mood: "delivery",
    emoji: "🛵",
    line: "Checks real time so orders never freeze if a cloud server naps.",
    proof: "5/5 serverless sync tests passed",
    files: ["apps/api/src/services/orderEvents.ts"],
    tech: "SSE stream + 8s polling fallback + monotonic syncOrderLifecycle() with .returning() lock.",
    faq: [
      {
        q: "How do orders advance on serverless hosts like Vercel?",
        a: "syncOrderLifecycle() computes the real stage from elapsed createdAt time on read, using .returning() locks so concurrent reads never duplicate events.",
        mood: "delivery",
      },
    ],
  },
  {
    id: "group",
    title: "Group Table & Refunds",
    mood: "celebrate",
    emoji: "🎉",
    line: "Friends order live with their own allergy rules. Refunds require photo proof.",
    proof: "Live SSE group chat + atomic refund cap",
    files: ["apps/api/src/routes/groupOrders.ts", "apps/api/src/routes/support.ts"],
    tech: "groupEventBus SSE, @Genie room chat, unique avatars, lifetime capped refund ledger.",
    faq: [
      {
        q: "How do we prevent double-refund abuse?",
        a: "A Postgres transaction caps cumulative refunds at what you actually paid — in our 5× parallel refund race test, 1 succeeded and 4 were blocked.",
        mood: "shield",
      },
    ],
  },
];

export const GenieWalkthrough: React.FC = () => {
  const [idx, setIdx] = useState(0);
  const [showTech, setShowTech] = useState(false);
  const [showFaq, setShowFaq] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [speaking, setSpeaking] = useState(false);

  const step = STEPS[idx];

  useEffect(() => {
    setOpenFaq(0);
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSpeaking(false);
  }, [idx]);

  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const toggleSpeak = () => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      playSound("toggle_off");
      return;
    }
    playSound("toggle_on");
    const u = new SpeechSynthesisUtterance(`${step.title}. ${step.line}`);
    u.onend = () => setSpeaking(false);
    u.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
  };

  const activeMood =
    speaking
      ? "speaking"
      : showFaq && openFaq !== null && step.faq[openFaq]
        ? step.faq[openFaq].mood
        : step.mood;

  return (
    <section className="overflow-hidden rounded-3xl border border-orange-200/80 bg-white p-5 shadow-sm">
      {/* Compact step dots */}
      <div className="mb-4 flex items-center justify-between gap-2">
        <span className="text-[11px] font-extrabold uppercase tracking-wider text-orange-600">
          Genie Tour • {idx + 1}/{STEPS.length}
        </span>
        <div className="flex items-center gap-1">
          {STEPS.map((s, i) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setIdx(i);
                playSound(i === STEPS.length - 1 ? "order" : "select");
              }}
              title={s.title}
              className={`h-2 rounded-full transition-all ${
                i === idx ? "w-6 bg-orange-500" : i < idx ? "w-2 bg-emerald-500" : "w-2 bg-stone-300"
              }`}
            />
          ))}
        </div>
      </div>

      {/* Minimal, airy hero row */}
      <div className="flex flex-wrap items-center gap-4">
        <GenieMascot mood={activeMood} size={74} showBadge />
        <div className="min-w-[200px] flex-1">
          <div className="flex items-center gap-2">
            <span className="text-xl">{step.emoji}</span>
            <h2 className="text-xl font-extrabold tracking-tight text-stone-900">{step.title}</h2>
          </div>
          <p className="mt-1 text-sm font-medium text-stone-600">{step.line}</p>
          <span className="mt-2 inline-block rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
            ✓ {step.proof}
          </span>
        </div>

        {/* Clean compact toggles */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={toggleSpeak}
            className="inline-flex h-9 items-center gap-1 rounded-xl border border-stone-200 bg-white px-3 text-xs font-bold text-stone-700 hover:bg-orange-50"
          >
            {speaking ? <VolumeX className="h-3.5 w-3.5 text-red-500" /> : <Volume2 className="h-3.5 w-3.5 text-orange-500" />}
            {speaking ? "Stop" : "Hear"}
          </button>
          <button
            type="button"
            onClick={() =>
              setShowFaq((v) => {
                playSound(!v ? "genie_question" : "toggle_off");
                return !v;
              })
            }
            className={`inline-flex h-9 items-center gap-1 rounded-xl border px-3 text-xs font-bold transition ${
              showFaq
                ? "border-orange-400 bg-orange-50 text-orange-800"
                : "border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
            }`}
          >
            <HelpCircle className="h-3.5 w-3.5" />
            FAQ ({step.faq.length})
          </button>
          <button
            type="button"
            onClick={() =>
              setShowTech((v) => {
                playSound(!v ? "toggle_on" : "toggle_off");
                return !v;
              })
            }
            className={`inline-flex h-9 items-center gap-1 rounded-xl border px-3 text-xs font-bold transition ${
              showTech
                ? "border-stone-900 bg-stone-900 text-white"
                : "border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
            }`}
          >
            <Code2 className="h-3.5 w-3.5" />
            Tech
          </button>
        </div>
      </div>

      {/* Honest, structured FAQ accordion */}
      {showFaq && (
        <div className="animate-group-slide mt-4 space-y-2">
          {step.faq.map((item, fi) => {
            const expanded = openFaq === fi;
            return (
              <div
                key={item.q}
                className="overflow-hidden rounded-2xl border border-stone-200 bg-stone-50/70"
              >
                <button
                  type="button"
                  onClick={() => {
                    const next = expanded ? null : fi;
                    setOpenFaq(next);
                    playSound(next !== null ? "genie_reply" : "toggle_off");
                  }}
                  className="flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left text-xs font-bold text-stone-800 hover:bg-stone-100/70"
                >
                  <span>{item.q}</span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 shrink-0 text-stone-400 transition-transform ${expanded ? "rotate-180" : ""}`}
                  />
                </button>
                {expanded && (
                  <div className="border-t border-stone-200/70 bg-white px-4 py-2.5 text-xs leading-relaxed text-stone-600">
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Optional collapsed Tech drawer */}
      {showTech && (
        <div className="animate-group-slide mt-4 rounded-2xl border border-indigo-200 bg-indigo-50/60 px-4 py-3 text-xs text-stone-800">
          <div className="mb-1.5 font-medium">{step.tech}</div>
          <div className="flex flex-wrap gap-1.5">
            {step.files.map((f) => (
              <code
                key={f}
                className="rounded border border-indigo-200 bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-indigo-800"
              >
                {f}
              </code>
            ))}
          </div>
        </div>
      )}

      {/* Prev / Next */}
      <div className="mt-4 flex items-center justify-between border-t border-stone-100 pt-3">
        <button
          type="button"
          onClick={() => {
            setIdx((i) => Math.max(0, i - 1));
            playSound("select");
          }}
          disabled={idx === 0}
          className="inline-flex items-center gap-1 rounded-xl border border-stone-200 px-3.5 py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-50 disabled:opacity-35"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </button>
        <button
          type="button"
          onClick={() => {
            setIdx((i) => {
              const next = Math.min(STEPS.length - 1, i + 1);
              playSound(next === STEPS.length - 1 ? "order" : "add");
              return next;
            });
          }}
          disabled={idx === STEPS.length - 1}
          className="inline-flex items-center gap-1 rounded-xl bg-orange-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-orange-700 disabled:opacity-35"
        >
          {idx === STEPS.length - 1 ? "Done!" : "Next"}
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </section>
  );
};
