import { resolveCity } from "@twiggy/shared";

export interface ContextSuggestion {
  city: string;
  temperatureC: number;
  condition: string;
  isRainy: boolean;
  timeOfDay: "morning" | "lunch" | "evening" | "dinner" | "late_night";
  headline: string;
  suggestionPrompt: string;
  tags: string[];
  source: "open-meteo" | "seasonal-fallback";
}

const weatherCache = new Map<string, { at: number; data: { tempC: number; code: number; source: "open-meteo" | "seasonal-fallback" } }>();

function weatherCodeToCondition(code: number): { label: string; isRainy: boolean } {
  if ([51, 53, 55, 61, 63, 65, 80, 81, 82, 95, 96, 99].includes(code)) {
    return { label: "Rainy", isRainy: true };
  }
  if ([1, 2, 3].includes(code)) return { label: "Partly Cloudy", isRainy: false };
  if ([45, 48].includes(code)) return { label: "Misty", isRainy: false };
  return { label: "Clear", isRainy: false };
}

function getIstHour(): number {
  const istNow = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  return istNow.getUTCHours();
}

function getTimeOfDay(hour: number): ContextSuggestion["timeOfDay"] {
  if (hour >= 6 && hour < 11) return "morning";
  if (hour >= 11 && hour < 16) return "lunch";
  if (hour >= 16 && hour < 19) return "evening";
  if (hour >= 19 && hour < 23) return "dinner";
  return "late_night";
}

async function fetchWeather(cityName: string): Promise<{ tempC: number; code: number; source: "open-meteo" | "seasonal-fallback" }> {
  const city = resolveCity(cityName);
  const cached = weatherCache.get(city.name);
  const ttlMs = cached?.data.source === "open-meteo" ? 15 * 60 * 1000 : 60 * 1000;
  if (cached && Date.now() - cached.at < ttlMs) {
    return cached.data;
  }

  const liveEnabled = (process.env.WEATHER_LIVE_ENABLED ?? "true").toLowerCase() !== "false";
  if (liveEnabled) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4500);
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${city.lat}&longitude=${city.lng}&current=temperature_2m,weather_code&timezone=Asia%2FKolkata`;
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timeout);
      if (res.ok) {
        const json = (await res.json()) as {
          current?: { temperature_2m?: number; weather_code?: number };
        };
        if (typeof json.current?.temperature_2m === "number") {
          const data = {
            tempC: Math.round(json.current.temperature_2m),
            code: json.current.weather_code ?? 0,
            source: "open-meteo" as const,
          };
          weatherCache.set(city.name, { at: Date.now(), data });
          return data;
        }
      }
    } catch {
      // Fallback below
    }
  }

  // Honest seasonal fallback (never hardcode fake monsoon rain!)
  const defaults: Record<string, { tempC: number; code: number }> = {
    Bengaluru: { tempC: 21, code: 1 },
    Mumbai: { tempC: 25, code: 0 },
    Delhi: { tempC: 15, code: 1 },
    Hyderabad: { tempC: 22, code: 0 },
    Chennai: { tempC: 26, code: 1 },
    Pune: { tempC: 20, code: 0 },
  };
  const fallback = { ...(defaults[city.name] ?? { tempC: 25, code: 1 }), source: "seasonal-fallback" as const };
  weatherCache.set(city.name, { at: Date.now(), data: fallback });
  return fallback;
}

export async function getContextualSuggestions(cityName: string): Promise<ContextSuggestion> {
  const city = resolveCity(cityName);
  const weather = await fetchWeather(city.name);
  const cond = weatherCodeToCondition(weather.code);
  const timeOfDay = getTimeOfDay(getIstHour());

  if (cond.isRainy) {
    return {
      city: city.name,
      temperatureC: weather.tempC,
      condition: cond.label,
      isRainy: true,
      timeOfDay,
      headline: `${weather.tempC}°C & ${cond.label} in ${city.name} — perfect for hot chai & crispy snacks`,
      suggestionPrompt: "Baarish weather! Find me something warm and spicy under ₹250",
      tags: ["Rainy Day Comfort", "Hot Chai", "Crispy Pakora", "Spicy Soup"],
      source: weather.source,
    };
  }

  if (timeOfDay === "morning") {
    return {
      city: city.name,
      temperatureC: weather.tempC,
      condition: cond.label,
      isRainy: false,
      timeOfDay,
      headline: `Good morning ${city.name} (${weather.tempC}°C) — crisp dosas, idli & filter kaapi`,
      suggestionPrompt: "Order a quick South Indian breakfast under ₹200",
      tags: ["Breakfast", "Idli & Dosa", "Filter Kaapi"],
      source: weather.source,
    };
  }

  if (timeOfDay === "lunch") {
    return {
      city: city.name,
      temperatureC: weather.tempC,
      condition: cond.label,
      isRainy: false,
      timeOfDay,
      headline: `Lunch rush in ${city.name} (${weather.tempC}°C) — fast bowls & thalis under 30 min`,
      suggestionPrompt: "Order something spicy under ₹300 that arrives in 30 minutes",
      tags: ["Fast Lunch", "Under ₹300", "Biryani & Bowls"],
      source: weather.source,
    };
  }

  if (timeOfDay === "evening") {
    return {
      city: city.name,
      temperatureC: weather.tempC,
      condition: cond.label,
      isRainy: false,
      timeOfDay,
      headline: `Chai-time in ${city.name} (${weather.tempC}°C) — crunchy snacks & masala chai`,
      suggestionPrompt: "Find me hot evening snacks and chai under ₹250",
      tags: ["Evening Snacks", "Masala Chai", "Chaat"],
      source: weather.source,
    };
  }

  if (timeOfDay === "late_night") {
    return {
      city: city.name,
      temperatureC: weather.tempC,
      condition: cond.label,
      isRainy: false,
      timeOfDay,
      headline: `Late-night cravings in ${city.name} — comfort rolls, noodles & biryani`,
      suggestionPrompt: "Find me quick late-night comfort food under ₹350",
      tags: ["Late Night", "Quick Rolls", "Spicy Noodles"],
      source: weather.source,
    };
  }

  return {
    city: city.name,
    temperatureC: weather.tempC,
    condition: cond.label,
    isRainy: false,
    timeOfDay,
    headline: `Dinner time in ${city.name} (${weather.tempC}°C) — top-rated hot meals nearby`,
    suggestionPrompt: "Something spicy and delicious under ₹300 for dinner",
    tags: ["Dinner Picks", "Top Rated", "Under ₹300"],
    source: weather.source,
  };
}
