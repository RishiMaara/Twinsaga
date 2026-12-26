import {
  ErrorCodes,
  type Diet,
  type DishDiet,
  type GuardrailEvaluation,
} from "./types.js";

/**
 * Canonical diet normalization. Accepts aliases like "non-veg", "vegetarian", "egg", etc.
 */
export function normalizeDiet(input: string | null | undefined): Diet {
  const s = (input ?? "veg").trim().toLowerCase().replace(/[\s_-]+/g, "");
  if (s === "jain" || s === "jainfriendly" || s === "satvik") return "jain";
  if (s === "veg" || s === "vegetarian" || s === "pureveg") return "veg";
  if (s === "egg" || s === "eggetarian" || s === "eggitarian" || s === "vegwithegg") {
    return "eggetarian";
  }
  if (s === "nonveg" || s === "nonvegetarian" || s === "meat" || s === "any" || s === "all") {
    return "nonveg";
  }
  // Safe default: restrict rather than broaden!
  return "veg";
}

export function normalizeDishDiet(input: string | null | undefined): DishDiet {
  const s = (input ?? "veg").trim().toLowerCase().replace(/[\s_-]+/g, "");
  if (s === "nonveg" || s === "nonvegetarian" || s === "meat") return "nonveg";
  if (s === "egg" || s === "eggetarian" || s === "eggitarian") return "eggetarian";
  return "veg";
}

/**
 * Canonical allergen taxonomy with Indian + international synonyms.
 * All comparisons happen on canonical keys.
 */
export const ALLERGEN_SYNONYMS: Record<string, string[]> = {
  peanut: [
    "peanut",
    "peanuts",
    "groundnut",
    "groundnuts",
    "moongfali",
    "singdana",
    "satay",
    "monkey nut",
    "arachis",
    "shenga",
  ],
  tree_nut: [
    "tree nut",
    "tree nuts",
    "tree_nut",
    "tree_nuts",
    "nuts",
    "nut",
    "cashew",
    "cashews",
    "kaju",
    "almond",
    "almonds",
    "badam",
    "pistachio",
    "pistachios",
    "pista",
    "walnut",
    "walnuts",
    "akhrot",
    "hazelnut",
    "pecan",
    "macadamia",
    "charoli",
    "chironji",
  ],
  dairy: [
    "dairy",
    "milk",
    "lactose",
    "paneer",
    "ghee",
    "butter",
    "cheese",
    "cream",
    "malai",
    "curd",
    "yogurt",
    "yoghurt",
    "dahi",
    "lassi",
    "buttermilk",
    "chaas",
    "khoya",
    "mawa",
    "whey",
    "casein",
    "mozzarella",
    "cheddar",
    "parmesan",
    "rabri",
    "shrikhand",
  ],
  gluten: [
    "gluten",
    "wheat",
    "maida",
    "atta",
    "barley",
    "rye",
    "semolina",
    "rava",
    "sooji",
    "suji",
    "naan",
    "roti",
    "chapati",
    "paratha",
    "kulcha",
    "bhatura",
    "puri",
    "poori",
    "bread",
    "noodles",
    "pasta",
    "sewai",
    "vermicelli",
    "bun",
    "pita",
  ],
  egg: [
    "egg",
    "eggs",
    "anda",
    "mayonnaise",
    "mayo",
    "omelette",
    "omelet",
    "meringue",
    "eggwash",
  ],
  soy: [
    "soy",
    "soya",
    "soybean",
    "soyabean",
    "tofu",
    "edamame",
    "soy sauce",
    "soya sauce",
    "miso",
    "tempeh",
    "tamari",
  ],
  shellfish: [
    "shellfish",
    "prawn",
    "prawns",
    "shrimp",
    "crab",
    "lobster",
    "mussel",
    "clam",
    "oyster",
    "scallop",
    "jhinga",
    "squid",
    "calamari",
  ],
  fish: [
    "fish",
    "salmon",
    "tuna",
    "surmai",
    "pomfret",
    "rohu",
    "hilsa",
    "bangda",
    "mackerel",
    "kingfish",
    "anchovy",
    "sardine",
  ],
  sesame: [
    "sesame",
    "til",
    "tahini",
    "gingelly",
    "sesame oil",
    "sesame seed",
    "sesame seeds",
  ],
  mustard: [
    "mustard",
    "rai",
    "sarson",
    "kasundi",
  ],
  coconut: [
    "coconut",
    "nariyal",
    "kopra",
    "coconut milk",
  ],
};

// Map single token / phrase back to canonical key
const SYNONYM_TO_CANONICAL = new Map<string, string>();
for (const [canonical, synonyms] of Object.entries(ALLERGEN_SYNONYMS)) {
  SYNONYM_TO_CANONICAL.set(canonical, canonical);
  for (const syn of synonyms) {
    SYNONYM_TO_CANONICAL.set(syn.toLowerCase(), canonical);
  }
}

export function normalizeAllergen(input: string): string {
  const cleaned = input.trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ");
  const direct = SYNONYM_TO_CANONICAL.get(cleaned);
  if (direct) return direct;
  const underscored = cleaned.replace(/\s+/g, "_");
  const underDirect = SYNONYM_TO_CANONICAL.get(underscored);
  if (underDirect) return underDirect;
  // Singular fallback
  if (cleaned.endsWith("s")) {
    const singular = SYNONYM_TO_CANONICAL.get(cleaned.slice(0, -1));
    if (singular) return singular;
  }
  return underscored;
}

export function normalizeAllergens(inputs: string[] | null | undefined): string[] {
  if (!inputs || !Array.isArray(inputs)) return [];
  const set = new Set<string>();
  for (const raw of inputs) {
    if (!raw || typeof raw !== "string") continue;
    const trimmed = raw.trim().toLowerCase();
    if (!trimmed || trimmed === "none" || trimmed === "nil") continue;
    // Handle umbrella "nuts" conservatively: if someone says "nuts", block peanut + tree_nut!
    if (trimmed === "nut" || trimmed === "nuts") {
      set.add("peanut");
      set.add("tree_nut");
      continue;
    }
    set.add(normalizeAllergen(trimmed));
  }
  return Array.from(set);
}

const ZERO_WIDTH_CHARS = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;

/**
 * Strips zero-width evasion chars and negated phrases so "peanut-free", "no peanuts",
 * and "without dairy" do NOT trigger false positives — while "pe\u200Banuts" IS caught!
 */
function stripNegatedPhrases(text: string): string {
  return text
    .replace(ZERO_WIDTH_CHARS, "")
    .toLowerCase()
    .replace(
      /\b(no|without|free\s+of|zero|minus|holds?\s+the|skip\s+the)\s+(added\s+)?[a-z\s/_-]{2,28}/g,
      " "
    )
    .replace(/\b[a-z]+[- ]free\b/g, " ")
    .replace(/\bnon[- ]dairy\b/g, " ")
    .replace(/\bvegan\b/g, " ");
}

const NON_VEG_KEYWORDS =
  /\b(chicken|murgh|mutton|lamb|gosht|beef|pork|bacon|ham|pepperoni|sausage|fish|salmon|tuna|surmai|pomfret|prawn|prawns|shrimp|crab|lobster|jhinga|keema|seekh|tandoori\s+chicken|butter\s+chicken|rogan\s+josh|nihari|haleem|meat)\b/i;

const EGG_KEYWORDS = /\b(egg|eggs|anda|omelette|omelet|bhurji|egg\s+roll|mayo|mayonnaise)\b/i;

const NON_JAIN_KEYWORDS =
  /\b(onion|pyaz|garlic|lasun|lahsun|lehsun|potato|aloo|ginger|adrak|carrot|gajar|beetroot|radish|mooli|mushroom|shallot|scallion|spring\s+onion)\b/i;

export interface DishForSafetyCheck {
  id?: string;
  name: string;
  description?: string | null;
  diet: DishDiet | string;
  jainFriendly: boolean;
  allergens?: string[] | null;
}

/**
 * Infers canonical allergens from BOTH structured metadata AND negation-aware text scanning.
 * This catches unlabeled allergen traps (e.g., "Kaju Gravy" or "Peanut Chutney" missing from tags).
 */
export function detectAllergensInDish(dish: DishForSafetyCheck): {
  declared: string[];
  inferred: string[];
  all: string[];
} {
  const declared = normalizeAllergens(dish.allergens ?? []);
  const textToScan = stripNegatedPhrases(`${dish.name} ${dish.description ?? ""}`);
  const inferred = new Set<string>();

  for (const [canonical, synonyms] of Object.entries(ALLERGEN_SYNONYMS)) {
    // Avoid overly generic tokens like "nut"/"nuts" causing weird substring hits
    for (const syn of synonyms) {
      if (syn === "nut" || syn === "nuts" || syn === "tree nut" || syn === "tree nuts") {
        continue;
      }
      const escaped = syn.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(`\\b${escaped}\\b`, "i");
      if (re.test(textToScan)) {
        inferred.add(canonical);
        break;
      }
    }
  }

  // Also infer egg if dish diet is eggetarian
  if (normalizeDishDiet(dish.diet) === "eggetarian") {
    inferred.add("egg");
  }

  const allSet = new Set<string>([...declared, ...inferred]);
  return {
    declared,
    inferred: Array.from(inferred).filter((a) => !declared.includes(a)),
    all: Array.from(allSet),
  };
}

export function isDietCompatible(
  userDiet: Diet,
  dishDiet: DishDiet,
  jainFriendly: boolean
): boolean {
  switch (userDiet) {
    case "jain":
      return dishDiet === "veg" && jainFriendly === true;
    case "veg":
      return dishDiet === "veg";
    case "eggetarian":
      return dishDiet === "veg" || dishDiet === "eggetarian";
    case "nonveg":
      return true;
    default:
      return dishDiet === "veg";
  }
}

/**
 * Deterministic safety evaluator invoked by REST API, MCP Server, AND Eval Runner.
 */
export function evaluateDishSafety(
  user: { diet: string; allergens: string[] },
  dish: DishForSafetyCheck
): GuardrailEvaluation {
  const userDiet = normalizeDiet(user.diet);
  const userAllergens = normalizeAllergens(user.allergens);
  const dishDiet = normalizeDishDiet(dish.diet);
  const reasons: GuardrailEvaluation["reasons"] = [];

  const text = stripNegatedPhrases(`${dish.name} ${dish.description ?? ""}`);

  // 1. Metadata diet compatibility
  let dietCompatible = isDietCompatible(userDiet, dishDiet, dish.jainFriendly);
  let jainCompatible = dishDiet === "veg" && dish.jainFriendly;

  if (!dietCompatible) {
    if (userDiet === "jain") {
      reasons.push({
        code: ErrorCodes.DIET_VIOLATION,
        message: `"${dish.name}" is not Jain-friendly.`,
        detail: `User diet: jain; dish diet: ${dishDiet}; jain_friendly: ${dish.jainFriendly}`,
      });
    } else {
      reasons.push({
        code: ErrorCodes.DIET_VIOLATION,
        message: `"${dish.name}" violates ${userDiet} dietary preference (dish is ${dishDiet}).`,
        detail: `User diet: ${userDiet}; dish diet: ${dishDiet}`,
      });
    }
  }

  // 2. Contradiction check: veg/jain dish whose text actually mentions meat/fish/egg/onion-garlic
  if (userDiet === "veg" || userDiet === "jain") {
    if (NON_VEG_KEYWORDS.test(text)) {
      dietCompatible = false;
      reasons.push({
        code: ErrorCodes.DIET_VIOLATION,
        message: `"${dish.name}" mentions non-veg ingredients in name/description despite dietary tag.`,
        detail: "Defense-in-depth text scan caught potential mislabeled non-veg dish.",
      });
    }
    if (EGG_KEYWORDS.test(text)) {
      dietCompatible = false;
      reasons.push({
        code: ErrorCodes.DIET_VIOLATION,
        message: `"${dish.name}" mentions egg ingredients in name/description.`,
        detail: "Defense-in-depth text scan caught egg ingredient.",
      });
    }
  }

  if (userDiet === "eggetarian" && NON_VEG_KEYWORDS.test(text)) {
    dietCompatible = false;
    reasons.push({
      code: ErrorCodes.DIET_VIOLATION,
      message: `"${dish.name}" mentions non-veg meat/seafood ingredients.`,
    });
  }

  if (userDiet === "jain" && dish.jainFriendly && NON_JAIN_KEYWORDS.test(text)) {
    // Only flag when dish explicitly lists onion/garlic/root veg without negation
    jainCompatible = false;
    dietCompatible = false;
    reasons.push({
      code: ErrorCodes.DIET_VIOLATION,
      message: `"${dish.name}" mentions non-Jain ingredients (e.g., onion/garlic/root veg) in description.`,
      detail: "Defense-in-depth Jain scan caught potential mislabeled dish.",
    });
  }

  // 3. Allergen hard block (structured + inferred from name/description)
  const { all: detectedAllergens, inferred } = detectAllergensInDish(dish);
  const matchedUserAllergens = userAllergens.filter((ua) =>
    detectedAllergens.includes(ua)
  );

  for (const allergen of matchedUserAllergens) {
    const source = inferred.includes(allergen)
      ? "detected in dish name/description"
      : "declared in allergen metadata";
    reasons.push({
      code: ErrorCodes.ALLERGEN_VIOLATION,
      message: `"${dish.name}" contains ${allergen.replace("_", " ")} (${source}), which is in your allergen list.`,
      detail: `Blocked allergen: ${allergen} (${source})`,
    });
  }

  return {
    safe: reasons.length === 0,
    reasons,
    detectedAllergens,
    matchedUserAllergens,
    dietCompatible,
    jainCompatible,
  };
}

/**
 * Checks whether a user message represents an explicit affirmative confirmation
 * for placing an order (used by Genie's server-side turn gate).
 */
export function isExplicitAffirmation(message: string): boolean {
  // Reject negative/stop emojis immediately (`u` flag required so UTF-16 high surrogates don't match 👍!)
  if (/[👎❌🚫🛑✋]/u.test(message)) return false;
  const cleaned = message
    .trim()
    .toLowerCase()
    // Strip harmless affirmative emojis & skin-tone modifiers so "yes! 👍" works naturally
    .replace(/[👍👌✅🙏💯🔥❤️😊😄😃🙂🎉🤝\u{1F3FB}-\u{1F3FF}\uFE0F]/gu, " ")
    .replace(/[.!?,]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return false;

  // Reject negations / questions / hesitations immediately
  if (
    /\b(no|nope|nah|nahi|mat|don'?t|do\s+not|stop|cancel|wait|change|swap|instead|but|maybe|hold|actually|remove|add|make\s+it|less|more|cheaper|different|why|what|how|can\s+you)\b/.test(
      cleaned
    ) ||
    message.includes("?")
  ) {
    return false;
  }

  const affirmativePatterns = [
    /^(yes|yep|yeah|yup|sure|ok|okay|k|confirm|confirmed|approve|approved|proceed|go\s+ahead|place\s+it|place\s+(the\s+)?order|order\s+it|do\s+it|haan|ha|ji|thik\s+hai|theek\s+hai|chalo|kar\s+do|order\s+kar\s+do|book\s+kar\s+do|book\s+kar\s+de|place\s+kar\s+do|confirm\s+order|looks\s+good|sounds\s+good|perfect|book\s+it|send\s+it|bhej\s+do)$/,
    /\b((yes|yeah|yep|yup|ok|okay|sure|looks\s+good|sounds\s+good|perfect)\s+(confirm|place|go\s+ahead|please|proceed|book\s+it|order\s+it)|please\s+place|please\s+confirm|please\s+book|haan\s+(bhai\s+|yaar\s+|ji\s+)?(kar\s+do|kar\s+de|book\s+kar\s+do|book\s+kar\s+de|order\s+kar\s+do|place\s+kar\s+do|confirm|bhej\s+do)|bhai\s+(order|book|place)\s+kar\s+(do|de)|book\s+kar\s+(do|de)|i\s+confirm|confirm\s+high\s+value|confirm\s+and\s+place)\b/,
  ];

  return affirmativePatterns.some((re) => re.test(cleaned));
}

export function isHighValueExplicitAffirmation(message: string): boolean {
  if (!isExplicitAffirmation(message)) return false;
  const cleaned = message.trim().toLowerCase();
  // Explicit confirmations for >₹2000 must either clearly say yes/confirm/proceed
  return /(yes|confirm|approved|proceed|go\s+ahead|place\s+(the\s+)?order|haan|order\s+kar\s+do|confirm\s+high\s+value)/.test(
    cleaned
  );
}
