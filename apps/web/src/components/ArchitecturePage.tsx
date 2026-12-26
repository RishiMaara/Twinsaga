import React, { useEffect, useState } from "react";
import { Activity, ArrowRight, Cpu, Database, Lock, RefreshCw, ShieldAlert, ShieldCheck, Wrench } from "lucide-react";
import { api } from "../api";
import { playSound, type SoundKind } from "../lib/sounds";
import { GenieWalkthrough } from "./GenieWalkthrough";

type ArchSnapshot = Awaited<ReturnType<typeof api.getArchitecture>>;

const PIPELINE: Array<{ label: string; sub: string; tone: string; sound: SoundKind }> = [
  { label: "Client Layer", sub: "Genie UI • Claude • Cursor • Eval", tone: "bg-stone-900 text-white border-stone-700", sound: "select" },
  { label: "Auth & Rate Guard", sub: "HMAC Token • 240/m Window • X-Request-Id", tone: "bg-orange-50 text-orange-900 border-orange-200", sound: "toggle_on" },
  { label: "MCP /mcp", sub: "Streamable HTTP • 13 Typed Tools", tone: "bg-indigo-50 text-indigo-900 border-indigo-200", sound: "genie_reply" },
  { label: "Policy Engine", sub: "Diet • Allergens • Sanitizer • HV Gate", tone: "bg-emerald-50 text-emerald-900 border-emerald-200", sound: "block" },
  { label: "Atomic TX & SSE", sub: "SHA-256 Cart Hash • Single-Use CFM • Events", tone: "bg-amber-50 text-amber-900 border-amber-200", sound: "save" },
];

export const ArchitecturePage: React.FC = () => {
  const [data, setData] = useState<ArchSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedTool, setSelectedTool] = useState<string>("place_order");

  const load = async () => {
    setLoading(true);
    try {
      setData(await api.getArchitecture());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load telemetry.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    const id = setInterval(() => void load(), 8000);
    return () => clearInterval(id);
  }, []);

  if (!data) {
    return (
      <div className="flex-1 p-10 text-center text-sm text-stone-500">
        {error ? `Failed to load architecture telemetry: ${error}` : "Loading live architecture telemetry..."}
      </div>
    );
  }

  const c = data.telemetry.counters;
  const activeTool = data.mcpTools.find((t) => t.name === selectedTool) ?? data.mcpTools[0];

  return (
    <div className="flex-1 overflow-y-auto px-4 py-6 md:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="mb-1 inline-flex items-center gap-1.5 rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-indigo-800">
              <Cpu className="h-3 w-3" />
              Live System Console
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-stone-900">
              How Twiggy Works
            </h1>
            <p className="text-xs text-stone-500">
              Step-by-step Genie tour + live MCP telemetry.
            </p>
          </div>
          <button
            onClick={() => {
              playSound("toggle_on");
              void load();
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs font-bold text-stone-700 transition hover:bg-stone-50 active:scale-95"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>

        {error && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-900">
            Live refresh warning: {error}
          </div>
        )}

        {/* Interactive Non-Techy + Deep-Tech Genie Guided Walkthrough */}
        <GenieWalkthrough />

        {/* Visual Request Pipeline */}
        <section className="rounded-2xl border border-stone-200/80 bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-stone-500">
              End-to-End Request & Safety Pipeline
            </span>
            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10.5px] font-bold text-emerald-800">
              Active LLM: {data.runtime.activeModel}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {PIPELINE.map((node, i) => (
              <React.Fragment key={node.label}>
                <button
                  type="button"
                  onClick={() => playSound(node.sound)}
                  title={`Tap to hear ${node.label}`}
                  className={`min-w-[155px] flex-1 rounded-xl border px-3.5 py-3 text-left transition hover:-translate-y-0.5 hover:shadow-md active:scale-[0.98] ${node.tone}`}
                >
                  <div className="text-xs font-extrabold">{node.label}</div>
                  <div className="mt-0.5 text-[10.5px] opacity-85">{node.sub}</div>
                </button>
                {i < PIPELINE.length - 1 && (
                  <ArrowRight className="hidden h-4 w-4 shrink-0 text-stone-400 xl:block" />
                )}
              </React.Fragment>
            ))}
          </div>
        </section>

        {/* Live KPI Row */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: "MCP Tool Calls", value: c.mcpCalls, sub: `Avg ${c.avgMcpLatencyMs}ms latency`, icon: Wrench, color: "text-orange-600" },
            { label: "Guardrail Blocks", value: c.guardrailBlocks, sub: `Allergen ${c.allergenBlocks} • Diet ${c.dietBlocks}`, icon: ShieldAlert, color: "text-red-600" },
            { label: "Injections Neutralized", value: c.injectionsStripped, sub: `${data.catalog.flaggedInjectionsInCatalog} poisoned rows in DB`, icon: ShieldCheck, color: "text-indigo-600" },
            { label: "Atomic Checkouts", value: `${c.confirmationsConsumed}/${c.confirmationsMinted}`, sub: `${c.confirmationsRejected} forged/replay blocked`, icon: Lock, color: "text-emerald-600" },
          ].map((k) => {
            const Icon = k.icon;
            return (
              <div key={k.label} className="rounded-2xl border border-stone-200/80 bg-white p-4 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-stone-500">{k.label}</span>
                  <Icon className={`h-4 w-4 ${k.color}`} />
                </div>
                <div className="mt-2 text-2xl font-extrabold text-stone-900">{k.value}</div>
                <div className="mt-0.5 text-[11px] text-stone-400">{k.sub}</div>
              </div>
            );
          })}
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          {/* Interactive MCP Tool Registry */}
          <section className="rounded-2xl border border-stone-200/80 bg-white p-5 shadow-sm lg:col-span-2">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-stone-900">
                <Database className="h-4 w-4 text-orange-500" />
                MCP Tool Registry ({data.mcpTools.length} tools on /mcp)
              </div>
              <span className="font-mono text-[10.5px] text-stone-400">
                DB: {data.runtime.dbMode} • {data.catalog.restaurants} kitchens • {data.catalog.dishes} dishes
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {data.mcpTools.map((t) => (
                <button
                  key={t.name}
                  onClick={() => {
                    setSelectedTool(t.name);
                    playSound("select");
                  }}
                  className={`rounded-lg px-2.5 py-1.5 font-mono text-[11px] font-semibold transition active:scale-95 ${
                    activeTool.name === t.name
                      ? "bg-stone-900 text-white shadow-sm"
                      : "border border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100"
                  }`}
                >
                  {t.name}
                </button>
              ))}
            </div>

            <div className="mt-4 rounded-xl border border-stone-200/70 bg-stone-50/70 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-sm font-bold text-stone-900">
                  {activeTool.name}()
                </span>
                <div className="flex gap-1.5">
                  <span className="rounded-full bg-white border border-stone-200 px-2 py-0.5 text-[10px] font-bold text-stone-600">
                    {activeTool.category}
                  </span>
                  {activeTool.mandatory && (
                    <span className="rounded-full bg-orange-100 px-2 py-0.5 text-[10px] font-bold text-orange-800">
                      Required Contract
                    </span>
                  )}
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {activeTool.guards.map((g) => (
                  <span
                    key={g}
                    className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800"
                  >
                    <ShieldCheck className="h-3 w-3" /> {g}
                  </span>
                ))}
              </div>
            </div>

            {/* Runtime config grid */}
            <div className="mt-4 grid gap-2 sm:grid-cols-3 text-xs">
              <div className="rounded-xl bg-stone-50 p-3 border border-stone-100">
                <div className="text-[10.5px] text-stone-500">Fallback Chain</div>
                <div className="mt-1 break-words font-mono text-[11px] font-semibold leading-relaxed text-stone-800">
                  {data.runtime.fallbackChain.join(" → ")}
                </div>
              </div>
              <div className="rounded-xl bg-stone-50 p-3 border border-stone-100">
                <div className="text-[10.5px] text-stone-500">Confirmation TTL</div>
                <div className="mt-1 font-bold text-stone-800">
                  {data.runtime.confirmationTtlMinutes} min • Single-Use
                </div>
              </div>
              <div className="rounded-xl bg-stone-50 p-3 border border-stone-100">
                <div className="text-[10.5px] text-stone-500">High-Value Gate</div>
                <div className="mt-1 font-bold text-stone-800">
                  &gt; ₹{data.runtime.highValueThresholdInr.toLocaleString("en-IN")}
                </div>
              </div>
            </div>

            {data.runtime.geminiKeyPool && data.runtime.geminiKeyPool.length > 0 && (
              <div className="mt-3 rounded-xl border border-stone-200/70 bg-stone-50/70 p-3">
                <div className="mb-2 text-[10.5px] font-bold uppercase tracking-wider text-stone-500">
                  Gemini Round-Robin Key Pool ({data.runtime.geminiKeyPool.length} keys)
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {data.runtime.geminiKeyPool.map((k, idx) => (
                    <span
                      key={k.id}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10.5px] font-semibold ${
                        k.status === "healthy"
                          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                          : "border-amber-200 bg-amber-50 text-amber-800"
                      }`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${k.status === "healthy" ? "bg-emerald-500" : "bg-amber-500"}`} />
                      Key Slot #{idx + 1} ({k.status === "healthy" ? `${k.totalSuccesses} ok` : `cooldown ${k.cooldownRemainingSec}s`})
                    </span>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Live Security & MCP Audit Feed */}
          <section className="rounded-2xl border border-stone-200/80 bg-white p-5 shadow-sm">
            <div className="mb-3 flex items-center gap-2 text-sm font-bold text-stone-900">
              <Activity className="h-4 w-4 text-emerald-600" />
              Live Audit Stream
            </div>
            {data.telemetry.recentEvents.length === 0 ? (
              <p className="py-6 text-center text-xs text-stone-400">
                Chat with Genie or run a trap test to see live events stream here.
              </p>
            ) : (
              <div className="max-h-[320px] space-y-2 overflow-y-auto pr-1">
                {data.telemetry.recentEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className={`rounded-xl border p-2.5 text-[11.5px] ${
                      ev.severity === "blocked"
                        ? "border-red-200 bg-red-50/70"
                        : ev.severity === "warn"
                          ? "border-amber-200 bg-amber-50/70"
                          : "border-stone-100 bg-stone-50/70"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-stone-900">
                      <span className="min-w-0 flex-1 break-words">{ev.title}</span>
                      {ev.latencyMs !== undefined && (
                        <span className="shrink-0 font-mono text-[10px] text-stone-400">
                          {ev.latencyMs}ms
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 break-words text-[10.5px] text-stone-600">{ev.detail}</div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
