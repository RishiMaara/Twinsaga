/**
 * Hybrid BM25 + Dense Vector Semantic Search with Reciprocal Rank Fusion (RRF).
 *
 * - Lexical channel: BM25 over dish names, restaurant name, cuisine tags & sanitized descriptions
 * - Vector channel: 96-dim hashed subword-trigram + culinary concept embedding cosine similarity
 *   (zero external API latency/cost; gracefully compatible with future Neon pgvector swap)
 * - Fusion: Reciprocal Rank Fusion (1 / (k + rank_bm25) + 1 / (k + rank_vec)), k = 60
 */

const VEC_DIM = 96;
const RRF_K = 60;

// Semantic culinary concept clusters map natural/Hinglish intents onto shared concept tokens
const CONCEPT_CLUSTERS: Record<string, string[]> = {
  __spicy__: ["spicy", "fiery", "hot", "teekha", "tikha", "mirchi", "guntur", "schezwan", "chilli", "chili", "pepper", "masala", "kolhapuri", "chettinad"],
  __mild__: ["mild", "light", "gentle", "bland", "calm", "soft", "comfort", "soothing", "nonspicy"],
  __sweet__: ["sweet", "dessert", "desserts", "desert", "meetha", "mithai", "gulab", "jamun", "halwa", "custard", "brownie", "cake", "rasmalai", "payasam"],
  __breakfast__: ["breakfast", "morning", "tiffin", "dosa", "idli", "upma", "pongal", "vada", "paratha", "poha", "filter"],
  __coastal__: ["coastal", "seafood", "sea", "fish", "crab", "prawn", "prawns", "shrimp", "konkani", "malabar"],
  __biryani__: ["biryani", "briyani", "biriyani", "dum", "pulao", "rice", "hyderabadi", "lucknowi"],
  __chinese__: ["chinese", "indo", "wok", "noodles", "hakka", "manchurian", "fried", "chilli", "schezwan", "dragon"],
  __street__: ["street", "chaat", "chat", "pani", "puri", "bhaji", "pav", "samosa", "snack", "snacks", "crispy", "tangy", "evening"],
  __healthy__: ["healthy", "salad", "salads", "bowl", "protein", "fitness", "sprouts", "low", "diet", "fresh", "green", "greens"],
  __jain__: ["jain", "sattvik", "satvik", "noonion", "nogarlic", "pure"],
  __north__: ["north", "punjabi", "paneer", "chole", "bhature", "dal", "makhani", "butter", "naan", "roti", "tandoor", "tandoori", "paratha"],
  __south__: ["south", "dosa", "idli", "sambar", "rasam", "vada", "uttapam", "upma", "mysore", "chettinad", "tiffin"],
  __budget__: ["cheap", "cheapest", "budget", "affordable", "sasta", "saver", "value", "pocket", "lowprice"],
  __quick__: ["quick", "fast", "fastest", "jaldi", "express", "instant", "rapid"],
};

const WORD_TO_CONCEPTS = new Map<string, string[]>();
for (const [concept, words] of Object.entries(CONCEPT_CLUSTERS)) {
  for (const w of words) {
    const arr = WORD_TO_CONCEPTS.get(w) ?? [];
    arr.push(concept);
    WORD_TO_CONCEPTS.set(w, arr);
  }
}

export interface SearchableKitchenDoc {
  id: string;
  text: string;
  spiceHint: number;
  baseScore: number;
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2);
}

function fnv1a(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function expandWithConcepts(tokens: string[]): string[] {
  const out = [...tokens];
  for (const t of tokens) {
    const concepts = WORD_TO_CONCEPTS.get(t);
    if (concepts) {
      for (const c of concepts) out.push(c);
    }
  }
  return out;
}

/** Deterministic 96-dim semantic + subword-trigram dense embedding vector (L2-normalized). */
export function computeDenseEmbedding(text: string): Float32Array {
  const vec = new Float32Array(VEC_DIM);
  const rawTokens = tokenize(text);
  const expanded = expandWithConcepts(rawTokens);

  for (const tok of expanded) {
    const isConcept = tok.startsWith("__");
    const weight = isConcept ? 2.4 : 1.0;
    const h = fnv1a(tok);
    const idx = h % VEC_DIM;
    const sign = (h & 1) === 0 ? 1 : -1;
    vec[idx] += sign * weight;

    // Character 3-grams capture typos ("desert" <-> "dessert", "briyani" <-> "biryani")
    if (!isConcept && tok.length >= 4) {
      const padded = `_${tok}_`;
      for (let i = 0; i <= padded.length - 3; i++) {
        const tri = padded.slice(i, i + 3);
        const th = fnv1a(tri);
        const tidx = th % VEC_DIM;
        const tsign = (th & 1) === 0 ? 1 : -1;
        vec[tidx] += tsign * 0.35;
      }
    }
  }

  let normSq = 0;
  for (let i = 0; i < VEC_DIM; i++) normSq += vec[i] * vec[i];
  const norm = Math.sqrt(normSq);
  if (norm > 0) {
    for (let i = 0; i < VEC_DIM; i++) vec[i] /= norm;
  }
  return vec;
}

export function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  let dot = 0;
  for (let i = 0; i < VEC_DIM; i++) dot += a[i] * b[i];
  return dot;
}

/** BM25 lexical scoring across a small batch of candidate documents. */
export function computeBm25Scores(query: string, docs: SearchableKitchenDoc[]): Map<string, number> {
  const qTokens = tokenize(query);
  const scores = new Map<string, number>();
  if (qTokens.length === 0 || docs.length === 0) return scores;

  const docTokens = docs.map((d) => tokenize(d.text));
  const avgLen =
    docTokens.reduce((sum, toks) => sum + toks.length, 0) / Math.max(1, docs.length);
  const k1 = 1.5;
  const b = 0.75;

  const df = new Map<string, number>();
  for (const qt of new Set(qTokens)) {
    let n = 0;
    for (const toks of docTokens) {
      if (toks.includes(qt)) n++;
    }
    df.set(qt, n);
  }

  for (let i = 0; i < docs.length; i++) {
    const toks = docTokens[i];
    const len = toks.length;
    const tfMap = new Map<string, number>();
    for (const t of toks) tfMap.set(t, (tfMap.get(t) ?? 0) + 1);

    let s = 0;
    for (const qt of qTokens) {
      const tf = tfMap.get(qt) ?? 0;
      if (tf === 0) continue;
      const docFreq = df.get(qt) ?? 0;
      const idf = Math.log(1 + (docs.length - docFreq + 0.5) / (docFreq + 0.5));
      const denom = tf + k1 * (1 - b + b * (len / Math.max(1, avgLen)));
      s += idf * ((tf * (k1 + 1)) / denom);
    }
    scores.set(docs[i].id, s);
  }
  return scores;
}

/**
 * Returns an RRF boost map (id -> fused relevance bonus) combining BM25 lexical
 * rank and dense vector cosine similarity rank.
 */
export function computeHybridRrfScores(
  query: string,
  docs: SearchableKitchenDoc[]
): Map<string, { rrf: number; bm25: number; vector: number }> {
  const out = new Map<string, { rrf: number; bm25: number; vector: number }>();
  if (!query.trim() || docs.length === 0) return out;

  const bm25Map = computeBm25Scores(query, docs);
  const qVec = computeDenseEmbedding(query);
  const vecScores = docs.map((d) => ({
    id: d.id,
    score: cosineSimilarity(qVec, computeDenseEmbedding(d.text)),
  }));

  const bm25Ranked = [...bm25Map.entries()].sort((a, b) => b[1] - a[1]);
  const vecRanked = [...vecScores].sort((a, b) => b.score - a.score);

  const bm25Rank = new Map<string, number>();
  bm25Ranked.forEach(([id], idx) => bm25Rank.set(id, idx + 1));

  const vecRank = new Map<string, number>();
  vecRanked.forEach((entry, idx) => vecRank.set(entry.id, idx + 1));

  const vecScoreMap = new Map(vecScores.map((v) => [v.id, v.score]));

  for (const d of docs) {
    const rb = bm25Rank.get(d.id) ?? docs.length;
    const rv = vecRank.get(d.id) ?? docs.length;
    const bm25 = bm25Map.get(d.id) ?? 0;
    const vector = vecScoreMap.get(d.id) ?? 0;
    // Scale RRF onto a sensible range (~0..20) compatible with existing rating/exact boost
    const rrf = (1 / (RRF_K + rb) + 1 / (RRF_K + rv)) * 600;
    out.set(d.id, {
      rrf: Math.round(rrf * 1000) / 1000,
      bm25: Math.round(bm25 * 1000) / 1000,
      vector: Math.round(vector * 1000) / 1000,
    });
  }
  return out;
}
