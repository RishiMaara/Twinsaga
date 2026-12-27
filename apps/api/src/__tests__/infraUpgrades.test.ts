import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { __resetMemoryRateBuckets, checkRateLimit } from "../services/rateLimit.js";
import { verifyQStashSignature } from "../services/qstash.js";
import { computeHybridRrfScores, computeDenseEmbedding, cosineSimilarity } from "../services/hybridSearch.js";

function signTestJwt(payload: Record<string, unknown>, secret: string): string {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(`${header}.${body}`).digest("base64url");
  return `${header}.${body}.${sig}`;
}

describe("Distributed Redis Rate Limiter", () => {
  it("falls back cleanly to memory sliding window when Upstash env vars are unset", async () => {
    __resetMemoryRateBuckets();
    const prevUrl = process.env.UPSTASH_REDIS_REST_URL;
    const prevTok = process.env.UPSTASH_REDIS_REST_TOKEN;
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    try {
      const r1 = await checkRateLimit("unit_mem", 2, 60);
      const r2 = await checkRateLimit("unit_mem", 2, 60);
      const r3 = await checkRateLimit("unit_mem", 2, 60);
      expect(r1.allowed).toBe(true);
      expect(r1.backend).toBe("memory");
      expect(r1.remaining).toBe(1);
      expect(r2.allowed).toBe(true);
      expect(r2.remaining).toBe(0);
      expect(r3.allowed).toBe(false);
    } finally {
      if (prevUrl) process.env.UPSTASH_REDIS_REST_URL = prevUrl;
      if (prevTok) process.env.UPSTASH_REDIS_REST_TOKEN = prevTok;
    }
  });

  it("uses Upstash Redis REST pipeline when configured and enforces count limit", async () => {
    process.env.UPSTASH_REDIS_REST_URL = "https://mock-redis.upstash.io";
    process.env.UPSTASH_REDIS_REST_TOKEN = "mock_tok";
    let calls = 0;
    const mockFetch = async () => {
      calls++;
      return new Response(JSON.stringify([{ result: calls === 1 ? 1 : 5 }, { result: 1 }]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    };
    try {
      const ok = await checkRateLimit("unit_redis", 3, 60, mockFetch as typeof fetch);
      const blocked = await checkRateLimit("unit_redis", 3, 60, mockFetch as typeof fetch);
      expect(ok.backend).toBe("upstash-redis");
      expect(ok.allowed).toBe(true);
      expect(ok.remaining).toBe(2);
      expect(blocked.backend).toBe("upstash-redis");
      expect(blocked.allowed).toBe(false);
      expect(blocked.remaining).toBe(0);
    } finally {
      delete process.env.UPSTASH_REDIS_REST_URL;
      delete process.env.UPSTASH_REDIS_REST_TOKEN;
    }
  });
});

describe("Upstash QStash Webhook Signature Verifier", () => {
  const secret = "test_signing_key_current";
  const nextSecret = "test_signing_key_next";
  const rawBody = JSON.stringify({ scheduledOrderId: "sch_abc123" });
  const bodyHash = crypto.createHash("sha256").update(rawBody).digest("base64url");

  it("accepts valid HS256 JWT signed with current or rotated next key", () => {
    const now = Math.floor(Date.now() / 1000);
    const jwt1 = signTestJwt({ iss: "Upstash", exp: now + 60, body: bodyHash }, secret);
    const jwt2 = signTestJwt({ iss: "Upstash", exp: now + 60, body: bodyHash }, nextSecret);
    expect(verifyQStashSignature(jwt1, rawBody, { current: secret, next: nextSecret }).ok).toBe(true);
    expect(verifyQStashSignature(jwt2, rawBody, { current: secret, next: nextSecret }).ok).toBe(true);
  });

  it("rejects tampered body, expired token, or missing header", () => {
    const now = Math.floor(Date.now() / 1000);
    const valid = signTestJwt({ iss: "Upstash", exp: now + 60, body: bodyHash }, secret);
    const expired = signTestJwt({ iss: "Upstash", exp: now - 10, body: bodyHash }, secret);
    expect(verifyQStashSignature(undefined, rawBody, { current: secret }).ok).toBe(false);
    expect(verifyQStashSignature(valid, JSON.stringify({ scheduledOrderId: "sch_evil" }), { current: secret }).ok).toBe(false);
    expect(verifyQStashSignature(expired, rawBody, { current: secret }).ok).toBe(false);
    expect(verifyQStashSignature("bad.jwt", rawBody, { current: secret }).ok).toBe(false);
  });
});

describe("Hybrid BM25 + Vector RRF Search", () => {
  it("ranks semantic culinary synonyms and typo queries accurately", () => {
    const docs = [
      { id: "r_dosa", text: "Tiffin Junction South Indian Masala Dosa Idli Sambar Rava Upma breakfast", spiceHint: 2, baseScore: 8 },
      { id: "r_sweet", text: "Desi Cafe Desserts Gulab Jamun Fruit Custard Halwa sweet treat", spiceHint: 0, baseScore: 8 },
      { id: "r_sea", text: "Coastal Point Seafood Crab Masala Fish Fry Prawn Curry coastal", spiceHint: 4, baseScore: 8 },
    ];
    const sweetScores = computeHybridRrfScores("sweet desert meetha", docs);
    expect(sweetScores.get("r_sweet")!.rrf).toBeGreaterThan(sweetScores.get("r_dosa")!.rrf);
    expect(sweetScores.get("r_sweet")!.rrf).toBeGreaterThan(sweetScores.get("r_sea")!.rrf);

    const morningScores = computeHybridRrfScores("light morning tiffin", docs);
    expect(morningScores.get("r_dosa")!.rrf).toBeGreaterThan(morningScores.get("r_sweet")!.rrf);
    expect(morningScores.get("r_dosa")!.rrf).toBeGreaterThan(morningScores.get("r_sea")!.rrf);

    // Dense embeddings carry positive cosine similarity for related typo variants
    const simDesert = cosineSimilarity(
      computeDenseEmbedding("desert"),
      computeDenseEmbedding("dessert gulab jamun")
    );
    const simUnrelated = cosineSimilarity(
      computeDenseEmbedding("desert"),
      computeDenseEmbedding("crab prawn coastal")
    );
    expect(simDesert).toBeGreaterThan(simUnrelated);
  });
});
