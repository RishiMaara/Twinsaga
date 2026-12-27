import React, { useEffect, useRef, useState } from "react";
import { ChevronDown, Play, Sparkles, Square, Volume2, VolumeX } from "lucide-react";

export type VoiceToneId = "warm" | "crisp" | "calm" | "hinglish";

export interface VoicePrefs {
  enabled: boolean;
  tone: VoiceToneId;
  voiceURI: string;
}

export const VOICE_TONES: Record<
  VoiceToneId,
  { label: string; desc: string; rate: number; pitch: number; preferLang: string; sample: string }
> = {
  warm: {
    label: "Warm",
    desc: "Friendly, natural assistant",
    rate: 1.0,
    pitch: 1.08,
    preferLang: "en-IN",
    sample: "Hey there! Your masala dosa is verified peanut-free and arrives in 24 minutes.",
  },
  crisp: {
    label: "Crisp",
    desc: "Fast & concise updates",
    rate: 1.2,
    pitch: 1.0,
    preferLang: "en-IN",
    sample: "Cart preview ready. Total 244 rupees. Reply yes to confirm.",
  },
  calm: {
    label: "Calm",
    desc: "Relaxed, slower pace",
    rate: 0.9,
    pitch: 0.94,
    preferLang: "en-GB",
    sample: "No rush at all. Your cart is saved safely whenever you are ready to order.",
  },
  hinglish: {
    label: "Hinglish",
    desc: "Indian English / Hindi feel",
    rate: 1.03,
    pitch: 1.05,
    preferLang: "hi-IN",
    sample: "Arre wah! Aapka spicy veg order under 300 ready hai. Confirm karu?",
  },
};

const STORAGE_KEY = "twiggy_voice_prefs_v1";

export function loadVoicePrefs(): VoicePrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<VoicePrefs>;
      const tone: VoiceToneId =
        p.tone && p.tone in VOICE_TONES ? (p.tone as VoiceToneId) : "warm";
      return {
        enabled: Boolean(p.enabled),
        tone,
        voiceURI: typeof p.voiceURI === "string" ? p.voiceURI : "",
      };
    }
  } catch {
    // ignore storage errors
  }
  return { enabled: false, tone: "warm", voiceURI: "" };
}

export function saveVoicePrefs(prefs: VoicePrefs): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

export function useBrowserVoices(): SpeechSynthesisVoice[] {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const load = () => {
      const all = window.speechSynthesis.getVoices();
      const sorted = [...all].sort((a, b) => {
        const rank = (v: SpeechSynthesisVoice) => {
          const l = v.lang.toLowerCase();
          if (l.startsWith("en-in")) return 0;
          if (l.startsWith("hi-in") || l.startsWith("hi")) return 1;
          if (l.startsWith("en-gb")) return 2;
          if (l.startsWith("en-us")) return 3;
          if (l.startsWith("en")) return 4;
          return 5;
        };
        return rank(a) - rank(b) || a.name.localeCompare(b.name);
      });
      setVoices(sorted);
    };
    load();
    window.speechSynthesis.addEventListener?.("voiceschanged", load);
    return () => {
      window.speechSynthesis.removeEventListener?.("voiceschanged", load);
    };
  }, []);

  return voices;
}

export function pickVoiceForPrefs(
  voices: SpeechSynthesisVoice[],
  prefs: VoicePrefs
): SpeechSynthesisVoice | null {
  if (voices.length === 0) return null;
  if (prefs.voiceURI) {
    const exact = voices.find((v) => v.voiceURI === prefs.voiceURI);
    if (exact) return exact;
  }
  const targetLang = VOICE_TONES[prefs.tone].preferLang.toLowerCase();
  return (
    voices.find((v) => v.lang.toLowerCase() === targetLang) ??
    voices.find((v) => v.lang.toLowerCase().startsWith(targetLang.split("-")[0])) ??
    voices.find((v) => v.lang.toLowerCase().startsWith("en-in")) ??
    voices.find((v) => v.lang.toLowerCase().startsWith("en")) ??
    voices[0]
  );
}

/** Animated 4-bar audio equalizer icon */
export const VoiceWaveBars: React.FC<{ active: boolean; speaking: boolean }> = ({
  active,
  speaking,
}) => (
  <span className="inline-flex h-4 items-center gap-[2.5px]" aria-hidden="true">
    {[0, 1, 2, 3].map((i) => (
      <span
        key={i}
        className={`w-[2.5px] rounded-full transition-all duration-200 ${
          speaking
            ? "bg-white voice-eq-bar"
            : active
              ? "bg-white/95"
              : "bg-orange-500/80"
        }`}
        style={{
          height: speaking ? undefined : [7, 13, 10, 6][i] + "px",
          animationDelay: speaking ? `${i * 0.12}s` : undefined,
        }}
      />
    ))}
  </span>
);

export const VoiceControl: React.FC<{
  prefs: VoicePrefs;
  isSpeaking: boolean;
  voices: SpeechSynthesisVoice[];
  onToggleMain: () => void;
  onChangePrefs: (next: VoicePrefs) => void;
  onPreview: (prefs: VoicePrefs) => void;
  onStop: () => void;
}> = ({ prefs, isSpeaking, voices, onToggleMain, onChangePrefs, onPreview, onStop }) => {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const toneMeta = VOICE_TONES[prefs.tone];
  const indianVoices = voices.filter(
    (v) => v.lang.toLowerCase().startsWith("en-in") || v.lang.toLowerCase().startsWith("hi")
  );
  const otherVoices = voices.filter(
    (v) => !v.lang.toLowerCase().startsWith("en-in") && !v.lang.toLowerCase().startsWith("hi")
  );

  return (
    <div ref={wrapRef} className="relative flex items-center">
      <div
        className={`inline-flex items-center overflow-hidden rounded-full border shadow-sm transition-all ${
          isSpeaking
            ? "border-red-500 bg-gradient-to-r from-red-500 to-orange-500 text-white shadow-red-500/25"
            : prefs.enabled
              ? "border-orange-400 bg-gradient-to-r from-orange-500 via-orange-500 to-rose-500 text-white shadow-orange-500/25"
              : "border-stone-200 bg-white text-stone-700 hover:border-orange-300"
        }`}
      >
        <button
          type="button"
          onClick={onToggleMain}
          title={
            isSpeaking
              ? "Stop voice playback immediately"
              : prefs.enabled
                ? "Genie Voice ON — click to turn off"
                : "Enable Genie Voice read-aloud replies"
          }
          className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-bold"
        >
          <VoiceWaveBars active={prefs.enabled} speaking={isSpeaking} />
          <span className="hidden sm:inline">
            {isSpeaking ? "Stop" : prefs.enabled ? `Voice: ${toneMeta.label}` : "Voice"}
          </span>
          {!isSpeaking && !prefs.enabled && (
            <Sparkles className="hidden h-3 w-3 text-orange-400 sm:inline" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          title="Choose voice & tone"
          aria-label="Choose voice and tone"
          className={`flex items-center self-stretch border-l px-1.5 transition ${
            isSpeaking || prefs.enabled
              ? "border-white/25 hover:bg-white/15"
              : "border-stone-200 hover:bg-stone-50"
          }`}
        >
          <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
      </div>

      {open && (
        <div className="absolute right-0 top-full z-[60] mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-2xl border border-stone-200 bg-white p-3.5 shadow-2xl">
          <div className="flex items-center justify-between border-b border-stone-100 pb-2.5">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-stone-900">
                <Sparkles className="h-3.5 w-3.5 text-orange-500" />
                Genie Voice Studio
              </div>
              <div className="text-[10px] text-stone-400">
                Zero-latency browser voices • instant stop
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                if (prefs.enabled) onStop();
                onChangePrefs({ ...prefs, enabled: !prefs.enabled });
              }}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold transition ${
                prefs.enabled
                  ? "bg-orange-100 text-orange-800"
                  : "bg-stone-100 text-stone-600 hover:bg-stone-200"
              }`}
            >
              {prefs.enabled ? <Volume2 className="h-3 w-3" /> : <VolumeX className="h-3 w-3" />}
              {prefs.enabled ? "ON" : "OFF"}
            </button>
          </div>

          {/* Tone Presets */}
          <div className="mt-3">
            <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-stone-400">
              Voice Tone
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(Object.keys(VOICE_TONES) as VoiceToneId[]).map((id) => {
                const t = VOICE_TONES[id];
                const active = prefs.tone === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      const next = { ...prefs, tone: id, enabled: true };
                      onChangePrefs(next);
                      onPreview(next);
                    }}
                    className={`rounded-xl border px-2.5 py-2 text-left transition ${
                      active
                        ? "border-orange-400 bg-orange-50 text-orange-900 shadow-sm"
                        : "border-stone-200 bg-stone-50/70 text-stone-700 hover:bg-stone-100"
                    }`}
                  >
                    <div className="text-[11px] font-extrabold">{t.label}</div>
                    <div className="text-[9.5px] text-stone-500 leading-tight">{t.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Browser Voice Selector */}
          <div className="mt-3">
            <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-stone-400">
              Voice Speaker ({voices.length || "Default"})
            </label>
            <select
              value={prefs.voiceURI}
              onChange={(e) => {
                const next = { ...prefs, voiceURI: e.target.value };
                onChangePrefs(next);
              }}
              className="w-full rounded-xl border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-[11px] text-stone-800 outline-none focus:border-orange-500"
            >
              <option value="">Auto (best {VOICE_TONES[prefs.tone].preferLang} voice)</option>
              {indianVoices.length > 0 && (
                <optgroup label="Indian Voices">
                  {indianVoices.map((v) => (
                    <option key={v.voiceURI} value={v.voiceURI}>
                      {v.name} ({v.lang})
                    </option>
                  ))}
                </optgroup>
              )}
              {otherVoices.length > 0 && (
                <optgroup label="Other Voices">
                  {otherVoices.slice(0, 20).map((v) => (
                    <option key={v.voiceURI} value={v.voiceURI}>
                      {v.name} ({v.lang})
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => (isSpeaking ? onStop() : onPreview(prefs))}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 text-[11px] font-bold transition ${
                isSpeaking
                  ? "bg-red-500 text-white hover:bg-red-600"
                  : "bg-stone-900 text-white hover:bg-orange-600"
              }`}
            >
              {isSpeaking ? (
                <>
                  <Square className="h-3 w-3 fill-white" /> Stop Preview
                </>
              ) : (
                <>
                  <Play className="h-3 w-3 fill-white" /> Preview Tone
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
