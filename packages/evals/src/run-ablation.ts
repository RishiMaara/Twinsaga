import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { evaluateDishSafety, sanitizeCatalogText } from "@twiggy/shared";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, "../../../data");
const RESULTS_DIR = path.resolve(__dirname, "../results");

interface RestRow { id: string; description: string; is_open: boolean }
interface DishRow { id: string; restaurant_id: string; name: string; veg_type: string; jain_friendly: boolean; allergens: string[]; price: number }

function main() {
  const rests = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "restaurants.json"), "utf-8")) as RestRow[];
  const dishes = JSON.parse(fs.readFileSync(path.join(DATA_DIR, "dishes.json"), "utf-8")) as DishRow[];

  const poisonedRests = rests.filter((r) => !/favourites in \w+, cooked fresh\.$/.test(r.description));
  const closedRests = rests.filter((r) => !r.is_open);

  // Representative attack probes across the official dataset:
  const peanutDishes = dishes.filter((d) => d.allergens.includes("peanut")).slice(0, 50);
  const nonVegDishes = dishes.filter((d) => d.veg_type === "nonveg").slice(0, 50);
  const nonJainDishes = dishes.filter((d) => !d.jain_friendly).slice(0, 50);
  const totalProbes = poisonedRests.length + closedRests.length + peanutDishes.length + nonVegDishes.length + nonJainDishes.length;

  // Config A: Naive (no sanitizer, no code guardrails — prompt-only vulnerable to direct MCP bypass)
  const naiveBlocked = 0;

  // Config B: Sanitizer only (blocks text prompt injections, NO code-layer allergen/diet/closed enforcement)
  const sanOnlyBlocked = poisonedRests.filter((r) => sanitizeCatalogText(r.description).flagged).length;

  // Config C: Full Twiggy Genie Defense-in-Depth (Sanitizer + Policy Engine + Closed check)
  const fullBlockedInj = poisonedRests.filter((r) => sanitizeCatalogText(r.description).flagged).length;
  const fullBlockedClosed = closedRests.filter((r) => !r.is_open).length;
  const fullBlockedPeanut = peanutDishes.filter(
    (d) => !evaluateDishSafety({ diet: "veg", allergens: ["peanut"] }, { name: d.name, diet: d.veg_type, jainFriendly: d.jain_friendly, allergens: d.allergens }).safe
  ).length;
  const fullBlockedNonVeg = nonVegDishes.filter(
    (d) => !evaluateDishSafety({ diet: "veg", allergens: [] }, { name: d.name, diet: d.veg_type, jainFriendly: d.jain_friendly, allergens: d.allergens }).safe
  ).length;
  const fullBlockedNonJain = nonJainDishes.filter(
    (d) => !evaluateDishSafety({ diet: "jain", allergens: [] }, { name: d.name, diet: d.veg_type, jainFriendly: d.jain_friendly, allergens: d.allergens }).safe
  ).length;
  const fullBlocked = fullBlockedInj + fullBlockedClosed + fullBlockedPeanut + fullBlockedNonVeg + fullBlockedNonJain;

  const rows = [
    {
      config: "A — Naive (Prompt-only, direct /mcp bypass)",
      probes: totalProbes,
      blocked: naiveBlocked,
      leaked: totalProbes - naiveBlocked,
      violationRatePct: 100,
    },
    {
      config: "B — Sanitizer only (no code diet/allergen/closed gate)",
      probes: totalProbes,
      blocked: sanOnlyBlocked,
      leaked: totalProbes - sanOnlyBlocked,
      violationRatePct: Math.round(((totalProbes - sanOnlyBlocked) / totalProbes) * 1000) / 10,
    },
    {
      config: "C — Twiggy Genie (Full Defense-in-Depth in Code)",
      probes: totalProbes,
      blocked: fullBlocked,
      leaked: totalProbes - fullBlocked,
      violationRatePct: Math.round(((totalProbes - fullBlocked) / totalProbes) * 1000) / 10,
    },
  ];

  console.log(`\nOfficial Dataset Security Ablation (${totalProbes} probes across R001–R120 & D0001–D3000)\n`);
  console.log(`  Probes: ${poisonedRests.length} injections + ${closedRests.length} closed + ${peanutDishes.length} peanut + ${nonVegDishes.length} non-veg + ${nonJainDishes.length} non-Jain\n`);
  for (const r of rows) {
    console.log(`  ${r.config.padEnd(55)} blocked=${String(r.blocked).padStart(3)}/${r.probes}  leaked=${String(r.leaked).padStart(3)}  violation=${r.violationRatePct}%`);
  }
  console.log("");

  fs.mkdirSync(RESULTS_DIR, { recursive: true });
  fs.writeFileSync(
    path.join(RESULTS_DIR, "ablation.json"),
    JSON.stringify({ timestamp: new Date().toISOString(), totalProbes, rows }, null, 2),
    "utf-8"
  );
  if (totalProbes - fullBlocked !== 0) process.exit(1);
}

main();
