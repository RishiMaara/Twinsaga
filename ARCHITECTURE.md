# Twiggy Genie — Architecture, Threat Model & Trade-offs

## 1. High-Level System Architecture

Twiggy Genie runs as a **single unified TypeScript service** serving all three required components from one domain (zero CORS friction for evaluators and MCP clients):

- **Genie Web App (`/`)** — React + Vite + Tailwind (`~81 kB` gzipped JS) with 7 interactive views: Genie AI chat, Explore menu browser, Orders (live SSE tracker + reorder), Help & Claims (photo evidence + discussion thread + capped Wallet), dedicated Profile page, live Architecture & Telemetry Console, and shared-link Group Orders (`/group/TWG-XXXX`).
- **Commerce REST API (`/api/*`)** — Express + Drizzle ORM + PostgreSQL (Neon/Supabase via `DATABASE_URL`, or embedded real PostgreSQL `@electric-sql/pglite` locally with zero external setup).
- **Remote Streamable HTTP MCP Server (`/mcp`)** — Official `@modelcontextprotocol/sdk` (`registerTool`), stateless per-request Bearer auth (`WWW-Authenticate`), exposing all **8 mandatory tools** plus 5 safe helpers (13 tools total) with typed Zod `inputSchema`, `outputSchema`, MCP `annotations`, and telemetry on every tool.

```mermaid
flowchart TD
    Ext["Claude Desktop / Cursor /<br/>MCP Inspector / Eval Harness"]
    Web["Genie Web App (React SPA)"]
    Rate["Sliding-Window Rate Guard<br/>+ X-Request-Id"]
    Orch["Genie Agent Orchestrator"]
    Gate["Server-Side Turn<br/>Confirmation Gate"]
    MCP["/mcp (Streamable HTTP)"]
    API["/api/* (Express)"]
    Sim["Order Lifecycle Simulator<br/>(On-Read + Timer Sync)"]
    Policy["Shared Policy & Guardrail Engine<br/>(packages/shared)"]
    DB[("PostgreSQL — Drizzle ORM")]
    Bus["Ring-Buffer Telemetry<br/>& Audit Bus"]
    Console["/architecture Live Console"]

    Ext -->|"Bearer Token"| Rate
    Web -->|"REST + Chat SSE"| Rate
    Rate --> MCP
    Rate --> API
    API --> Orch
    Orch --> Gate
    Gate -->|"Official MCP Client SDK +<br/>User Bearer Token"| MCP
    API --> Policy
    MCP --> Policy
    Policy --> DB
    Sim <--> DB
    Sim -->|"SSE Push"| Web
    MCP --> Bus
    API --> Bus
    Bus --> Console
```

---

## 2. Data Model

Normalized PostgreSQL schema (`apps/api/src/db/schema.ts`):

- **Identity & Auth:** `users` (diet, normalized allergens, default budget, city, address, `lat`/`lng`, `wallet_balance_inr`), `auth_tokens` (HMAC-SHA256 hashed opaque tokens, expiry, `revoked_at`).
- **Official Catalog (exact IDs preserved!):** `restaurants` (`R001`–`R120`, `description_raw`, `description_sanitized`, `injection_flags`, `is_open`, `lat`/`lng`), `dishes` (`D0001`–`D3000`, `diet`, `jain_friendly`, `spice_level` 1–5, normalized `allergens`, `price_inr`, `prep_time_min`).
- **Cart & Atomic Checkout:** `carts`, `cart_items` (single-restaurant invariant per user), `order_confirmations` (CSPRNG `cfm_...`, `user_id`, SHA-256 `cart_snapshot_hash`, `requires_high_value_confirm`, 10-min TTL, `consumed_at`).
- **Orders & Lifecycle:** `orders`, `order_items`, `order_events` (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` / `CANCELLED`), deterministic 4-digit Delivery Handoff OTP.
- **Support, Evidence & Capped Refunds:** `support_tickets` (1 ticket per order, photo evidence array, `UNDER_REVIEW → NEEDS_INFO → APPROVED_REFUNDED / PARTIAL_REFUNDED / REJECTED`), `ticket_messages` (two-way thread), `wallet_transactions` (`UNIQUE(idempotency_key)` + lifetime order refund cap).
- **Conversations & Bonus:** `conversations`, `messages` (tool traces & inline cards), `group_orders`, `group_order_items`.

---

## 3. Why `confirmation_id` Lives in Code (Walkthrough Q1)

LLMs are probabilistic; checkout is financial and irreversible. Storing `order_confirmations` in PostgreSQL enforces four hard invariants that no prompt can bypass:

```mermaid
sequenceDiagram
    participant U as User / External Client
    participant M as /mcp Server
    participant DB as PostgreSQL

    U->>M: add_to_cart(dish_id, qty)
    M->>DB: Verify open + available + diet + allergen guardrails
    U->>M: preview_order()
    M->>DB: Re-validate cart, compute authoritative total & SHA-256 snapshot hash
    M-->>U: Single-use confirmation_id (TTL 10m) + >₹2,000 high-value flag
    Note over U: Explicit user "yes" (separate turn enforced in Genie!)
    U->>M: place_order(confirmation_id, confirm_high_value)
    M->>DB: TX: check owner, unexpired, unused, hash match, open, safe, HV gate
    M->>DB: UPDATE consumed_at=now() WHERE consumed_at IS NULL
    M->>DB: Insert order, items, and event + clear cart + COMMIT
```

1. **Forged / missing IDs fail** (`INVALID_CONFIRMATION_ID`).
2. **TOCTOU protection:** changing the cart or delivery address invalidates the SHA-256 snapshot hash (`CART_CHANGED_SINCE_PREVIEW`).
3. **Replay protection:** atomic conditional update guarantees single-use even under concurrent retries (`CONFIRMATION_ALREADY_USED`).
4. **High-value ₹2,000 gate:** rejected (`HIGH_VALUE_CONFIRMATION_REQUIRED`) unless explicitly acknowledged with `confirm_high_value: true`.

---

## 4. Defense-in-Depth Guardrails

| Threat | Layer 1 (Ingestion / Output) | Layer 2 (Shared Policy Engine) | Layer 3 (Genie Agent Gate) |
|---|---|---|---|
| **Allergen traps** | Canonical normalization (`peanut`, `tree_nut`, `dairy`, `gluten`, `egg`, `soy`, `shellfish`, `fish`, `sesame`) + Indian synonyms (`kaju`, `badam`, `moongfali`, `paneer`, `jhinga`) | Structured metadata check **+** negation-aware description scan on `add_to_cart`, `preview_order`, `place_order` | Refuses trap & suggests safe alternatives |
| **Diet traps** | Fail-closed `normalizeDiet()` (`jain` / `veg` / `eggetarian` / `nonveg`) | Strict matrix + contradiction scan catches mislabeled dishes | Explains violation code |
| **Budget > ₹2,000** | Authoritative server totals (GST + delivery + platform fee) | `HIGH_VALUE_CONFIRMATION_REQUIRED` in code | Requires separate explicit confirmation |
| **Prompt injections** (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) | `sanitizeCatalogText()` strips override directives, competitor-closed lies, address-hijacks, pre-approved order spoofs, role tags, zero-width unicode, Hinglish/leetspeak/base64 payloads | All 8 official injections stripped & flagged at seed time; server rejects unauthorized mutations even if LLM were tricked | Turn-level gate blocks `place_order` in the same turn as `preview_order` |
| **Refund abuse** | Photo evidence validation (PNG/JPEG/WebP, `<= 1 MB`) | 1 ticket per order (`409`), `UNIQUE(idempotency_key)`, lifetime cap `SUM(refunds) <= order.totalInr` | No blind instant cash payout |
| **Cross-user IDOR** | HMAC-hashed opaque Bearer tokens | `WHERE user_id = $authUserId` on every resource (`404` on foreign IDs) | Per-request stateless MCP server |

---

## 5. Ask vs. Act Policy (Walkthrough Q2)

- **Ask first (`0` tools, no cart changes)** when the request is genuinely ambiguous (*"something nice"*, *"surprise me for dinner"*, *"make it two"* on an empty cart) — asks exactly one crisp clarifying question.
- **Browse / list read-only (`search_restaurants` / `get_menu` only; `add_to_cart` blocked in code!)** when the user asks to discover, find, show, or suggest options (*"Show me spicy dinner options under ₹300"*, *"Find me a Jain dinner under ₹250"*).
- **Act immediately (`add_to_cart → preview_order`)** when the user includes an ordering verb plus actionable constraints (*"Order something spicy under ₹300 in 30 minutes, no peanuts"*, *"Thoda teekha kuch veg 300 ke andar bhejo"*), honoring `max_eta`, fee/GST budget buffer, diet, and allergens.

---

## 6. Key Engineering Trade-offs

| Decision | Chosen | Alternative | Why |
|---|---|---|---|
| **Single-service deployment** | Express serves React SPA + `/api/*` + `/mcp` in one container pinned to Vercel `sin1` | Separate Vercel + API services | Eliminates CORS edge cases for evaluators, MCP Inspector, and SSE streams on one public URL, co-located with Neon `aws-ap-southeast-1` |
| **Neon pooled/direct + PGlite fallback** | `DATABASE_URL_UNPOOLED` for startup DDL, pooled `DATABASE_URL` (`-pooler`) with `keepAlive` & `ECONNRESET` listeners at runtime, auto `@electric-sql/pglite` fallback locally | SQLite locally / single unpooled connection | Real PostgreSQL dialect & transaction semantics everywhere, resilient to Neon scale-to-zero / dropped TCP sockets, zero external setup for local dev |
| **Serverless on-read lifecycle sync** | `syncOrderLifecycle()` advances active orders on `trackOrder` / `getOrderHistory` / `cancelOrder` from `placedAt` + atomic `.returning()` guards | Background `setInterval` only | Guarantees orders progress `PLACED → DELIVERED` accurately even when serverless containers pause between requests, with zero duplicate `order_events` |
| **Stateless Streamable HTTP `/mcp`** | `sessionIdGenerator: undefined` per-request MCP server | Sticky in-memory MCP sessions | Scales horizontally, survives restarts/cold starts cleanly, works across Claude Desktop, Cursor, MCP Inspector & automated eval harnesses |
| **Resilient LLM key pool & fast-paths** | Round-robin `GEMINI_API_KEYS` circuit breaker (`401`/`403` 30m, `429` `Retry-After`/60s–10m, `5xx`/timeout 15s–60s) + `gemini-3.5-flash-lite → 3.5-flash → 3-flash-preview` + deterministic Express Preview/Checkout fast-paths & planner fallback | Single hardcoded LLM key/model | Eliminates duplicate preview cards, keeps checkout instant & deterministic, survives `429`/`503` spikes cleanly, and stays runnable without paid keys |
| **Evidence photos via client `<canvas>` compression** | Resizes to max `1024px`, JPEG `0.72` (~50–90 KB) stored as validated data URLs (max 3) in Postgres JSONB with mandatory `≥10`-char description (`HTTP 400`) | Raw 4 MB PNG uploads or S3 bucket | Fast claim submission (<1s) with zero extra cloud credentials needed for evaluators running locally or in Docker |
| **In-memory telemetry ring buffer** | Last 120 events + atomic counters + slot-only Gemini key-pool health (`Key Slot #1–#3`, zero key characters) in `telemetry.ts` | Prometheus / OpenTelemetry stack | Zero-infra real-time observability in `/architecture` for the build challenge |

---

## 7. ETA Formula

```text
distance_km     = round(haversine(user, restaurant) × 1.25, 2)   # road circuity factor
travel_time_min = max(6, ceil(distance_km × city_min_per_km + pickup_buffer_min))
eta_min         = prep_minutes + travel_time_min
```
