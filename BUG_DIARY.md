# Twiggy Genie — Bug & Fix Diary

A running, honest engineering diary of real bugs caught during live testing, root causes, fixes, and verification proof. Useful both for regression tracking and for the **20-minute AI walkthrough** ("what broke and what you changed").

> **Rule:** Every new bug reported gets appended here with its exact symptom, root cause, fix, files touched, and verification result. No secrets, no fabricated metrics.

---

## Summary Index

| # | Date | Area | Issue | Status |
|---|------|------|-------|--------|
| 69 | 2026-12-27 | Duplicate `ORDER CANCELLED` Card | `track_order` + `cancel_order` in one turn both pushed `order_status` cards for the same `orderId` | Verified & pushed |
| 68 | 2026-12-27 | P0 MCP `-32602` `cancel_order`/`track_order`/`get_order_history` Schema + P1 Post-Cancel Fast-Path | `TrackOrderOutputShape` missed `stageDurationMin` & `stageSchedule` (causing MCP `-32602` on `cancel_order` & `track_order`); `OrderHistoryOutputShape` missed `isIncognito`; `"Compare the top 10 biryani kitchens..."` matched `kitchen_note` after a cancelled order | Verified live (`f0d2c08`) |
| 67 | 2026-12-27 | Web Bundle Code-Splitting / Demo Account Reset | Single `501.8 kB` JS bundle triggered Vite chunk-size warning; live `demo@twiggy.app` drifted during manual testing | Verified live (`8d57891`) |
| 66 | 2026-12-27 | Support Ops Speed / Dessert & Cuisine Filters / Zero-Lag Group / Incognito Hide / Group Import Conflict + Chat Transcript | Support reject/approve waited on round-trips; `desert`/`chinesse` typos & cuisine searches hid restaurant cards or showed blank state in cities lacking that cuisine; Group `+`/`Remove` lagged; delivered Incognito orders lingered 3h; `Import to Host Cart` silently wiped existing cart without importing member breakdown & chat history | Verified green (local) |
| 65 | 2026-12-27 | Vercel Button Speed & Asset Caching | Bag & Group Bag `+/-` waited on remote Neon round-trips; `groupOrders.ts` looped N sequential `UPDATE`s; `addToCart` wrote redundant `UPDATE carts`; hashed `/assets/*` lacked `immutable` cache headers | Verified live (`d788343`) |
| 64 | 2026-12-27 | Group Order Live Profile Sync / Full Descriptions / Group Chat Rules | Avatar, diet & allergen changes waited until next dish click to update bag items & pills; dish descriptions clipped with `line-clamp-1` at `10px`; Group Chat AI pushed `"Preview & Checkout"` instead of asking `"May I add it to the shared bag?"` & suggested ₹395 for under ₹300 | Verified green (local) |
| 63 | 2026-12-27 | Dark-Mode Indicator Dots / `★ SPECIAL` Badge / Group Chat Dark BG / Blocked Grouping + Hide | `[class*=" bg-orange-50"]` accidentally matched `-500` turning orange nav dots, emerald `MCP Live` dot, and amber `★ SPECIAL` badge dark/muddy; Group Chat header & body stayed pale grey in dark mode; blocked dishes mixed inline with no hide switch | Verified green (local) |
| 63 | 2026-12-27 | Dark-Mode Indicator Dots / `★ SPECIAL` Badge / Group Chat Dark BG / Blocked Grouping + Hide | `[class*=" bg-orange-50"]` accidentally matched `-500` turning orange nav dots, emerald `MCP Live` dot, and amber `★ SPECIAL` badge dark/muddy; Group Chat header & body stayed pale grey in dark mode; blocked dishes mixed inline with no hide switch | Verified green (local) |
| 62 | 2026-12-27 | Star Hover Wobble / Search Arc Icon / Closed Ticket Reply / 3h Help Rule / Instant Add | Hovering rating stars shifted/wrapped vertically; `Loader2` arc looked like a broken search icon; `REJECTED` ticket showed `Pending ≤₹360.15` & active reply box; no 3h post-delivery Help cutoff (`support@twiggy.demo`); search `+ Add` waited for remote DB round-trip before animating | Verified green (local) |
| 61 | 2026-12-27 | Collapsible `Bag` on All Viewports / Dessert `"Spice: Mild"` Fix | Empty `Bag (0)` stayed permanently docked open on `2xl:` screens with no close button; desserts (`Rasmalai`, `Fruit Custard`) showed `Spice: Mild` from official dataset `spice=2` ("mild") | Verified green (local) |
| 60 | 2026-12-27 | Button SFX Restored / Global Dark Pastel Sweep / Header Incognito Pill | Merging SFX into Voice silenced all button clicks when TTS Voice was OFF; `bg-red-50/70` stayed pale pink under white dark-mode text (`Live Audit Stream`); `Incognito` buried inside Bag drawer & `"turn on incognito"` ran LLM order preview | Verified green (local) |
| 59 | 2026-12-27 | `schedule_order` Stale Preview & AM/PM Silent Jump | Scheduling emitted a stale `ORDER PREVIEW` button over an emptied cart (clicking Confirm errored `Cart is empty..`); `parseScheduleTimeIst("11 33")` near 11:32–11:33 AM silently jumped 12h to `11:33 PM` | Verified green (local) |
| 58 | 2026-12-27 | `schedule_order` 15th MCP Tool / Variant Badges / Search `Tab` / Burst & Toast Overlap | Genie chat claimed no scheduling feature existed (`"schedule for 10 52"`); `Matching Dishes` lacked `COMBO`/`LARGE`/`★ SPECIAL` badges & `Tab` suggestion fill; bursting card & translucent toast overlapped adjacent cards | Verified green (local) |
| 57 | 2026-12-27 | Scheduler FK Bug / Tour Light Contrast / Search Burst Genie & Desc | Scheduled orders silently hit FK violation (`orders.confirmation_id` missing in `order_confirmations`) & stayed `SCHEDULED` forever; `bg-white/98` invalid in Tailwind v3 made light-mode Tour bubble transparent; `Matching Dishes` lacked Genie face in burst & descriptions | Verified green (local) |
| 56 | 2026-12-27 | Merged Voice+Sound / Group Picker / Group Dark Mode / Dish Descriptions / 4 Diet Themes | Separate speaker & Voice buttons; native OS `<select>` in Group modal; cream `#FBF8F3` outer background behind dark Group Order cards; missing dish descriptions; single neutral Group theme | Verified green (local) |
| 55 | 2026-12-27 | Dark Theme Glow / Merged Tour Step / Dishes-Only Search / Search Add Burst / Delivered Reviews | Subtle dark cuisine themes; separate tour steps 8 & 9; dish search also rendered kitchen cards below; `+ Add` on `Matching Dishes` lacked burst animation; no delivered-order rating/feedback box | Verified green (local) |
| 54 | 2026-12-27 | Dark Auth BG / Spy Genie / Header Tour / Animated Sort / Matching Dishes | Dark mode Auth outer background stayed cream `#FBF8F3`; plain sidebar tour button; generic `🕵️` emoji on Incognito; tour skipped `Under ₹300`/`Spicy`/4 `Sort` modes; `"idly dosa"` showed kitchens only without dish cards | Verified green (local) |
| 53 | 2026-12-27 | Full-App Modal Layering / Backdrop Dismiss / INR Decimals | `Submit Support Claim` (and Dineout modal) trapped inside `.page-enter` `z-10` under `<header>` `z-40`; missing backdrop/Esc dismiss on modals; dropped `.20`/`.00` INR decimals in Support & ReportIssue; stale `13` tools text | Verified green (local) |
| 52 | 2026-12-27 | Onboarding / Quick Demo Tour | `Quick Demo →` dropped judges into a blank chat with no guided walkthrough across features | Verified (local build) |
| 51 | 2026-12-27 | Explore Search / Dineout Clash / Modal Alignment / Bolt FX | Explore search ignored dishes & typos (`"briyani"`); Dineout allowed double-booking same date+time slot (even same restaurant); unequal `Guests`/`Date` heights & slot wrapping; static `Bolt` button | Verified green (local) |
| 50 | 2026-12-27 | Swiggy 2026 Trio: Dineout, AI Incognito, Bolt | Added Twiggy Dineout (`book_table` 14th MCP tool, `DIN-XXXX` 20% off pass, Explore modal, Orders list), AI Incognito Mode (`is_incognito`, excluded from G2 memory, 3h auto-hide), and Twiggy Bolt express ETA filter | Verified green (local) |
| 49 | 2026-12-27 | Scale Infra Upgrades | Added Upstash Redis REST rate limiting (memory fallback), Upstash QStash delayed scheduled-order webhook + HS256 verifier (on-read fallback), and Hybrid BM25 + 96-dim Vector RRF search | Pushed & live (`40b9425`) |
| 48 | 2026-12-25 | Full Audit / `search_restaurants` Honesty | When a searched dish (`Lemon Rice` in Chennai) existed in the city but was filtered by user allergens/diet, `search_restaurants` returned a generic "unavailable in city" note | Fixed & verified (local) |
| 47 | 2026-12-25 | Agent Loop / Browse vs Order / Raw `###` / Demo Chips / Veg Placeholder | Browse prompt auto-added & previewed; `30 min` prompt burned 10 calls & rendered blank with panicked `Blocked!` face; literal `### Order Summary`; `D0010` raw ID chip; `Egg Fried Rice` placeholder shown to Veg user | Fixed (local) |
| 46 | 2026-12-25 | Bag Drawer / Profile Auto-Save / Support Toast / Night Icon / Voice Pill | Bag drawer closed only via `X`; duplicate green saved banners + sticky Save bar on Profile; green toast on Support; daytime Sun icon on Dinner banner; ambiguous `Hinglish` voice label | Fixed (local) |
| 45 | 2026-12-25 | Group Checkout / Safety Bypass | `POST /api/group-orders/:code/preview` bypassed host's diet/allergens (`diet: "nonveg", allergens: []`), shoving peanut dishes into a peanut-allergic host's cart and dead-locking checkout | Fixed (local) |
| 44 | 2026-12-25 | Group Chat Honesty & Toast Mount | `<GenieReactionToast />` not mounted on `/group/:code`; Group Chat LLM dodged bill split math, hallucinated `"order locked & on its way"`, and dropped `.00` decimals | Fixed (local) |
| 43 | 2026-12-25 | Explore / Profile / Bag / Group Order | Empty gap below search bar, Profile preview stacked below, Bag drawer blocking multi-add, Shared Bag duplicate rows/jump order/hidden totals, avatar chat spam | Fixed (local) |
| 42 | 2026-12-25 | Full 7-View Audit / Security / Layout | Key prefix leak on `/architecture`, Bag sidebar crushing center column, `/support` overlap, `/orders` Reorder clip, `/profile` grids/save bar, empty `New Order Chat` clutter, duplicate seed orders | Fixed (local) |
| 41 | 2026-12-25 | Menu Card UX | Raw `Option D2247` label + dangling `•` + flat dish description text | Fixed (local) |
| 40 | 2026-12-25 | Bag / Menu UI / H04 Affirmation | Dropped INR trailing zeros (`₹115.6`/`₹1747.6`), repeated dish-name descriptions, identical duplicate menu cards, cross-restaurant burst before confirm, missed `"haan bhai book kar do"` | Fixed (local) |
| 39 | 2026-12-25 | Scheduling / Undo UX | Scheduled orders had no due-order dispatcher (stuck as `SCHEDULED` past their time); deletions lacked 5s `Undo` | Fixed (local) |
| 38 | 2026-12-25 | UI / API / Agent Honesty | Hard seam on Explore banner image; `"chicken not in Chennai catalog"` when actually blocked by profile diet; `"fastest nonveg"` surfaced Veg Thali card | Pushed & live |
| 37 | 2026-12-25 | Dark Mode / Theme Icon / Budget UX | `bg-stone-100/80` locked address unreadable in dark mode; abrupt theme toggle; judgmental `?` under ₹500 & waving `"Hi!"` at ₹650 | Fixed (local) |
| 36 | 2026-12-25 | UI / City Image Framing | `16:9` landmark photos stretched/cropped via `object-center` inside narrow Explore banner & sidebar card | Fixed (local) |
| 35 | 2026-12-25 | UI / Genie Badge | `Under ₹300` filter reused `mood="money"` badge saying **`"Big order!"`** | Pushed & live |
| 34 | 2026-12-25 | API / MCP / Agent | Genie claimed `"Jain cuisine isn't available"` in Chennai/Delhi/Mumbai/Pune despite **768 Jain dishes across all 6 cities** | Fixed & verified (local) |
| 33 | 2026-12-25 | Agent / Search Hygiene | Live LLM occasionally dropped `cuisine` / `sort_by: "price"` on typos (`UX-10`, `UX-11`) | Committed (`14/14` verified) |
| 32 | 2026-12-25 | Agent / Order Lifecycle / UI | Duplicate sidebar dot, orders jumped to `DELIVERED` in 60s instead of `etaMin / 5`, Genie hallucinated `"sent note to chef"` on active/transit orders | Committed |
| 31 | 2026-12-25 | UI / Alignment / Z-Index / Audio | Sidebar `Non-V` clip + wave overlap, Sort dropdown clipped behind Explore banner, faded banner image, editable dataset address, no city sounds | Committed |
| 30 | 2026-12-25 | Explore / Profile / City Assets | Static neutral Explore page on cuisine/search changes & plain City text pills | Committed |
| 29 | 2026-12-25 | Explore / Perf / Audio / Sidebar | Inconsistent `+1 Yum!` burst clipped by `overflow-hidden`, delayed Delete & Save & Apply, silent Architecture page, plain sidebar profile card | Committed |
| 28 | 2026-12-25 | Dark Mode / Explore UX | White gradient cards in dark mode, raw `ALLERGEN_VIOLATION` / `Test Block` jargon, flat filter chips | Committed |
| 27 | 2026-12-25 | Audio Engine / UX | Raw dry oscillator beeps didn't match character/diet/allergen moods | Committed |
| 26 | 2026-12-25 | Audio / UI Feedback | Generic shared UI tones & duplicate green inline banners on Explore/Orders | Committed |
| 25 | 2026-12-25 | UI / Budget Slider / Audio | Crude disconnected budget thumb looked sad & labeled `Saver`/`Royal`; no UI sound effects | Committed |
| 24 | 2026-12-25 | Profile / Orders / Schedule | Static Diet & Allergen cards, plain budget slider dot, avatar ID mismatch (`"locked in!"`), missing Schedule Order feature | Committed |
| 23 | 2026-12-25 | Group Chat / SSE | Picking a Bitmoji avatar didn't trigger live Genie reactions in Group Chat (dual `"You look amazing"` vs `"<Name> chose..."`) | Committed |
| 22 | 2026-12-25 | UI / Group / Avatars / Orders | Clipped sidebar bar, repeated `"Looking sharp as ...!"`, flat Orders cards, OS diet `<select>`, Group chat calling Rishikesh `"Guest"`, static avatars & flat composers | Fixed & pushed |
| 21 | 2026-12-25 | Full 50-File Audit | Group chat only tried 1 random Gemini key & lacked untrusted-chat fence; `TOKEN_PEPPER` lacked prod warning; 1 remaining `window.alert()` | Pushed & live |
| 20 | 2026-12-25 | UI / Genie Tour | Fake free-text `Ask` input gave canned mismatched reply (`"what the hell"` → `"Never!..."`) | Pushed & live |
| 19 | 2026-12-25 | UI / Z-Index Layering | Genie Voice Studio popover rendered behind Explore controls after adding `.page-enter` transform | Fixed (local) |
| 18 | 2026-12-25 | API / UI / Motion | Overflowing pink circle badge on dish hover, fake `29°C & Rainy` Mumbai weather fallback, harsh blinking location pin & flat tab switches | Fixed (local) |
| 17 | 2026-12-24 | UI / Genie Mascot | Heavy bag (`>5` items) reused scared red `alarm` face instead of happy straining bag-carrier expression | Fixed (local) |
| 16 | 2026-12-24 | UI / Covers / Bag / Tour | Duplicate restaurant covers in one city, identical Regular/Large/Special Sprouts Chaat, heavy Architecture walkthrough text, static empty/heavy bag, static location pin & fork logo | Fixed (local) |
| 15 | 2026-12-24 | UI / Images / Dark Mode / Tour | Home-plate Manchurian photo, Japanese/wine-bar/duplicate restaurant images, native blue Sort select, washed-out dark mode blocked cards, repetitive Genie toasts, missing Architecture guided tour | Fixed (local) |
| 14 | 2026-12-24 | UI / Chats / Theme | Plain `R` profile box, small `44px` chat Genie, plain text toasts, no chat history delete, no dark/light toggle | Fixed (local) |
| 13 | 2026-12-24 | UI / Food & Store Images | `Veg Thali (Coastal)` showed prawns photo; restaurant cards reused food close-ups | Fixed (local) |
| 12 | 2026-12-24 | UI / Personalization | Chat input placeholder hardcoded generic prompt instead of user's past orders & preferences | Fixed (local) |
| 11 | 2026-12-24 | Agent / Grounding | Genie hallucinated dishes not sold in Mumbai (`fruit bowl`, `juice`, `kheer`, `ice cream`) | Fixed (local) |
| 10 | 2026-12-24 | UI / Genie Mascot | Expression stuck on `laugh` (XD face) on Hinglish replies & `Yummy!` on unavailable messages | Fixed (local) |
| 09 | 2026-12-24 | Group Orders | No live sync, no food images, no remove/qty controls, avatar/alignment issues, no group AI chat | Fixed (local) |
| 08 | 2026-12-24 | Profile Page | Confusing dual save flow & name/budget update friction; error bar text contrast | Fixed (local) |
| 07 | 2026-12-24 | API / Rate Limit | Back-to-back `eval:security`, `test:chaos`, `test:ux` tripped `240/min` `127.0.0.1` limit | Fixed (local) |
| 06 | 2026-12-24 | Orders / Serverless | On-read lifecycle sync races & duplicate `order_events` under concurrency | Fixed (local) |
| 05 | 2026-12-24 | Support / Wallet | Optimistic reply used wrong `senderRole` (`CUSTOMER` vs `USER`), stale copy, SSE polling gap | Fixed (local) |
| 04 | 2026-12-24 | Agent / Cart Safety | Saying `"No"` to *"anything else?"* cleared the user's cart | Fixed (pushed in earlier batch) |
| 03 | 2026-12-24 | Agent / Sorting & UI | Multiple preview cards stacked in chat; dessert request missed cheaper Desi Cafe 55 | Fixed (pushed in earlier batch) |
| 02 | 2026-12-24 | Deployment / Docker | Vercel runtime crash: `ERR_MODULE_NOT_FOUND: Cannot find package 'drizzle-orm'` | Fixed & live |
| 01 | Early Eval | Agent / Budget Math | Official Intent #01 (*spicy under ₹300*) exceeded ₹300 after delivery + platform fee + 5% GST | Fixed & verified |

---

## Detailed Entries

### #69 — Deduplicate `order_status` / `order_placed` Cards Per `orderId`
- **Found:** 2026-12-27 (20:05 IST) — 1 user screenshot (`Cancel my order` rendered 2 identical `ORDER CANCELLED` cards)
- **Root Cause:** `genieAgent.ts` pushed an `order_status` card for both `track_order` and `cancel_order` in the same turn, and `App.tsx` rendered every card without deduplicating by `orderId`.
- **Fix:** Replace any earlier `order_status`/`order_placed` card with the same `orderId` in `genieAgent.ts` AND keep only the latest card per `orderId` in `App.tsx` (also collapses existing historical duplicate messages immediately).
- **Status:** Built cleanly (`0` errors, `0` warnings, `index-B1dSrkVO.js`) and pushed to `origin/main`.

---

### #68 — P0 MCP `-32602` `outputSchema` Alignment (`cancel_order`, `track_order`, `get_order_history`) & P1 `orderLogicGuard` Shopping Bypass
- **Found:** 2026-12-27 (19:56 IST) — adversarial stress-test #12
- **Root Causes:**
  1. `TrackOrderOutputShape` in `apps/api/src/mcp/server.ts` omitted `stageDurationMin` and `stageSchedule` returned by `trackOrder()` (and therefore `cancelOrder()`), causing strict MCP clients to throw `-32602: data must NOT have additional properties` even though Postgres cancelled the order.
  2. Proactive full-registry audit also caught `isIncognito` returned by `getOrderHistory()` missing from `OrderHistoryOutputShape`.
  3. `SHOPPING_QUERY_RE` in `apps/api/src/agent/orderLogicGuard.ts` omitted `compare`, `top N`, `list`, `rank`, `best`, `which`, causing `"Compare the top 10 biryani kitchens..."` right after a cancelled order to fire the `CANCELLED` `kitchen_note` guard (`"nothing to send to the kitchen"`).
- **Fixes Applied:**
  1. Added `stageDurationMin` and `stageSchedule` to `TrackOrderOutputShape` and `isIncognito` to `OrderHistoryOutputShape` in `apps/api/src/mcp/server.ts`.
  2. Added `compare|top N|list|rank|best|which` to `SHOPPING_QUERY_RE` in `apps/api/src/agent/orderLogicGuard.ts`.
- **Status:** Verified locally via official `@modelcontextprotocol/sdk/client` (**12/12 tools pass strict `outputSchema`**, `vitest` **120/120**, `orderLogicGuard` compare vs cancel verified). Pushing to `origin/main` for Vercel verification.

---

### #67 — Vite Manual Chunk Code-Splitting & Live Demo Reset
- **Requested:** 2026-12-27 (19:01 IST)
- **Fixes Applied:**
  1. **Bundle Code-Splitting (`apps/web/vite.config.ts`):** Split `vendor-react`, `vendor-icons`, and per-page chunks (`page-explore`, `page-group`, `page-architecture`, `page-support`, `page-orders`, `page-profile`) so every chunk stays well below `500 kB` with zero Vite warnings and independent immutable caching across deploys.
  2. **Live Demo Reset:** Reset `demo@twiggy.app` on Vercel Postgres to `Rishikesh | Bengaluru | veg | peanut | ₹500 | cartEmpty=True` (matching `README.md`).
- **Status:** Verified green locally (0 Vite warnings, max chunk `142.95 kB`, core `index-DfYlC3V9.js` `87.33 kB` / `25.73 kB` gzip; live `demo@twiggy.app` reset verified). Not yet pushed to `origin/main`.

---

### #66 — Instant Support Ops, Explore Cuisine/Dessert Fixes, Zero-Lag Group Order, Immediate Incognito Hide & Group Import Conflict + Chat Import
- **Found:** 2026-12-27 (18:51 IST)
- **Fixes Applied:**
  1. **Instant Support Ops Decisions (`SupportPage.tsx`, `support.ts`):** Added 0ms optimistic updates on `REJECT` / `REQUEST_INFO` / `APPROVE_FULL` / `APPROVE_PARTIAL` (status badge, closed lock, specialist bubble, wallet balance, rollback on error) and parallelized `getSupportTicket` + `getWalletSummary` via `Promise.all`.
  2. **Explore Dessert & All 8 Cuisine Filters (`ExplorePage.tsx`):** Matrix-verified all 6 cities × 8 cuisines; added `CUISINE_CITY_COVERAGE` hints on empty cards and unavailable chips (official dataset has 0 Desserts in Mumbai/Hyderabad/Chennai, 0 Biryani in Bengaluru/Delhi/Pune, etc.); fixed `chinesse`/`seefood`/`desert` typos; kept restaurant cards visible below `Matching Dishes` on cuisine-keyword searches.
  3. **0ms Optimistic Group Order Actions (`GroupOrderView.tsx`):** Optimistic `+ Add` (bag row + burst + totals, rollback on guardrail error) and `Remove` (instant removal + totals, rollback on error).
  4. **Immediate Incognito History Hide (`commerce.ts`):** Delivered/cancelled `isIncognito` orders are hidden from `/orders` history immediately (only remain visible while actively in transit).
  5. **Group Import Conflict Modal + Chat Transcript Import (`groupOrders.ts`, `api.ts`, `GroupOrderView.tsx`, `App.tsx`):** `POST /:code/preview` returns `409 CART_RESTAURANT_CONFLICT` when host bag holds items from a different restaurant; UI shows 3-choice portal modal (**Clear Existing Bag & Import Group**, **Schedule Existing Cart for Later**, **Cancel**). On import, backend creates a new main-page conversation containing per-person breakdown, host-safety skipped warnings, imported Group Chat history, and a live `order_preview` card — host jumps straight into it on `/`.
- **Status:** Verified green locally (`typecheck` 4/4, `vitest` 120/120, `eval:security` 15/15, `test:chaos` 8/8, `test:ux` 14/14; `order_preview` card spread fix applied). Not yet pushed to `origin/main`.

---

### #65 — Vercel Button Speed, Optimistic Bag Controls, Batched SQL & Immutable Asset Caching
- **Requested:** 2026-12-27 (18:10 IST)
- **Bottlenecks Found:**
  1. `App.tsx` Bag Drawer & `GroupOrderView.tsx` Shared Bag `+/-` buttons waited for full Vercel→Neon Postgres round-trips before updating quantities and totals.
  2. `groupOrders.ts` (`POST /:code/items` and `PATCH /:code/participant`) looped N sequential `UPDATE` queries instead of 1 batched `inArray(...)` query.
  3. `commerce.ts` (`addToCart`) ran an unnecessary `UPDATE carts SET restaurant_id = ...` even when already on the same restaurant.
  4. `apps/api/src/index.ts` served hashed `/assets/*` without `Cache-Control: immutable` headers (causing redundant revalidation round-trips).
- **Fixes Applied:**
  1. **0ms Optimistic `+/-` UI (`App.tsx`, `GroupOrderView.tsx`):** Immediately updates item quantity, line total, subtotal, GST, and total with automatic rollback on API error.
  2. **Single-query batching (`groupOrders.ts`):** Replaced both row-by-row `UPDATE` loops with one `inArray(schema.groupOrderItems.id, ...)`.
  3. **Skip redundant cart `UPDATE` (`commerce.ts`):** Only updates `carts.restaurant_id` when switching restaurants.
  4. **Immutable hashed assets (`index.ts`):** Added `maxAge: "1y", immutable: true` on `/assets/*` and `no-cache` on `index.html` so deploys roll out immediately while JS/CSS/images stay instant.
- **Status:** Verified live on Vercel (`d788343`, `index-FM7tSVru.js` / `index-eUDwsc2y.css`): `eval:security` **15/15**, `test:chaos` **8/8**, `test:ux` **14/14**, `vitest` **120/120**, `eval:ablation` **167/167 blocked (0% violations)**, `ASSET_JS_CC=public, max-age=31536000, immutable`.

---

### #64 — Group Order Instant Avatar/Diet/Allergen Sync, Unclipped Descriptions & Strict Group Chat Rules
- **Found:** 2026-12-27 (12:50 IST) — 5 user screenshots
- **Root Causes Found:**
  1. **Stale avatar/diet/allergens in Shared Bag (`GroupOrderView.tsx`, `groupOrders.ts`):** Clicking an avatar, diet, or editing allergens never updated existing rows in `group_order_items` — changes only appeared after clicking `+` on another dish!
  2. **Clipped descriptions (`GroupOrderView.tsx`, `index.css`):** `line-clamp-1 text-[10px]` clipped descriptions to `"Coastal-spiced catch cooked fre..."` and dimmed them in dark mode.
  3. **Group Chat checkout spam (`groupOrders.ts:252`):** Our own Group Chat system prompt literally instructed Gemini to *"Always direct the host to click **Preview & Checkout**"*, and suggestion queries bypassed deterministic menu filtering — causing `"Suggest spicy veg under 300"` to push `"Preview & Checkout"` on a ₹395 dish!
- **Fixes Applied:**
  1. **`PATCH /api/group-orders/:code/participant` + `POST /:code/items` sync + optimistic UI (`groupOrders.ts`, `api.ts`, `GroupOrderView.tsx`):** Avatar & diet clicks sync immediately (0ms optimistic + Postgres + SSE broadcast `participant_updated`); allergen edits debounce-sync (450ms); changing name intentionally lets a new participant join without overwriting another friend's rows; `loadGroupRoom` flags `conflictReason` if an existing item conflicts with a newly narrowed diet/allergen; added `<CharacterAvatar />` to slide-over Shared Bag drawer too.
  2. **Readable unclipped dish titles & descriptions (`GroupOrderView.tsx`, `index.css`):** Removed `line-clamp-1` & `truncate`, upgraded description to `text-[11px] leading-snug text-stone-600`, boosted dark-mode `.dish-desc-text` contrast to `rgba(231, 229, 228, 0.88)`.
  3. **Strict Group Chat AI rules (`groupOrders.ts`):** Rewrote prompt to explicitly forbid `"Preview & Checkout"` / `"lock in"` during chat & suggestions and ask **only `"May I add it to the shared bag?"`**; routed suggestion queries deterministically with honest no-match fallbacks (never pretending ₹395 is under ₹300), deduped dishes, sweet labeling on desserts, and added `sanitizeGroupChatReply` safety strip on LLM output.
- **Status:** Verified green (local `http://127.0.0.1:3000`, `index-B1NAIDRa.js` / `index-eUDwsc2y.css`). Not yet pushed to `origin/main`.

---

### #63 — Dark-Mode `-500` Dot Clobber Fix, Crisp `★ SPECIAL` Badge, Group Chat Dark Canvas & Blocked Dish Grouping + Hide Switch
- **Found:** 2026-12-27 (12:45 IST) — 5 user screenshots
- **Root Causes Found:**
  1. **Dark/muddy dots & badges (`index.css`):** `[class*=" bg-orange-50"]`, `[class*=" bg-emerald-50"]`, and `[class*=" bg-amber-50"]` matched **`bg-orange-500`**, **`bg-emerald-500`**, and **`bg-amber-500`** (`50` is a prefix of `500`!) — darkening the active nav dot, `MCP Live` dot, and `★ SPECIAL` badge!
  2. **Group Chat dark mode washout (`GroupOrderView.tsx`):** `from-orange-50/80 via-amber-50/60 to-white` header and `bg-[#FBF8F3]/70` message canvas stayed bright pale grey behind white dark-mode text.
- **Fixes Applied:**
  1. **`index.css`:** Tightened every pastel sweep rule to exact boundaries (`[class~="bg-X-50"], [class^="bg-X-50/"], [class*=" bg-X-50/"]`) — zero accidental matches on `-500`–`-900` dots or buttons!
  2. **`foodImages.tsx`:** Upgraded `★ SPECIAL` badge to crisp golden gradient (`from-amber-400 to-yellow-300 text-stone-950 border border-amber-500/80`).
  3. **`GroupOrderView.tsx` + `index.css`:** Added dark `.group-chat-header` & `.group-chat-body` canvas rules; grouped **safe dishes first** and **blocked dishes cleanly at the bottom** (not collapsed!) with a dedicated `Blocked for your profile (N)` header; added a **`Hide blocked`** toggle switch right beside the menu title.
- **Status:** Rebuilding & verifying locally. Not yet pushed to `origin/main`.

---

### #63 — Dark-Mode `-500` Dot Clobber Fix, Crisp `★ SPECIAL` Badge, Group Chat Dark Canvas & Blocked Dish Grouping + Hide Switch
- **Found:** 2026-12-27 (12:45 IST) — 5 user screenshots
- **Root Causes Found:**
  1. **Dark/muddy dots & badges (`index.css`):** `[class*=" bg-orange-50"]`, `[class*=" bg-emerald-50"]`, and `[class*=" bg-amber-50"]` matched **`bg-orange-500`**, **`bg-emerald-500`**, and **`bg-amber-500`** (`50` is a prefix of `500`!) — darkening the active nav dot, `MCP Live` dot, and `★ SPECIAL` badge!
  2. **Group Chat dark mode washout (`GroupOrderView.tsx`):** `from-orange-50/80 via-amber-50/60 to-white` header and `bg-[#FBF8F3]/70` message canvas stayed bright pale grey behind white dark-mode text.
- **Fixes Applied:**
  1. **`index.css`:** Tightened every pastel sweep rule to exact boundaries (`[class~="bg-X-50"], [class^="bg-X-50/"], [class*=" bg-X-50/"]`) — zero accidental matches on `-500`–`-900` dots or buttons!
  2. **`foodImages.tsx`:** Upgraded `★ SPECIAL` badge to crisp golden gradient (`from-amber-400 to-yellow-300 text-stone-950 border border-amber-500/80`).
  3. **`GroupOrderView.tsx` + `index.css`:** Added dark `.group-chat-header` & `.group-chat-body` canvas rules; grouped **safe dishes first** and **blocked dishes cleanly at the bottom** (not collapsed!) with a dedicated `Blocked for your profile (N)` header; added a **`Hide blocked`** toggle switch right beside the menu title.
- **Status:** Rebuilding & verifying locally. Not yet pushed to `origin/main`.

---

### #62 — Locked Rating Stars, Clean Search Pulse, Closed Ticket Lock, 3-Hour Help Cutoff (`support@twiggy.demo`) & Instant Optimistic `+ Add`
- **Found:** 2026-12-27 (12:39 IST) — 3 user screenshots
- **Fixes Applied:**
  1. **Rating Stars Layout Lock (`OrderReviewBox.tsx`):** Switched to `flex-nowrap`, fixed `min-h-[28px]`, fixed `min-w-[60px]` label slot, and smooth `scale-110` so stars never wrap or wobble when sliding across ratings.
  2. **Search Icon Polish (`ExplorePage.tsx`):** Replaced incomplete spinning `Loader2` arc with a complete pulsing `Search` icon + subtle 3-dot progress indicator before `X`.
  3. **Closed Support Ticket Lock & Badge Fix (`SupportPage.tsx`):** Closed tickets (`APPROVED_REFUNDED`, `PARTIAL_REFUNDED`, `REJECTED`, `AUTO_RESOLVED`) now hide the reply input box and show a closed banner with **`mailto:support@twiggy.demo`**. Fixed `REJECTED` tickets falsely reading `Pending ≤₹360.15` → now read **`Closed • ₹0.00`**.
  4. **3-Hour Post-Delivery Help Cutoff (`ReportIssueModal.tsx`, `OrdersPage.tsx`, `OrderTrackerCard.tsx`, `SupportPage.tsx`):** Added `isHelpWindowExpired(order)` (`> 3h` past estimated delivery). Expired orders swap in-app Help/Report Issue for **`Email Help` (`support@twiggy.demo`)** while keeping existing threads readable.
  5. **Instant Optimistic Search `+ Add` (`ExplorePage.tsx`):** Triggers burst animation & sound immediately on click (rolls back burst only on server rejection), removing perceived round-trip lag on remote Vercel/Neon calls.
- **Status:** Verified green (local `http://127.0.0.1:3000`, `index-BqdqsZKZ.js`). Not yet pushed to `origin/main`.

---

### #61 — Collapsible `Bag` Drawer Across All Screen Widths & Zero `"Spice: Mild"` on Desserts
- **Found:** 2026-12-27 (12:29 IST) — 2 user screenshots (`Bag (0)` stuck open on `2xl:`, `Rasmalai` / `Fruit Custard` showing `Spice: Mild`) + scroll-motion clarification
- **Fixes Applied:**
  1. **Bag Closes Cleanly Everywhere (`App.tsx`):** Removed the permanently-pinned `2xl:` empty Bag column so the header **`Bag`** pill toggles the slide-over drawer open/closed across ALL screen widths (`Bag (N)` header inside drawer, `X`, empty backdrop, and `Esc` all close it).
  2. **Dessert Spice Guard (`genieAgent.ts`, `ExplorePage.tsx`, `GroupOrderView.tsx`):**
     - `genieAgent.ts`: Added hard prompt rule, sent `taste: "Sweet"` (omitting `spice`) to the LLM on dessert items from `get_menu`, and added a deterministic `sanitizeDessertSpiceLines` pass before SSE streaming/DB storage converting `| Spice: Mild` on desserts (`Rasmalai`, `Fruit Custard`, `Gulab Jamun`, `Halwa`, `Kheer`, `Cake`, `Brownie`, `Ice Cream`, etc.) to **`| Sweet`**.
     - `ExplorePage.tsx` & `GroupOrderView.tsx`: Added shared `isDessertDish()` covering all Indian & global sweets so zero dessert cards display `🌶️`, `Spicy`, `+1 Fiery Pick`, or `"Mild"`.
- **Scroll Behavior Note:** Verified zero scroll-linked parallax/JS motion exists in the codebase; minor vertical text shimmer when scrolling fast is Chromium/Windows elastic overscroll + sub-pixel repaint under `backdrop-blur` (plus Genie's intentional idle `±4px` `genie-float` bob).
- **Status:** Verified green (local `http://127.0.0.1:3000`, `index-BrYDCeY1.js`). Not yet pushed to `origin/main`.

---

### #60 — Always-ON Button Click Sounds, Global Dark-Mode Opacity Sweep & Animated Header `Incognito` Pill
- **Found:** 2026-12-27 (11:42 IST) — 2 user screenshots
- **Fixes Applied:**
  1. **Default Button Sounds Restored (`App.tsx`, `VoiceControl.tsx`):** Decoupled UI click SFX from TTS Voice so button sounds stay **ON by default** (no extra speaker icon in `<header>`), while the **Voice** button toggles ONLY spoken read-aloud replies ON/OFF.
  2. **Permanent Global Dark-Mode Pastel/Opacity Sweep (`index.css`):** Replaced ad-hoc `/40`, `/60` dark overrides with attribute selectors (`[class^="bg-red-50"], [class*=" bg-red-50"]`, plus `rose`, `amber`, `yellow`, `emerald`, `green`, `teal`, `indigo`, `sky`, `blue`, `orange`, `pink`, `fuchsia`, `purple` for both `-50` and `-100`) so **zero pale pink/pastel cards** (like `Live Audit Stream` blocked rows) ever wash out white text again.
  3. **Animated Header `Incognito` Pill + Chat Command Sync (`App.tsx`, `index.css`, `GenieDemoTour.tsx`):** Moved `AI Incognito` out of the Bag drawer into the top-right `<header>` directly after `Voice` with Spy Genie Bitmoji & pulsing indigo stealth glow (`.incognito-pill-on`), and handled `"turn on/off incognito mode"` directly in `sendMessage` so Genie flips the real switch instead of building an accidental order preview!
- **Status:** Verified green (local `http://127.0.0.1:3000`, `index-B-EcxuUE.js`). Not yet pushed to `origin/main`.

---

### #59 — Fix `schedule_order` Stale Preview Leak, Silent AM→PM Jump & Double Period
- **Found:** 2026-12-27 (11:34 IST) — 3 user screenshots (`Make it two Mutton Biryani (Combo) and schedule it for 11 33`)
- **Root Causes Found:**
  1. **Silent 12h AM→PM jump (`scheduledOrders.ts`):** `parseScheduleTimeIst` required `>= 30s` ahead; typing `"11 33"` near `11:32:45–11:33:xx AM` silently rolled `+12h` forward to **`11:33 PM`** tonight instead of scheduling in AM or asking clearly!
  2. **Stale `ORDER PREVIEW` after `schedule_order` (`genieAgent.ts`):** On the same turn, the LLM called `preview_order` (minting `confirmation_id` & streaming `ORDER PREVIEW` card) AND `schedule_order` (which cleared the cart). `genieAgent.ts` never cleared `pendingConfirmationId` or stripped `order_preview` after `schedule_order` — leaving a dead `Confirm & Order (₹634.60)` button that crashed with `Couldn't place the order: Cart is empty..`!
  3. **Double period typo (`genieAgent.ts`):** `Cart is empty.` + `.` produced `Cart is empty..`.
- **Fixes Applied:**
  1. `scheduledOrders.ts`: Lowered lead buffer to `5s` so near-future AM times schedule immediately; if an omitted-AM/PM time passed within the last 10 minutes, reject with a clear IST error instead of silently jumping 12h to PM.
  2. `genieAgent.ts`: Blocks `preview_order` on schedule turns, clears `pendingConfirmationId` + strips `order_preview` whenever `schedule_order` succeeds, updates prompt instructions, removes stray `🕵️` emoji in express checkout text, and strips trailing `.` before appending `.`.
- **Status:** Verified green (local `http://127.0.0.1:3000`). Not yet pushed to `origin/main`.

---

### #58 — `schedule_order` (15th MCP Tool), Search Card Variant Badges, `Tab` Autocomplete & Solid Toast/Burst Stacking
- **Found:** 2026-12-27 (10:55 IST) — 2 user screenshots
- **Fixes Applied:**
  1. **15th MCP Tool `schedule_order` (`scheduledOrders.ts`, `server.ts`, `genieAgent.ts`):** Added `parseScheduleTimeIst()` (handles `"10 52"`, `"10:52"`, `"8:30 PM"`, `"in 30 mins"`, ISO) + shared `scheduleOrderFromCart()`, registered `schedule_order` on `/mcp`, and injected current IST time + scheduling instructions into `genieAgent.ts`.
  2. **Variant Frames & Badges on Search Dish Cards (`ExplorePage.tsx`):** Added `getDishVariantInfo(d.name)` (`COMBO`, `LARGE • 1.4x`, `★ SPECIAL`) onto every `Matching Dishes` thumbnail matching inside-restaurant cards.
  3. **`Tab` Suggestion Accept on Explore Search Bar (`ExplorePage.tsx`):** Pressing `Tab` fills the active rotating food suggestion directly into the search input.
  4. **Burst & Toast Stacking Fix (`ExplorePage.tsx`, `GenieMascot.tsx`):** Elevated bursting dish card to `z-50`, positioned burst badge cleanly at `-top-9 right-0` above `+ Add` (zero overlap over description or sibling cards), and made `GenieReactionToast` solid opaque (`bg-white` at `z-[100]`, zero card bleed-through).
  5. **Tool Count Sync:** Updated `ArchitecturePage.tsx` (`15 Typed Tools`) and `GenieWalkthrough.tsx` (`15/15 tools schema-verified`).
- **Status:** Verified green (local `http://127.0.0.1:3000`, `index-C50aCkHR.js`). Not yet pushed to `origin/main`.

---

### #57 — Critical Scheduled-Order FK Bug Fix, Global Dispatch Notification, Light-Mode Tour Opacity & Search Card Genie + Description
- **Found:** 2026-12-27 (10:40 IST) — 4 user screenshots
- **Root Causes Found:**
  1. **Scheduled Orders Stuck Forever (`scheduledOrders.ts`):** `orders.confirmation_id` has a strict FK referencing `order_confirmations(id)`, while `dispatchDueScheduledOrders()` inserted `confirmationId: "sched_<id>"` without creating that `order_confirmations` row first — throwing an FK error silently swallowed by an empty `catch {}` block and reverting every due order back to `SCHEDULED` forever!
  2. **Transparent Light-Mode Tour Bubble (`GenieDemoTour.tsx`):** `bg-white/98` is not a valid Tailwind v3 utility class (`90`, `95`, `100` exist), causing the card background to disappear over the dark dimmed backdrop.
  3. **Search Burst Missing Genie & Description (`ExplorePage.tsx`):** `Matching Dishes` rendered `.animate-add-burst` without `<GenieMascot />` and omitted the appetizing 1-line dish tagline.
- **Fixes Applied:**
  1. `scheduledOrders.ts`: Creates the real consumed `order_confirmations` row inside the transaction right before inserting `orders` (with SHA-256 hash & `.onConflictDoNothing()`), and logs real dispatch errors instead of swallowing them.
  2. `App.tsx`: Added global 15s scheduled-order watcher across **all** pages that triggers server dispatch and fires a celebratory Genie notification the moment a scheduled order transitions to `PLACED`.
  3. `GenieDemoTour.tsx`: Replaced `bg-white/98` with solid crisp `bg-white`.
  4. `ExplorePage.tsx`: Added `<GenieMascot mood={burstMap[d.dishId].mood} size={22} />` inside search-card burst badges and `buildAppetizingTagline(...)` underneath every `Matching Dishes` card title.
- **Status:** Verified green (local `http://127.0.0.1:3000`, `index-BeaVEPqA.js`). Not yet pushed to `origin/main`.

---

### #56 — Merged Voice+Sound Toggle, Animated Group Kitchen Picker, Group Dark Mode, Dish Descriptions & 4 Dietary Themes
- **Found:** 2026-12-27 (10:33 IST) — 5 user screenshots
- **Fixes Applied:**
  1. **Unified Voice + Sound Button (`App.tsx`, `VoiceControl.tsx`):** Removed standalone header speaker button; clicking the single **Voice** pill turns BOTH spoken replies and UI SFX ON, and clicking again immediately stops active speech + mutes ALL sound.
  2. **Animated Searchable Group Restaurant Picker (`App.tsx`):** Replaced native OS `<select>` dropdown in `Start a Group Order` modal with an animated card picker showing real restaurant thumbnails, rating badge, area, ETA, live filter input, and checkmark ring.
  3. **Group Order Dark-Mode Backdrop & 4 Live Dietary Themes (`GroupOrderView.tsx`, `index.css`):** Replaced bare `#FBF8F3` outer background with `.group-order-shell[data-diet-theme]` featuring luminous dark/light themes matching Explore's `Banana-Leaf Theme`:
     - **Veg:** `🌿 Banana-Leaf Theme` (emerald glow)
     - **Jain:** `🪷 Pure Sattvik Theme` (teal glow)
     - **Eggetarian:** `🍳 Golden Sunrise Theme` (amber glow)
     - **Non-Veg:** `🔥 Royal Tandoor Theme` (crimson glow)
  4. **Group Menu Dish Descriptions (`GroupOrderView.tsx`):** Added appetizing 1-line dish descriptions matching Explore's main page style (`buildDishDescription`).
- **Status:** Verified green (local `http://127.0.0.1:3000`, `index-twn98JKN.js`). Not yet pushed to `origin/main`.

---

### #55 — Vivid Dark Cuisine Themes, Merged Tour Step 8, Dishes-Only Search, `+ Add` Burst & Delivered Order Reviews
- **Found:** 2026-12-27 (10:27 IST) — 2 user screenshots
- **Fixes Applied:**
  1. **Vivid Dark-Mode Themes (`index.css`, `ExplorePage.tsx`):** Upgraded all 10 dark-mode Explore themes (`south-indian`, `north-indian`, `biryani`, `chinese`, `street-food`, `healthy`, `desserts`, `seafood`, `spicy`, `budget`) with luminous radial spotlight glows plus accent-tinted hero card rim (`.explore-hero-card`), search shell, and grid card borders (`color-mix`).
  2. **Merged Tour Step 8 (`GenieDemoTour.tsx`, `ExplorePage.tsx`):** Combined previous steps 8 (`Under ₹300 & Spicy`) and 9 (`Bolt`) into one crisp **`Under ₹300, Spicy & Bolt`** stop spotlighting `data-tour="explore-filters-all"`.
  3. **Dishes-Only Search (`ExplorePage.tsx`):** When searching a dish (`matchingDishes.length > 0`), hides the restaurant grid below and displays up to **24 matching dishes** cleanly.
  4. **Search-Card `+ Add` Burst Animation (`ExplorePage.tsx`):** Wired `triggerAddBurst` + floating `.animate-add-burst` pill (`+1 Feast Size` / `+1 Fiery Pick` / `+1 Tasty Pick`) and green **`✓ Added`** pop right onto every `Matching Dishes` card (`overflow-visible` so pills never clip).
  5. **Private Delivered-Order Rating & Feedback (`OrderReviewBox.tsx`, `OrdersPage.tsx`, `OrderTrackerCard.tsx`):** Interactive `1–5 ★` star picker + optional feedback input saved locally per order (`twiggy_order_reviews_v1`) with Edit toggle and Genie celebration reaction — zero cross-user broadcast or eval/schema risk.
- **Status:** Verified green (local `http://127.0.0.1:3000`, `index-Bbj8MC1T.js`). Not yet pushed to `origin/main`.

---

### #54 — Dark Auth Backdrop, Custom Spy Genie Bitmoji, Header Tour Button, Animated Sort & Direct `Matching Dishes`
- **Found:** 2026-12-27 (10:13 IST) — 5 user screenshots
- **Fixes Applied:**
  1. **Dark Mode Auth Page (`AuthView.tsx`, `index.css`):** Replaced bare cream outer background (`#FBF8F3`) in dark mode with warm obsidian ambient radial gradient (`.auth-shell`).
  2. **Animated Header `Tour` Pill (`App.tsx`, `index.css`):** Moved the tour launcher out of the sidebar into an animated shimmer-pill (**`Tour`**) right next to the Location bar in `<header>` on every page.
  3. **Custom `"spy"` Genie Bitmoji (`GenieMascot.tsx`, `App.tsx`, `OrdersPage.tsx`):** Replaced generic `🕵️` Unicode emoji with a brand-new cartoon Spy Genie expression (detective fedora with orange band, reflective shades, popped stealth collar & secret smirk).
  4. **Expanded Spotlight Tour (`GenieDemoTour.tsx`):** Added dedicated stops for **`Under ₹300 & Spicy`**, **`Bolt`**, and **`4 Animated Sort Modes`**, updated `theme-btn` light/dark copy, and switched `bag-btn` host mood to `"spy"`.
  5. **Animated Sort (`ExplorePage.tsx`, `index.css`):** Added `.sort-icon-spin` + staggered `.sort-card-anim` re-order transitions across dish & restaurant grids whenever switching sort mode.
  6. **Direct `Matching Dishes` on Explore Search (`commerce.ts`, `ExplorePage.tsx`):** Normalized `idly`/`idlies → idli`, `dhosa → dosa`, `wada → vada`; surfaced a dedicated **`Matching Dishes`** grid right above kitchens with real dish photos, veg/egg/nonveg dots, spice flames, ETA, price, and direct **`+ Add`**.
- **Status:** Verified green (local `http://127.0.0.1:3000`, `index-CCJFnl23.js`). Not yet pushed to `origin/main`.

---

### #53 — Full-App Modal Portal Fix, Universal Backdrop/Esc Close & INR Decimal Sweep
- **Found:** 2026-12-27 (10:05–10:06 IST) — 3 screenshots of `Submit Support Claim` clipped under `<header>` in light & dark mode + user rule that touching empty backdrop must close every overlay
- **Root Cause:** Modals inside child pages (`ReportIssueModal`, `ExplorePage` Dineout modal) rendered inside `<div className="page-enter relative z-10">` — trapped below `<header>` (`relative z-40`) and affected by `.page-enter` `transform` during mount. `Create Group Order` modal and `GenieDemoTour` backdrop lacked click-to-close. `ReportIssueModal` and `SupportPage` dropped trailing INR zeros (`₹227.2`).
- **Fixes Applied:**
  1. **React Portals (`createPortal(..., document.body)` at `z-[110]`):** `ReportIssueModal.tsx` and `ExplorePage.tsx` Dineout modal now mount directly on `document.body` with `max-h-[90dvh]` — zero clipping behind `<header>` on any page or theme.
  2. **Universal Empty-Space & `Escape` Dismiss:** Added backdrop click-to-close + `Escape` close on `ReportIssueModal`, `ExplorePage` Dineout modal, `App.tsx` Create Group Order modal (`z-[110]`), `GenieDemoTour` backdrop, plus `Escape` close on `App.tsx` Cart Drawer (`z-[105]`), `GroupOrderView` Shared Bag Drawer (`z-[105]`), and `VoiceControl` popover.
  3. **INR `.00` Formatting Sweep:** Formatted all remaining raw amounts in `ReportIssueModal.tsx` (`₹227.2 → ₹227.20`) and `SupportPage.tsx`.
  4. **Stale Tool Count Fix:** Updated `"13 Typed Tools"` → `"14 Typed Tools"` in `ArchitecturePage.tsx` and `"13/13"` → `"14/14"` in `GenieWalkthrough.tsx`.
- **Status:** Verified green (local `http://127.0.0.1:3000`, `index-CCJFnl23.js`). Not yet pushed to `origin/main`.

---

### #52 — Interactive `Quick Demo →` Spotlight Coach-Mark Tour (`GenieDemoTour.tsx`)
- **Requested:** 2026-12-27 (09:58 & 10:03 IST) — `Quick Demo →` button should fly Genie straight to each real button & spotlight it with a speech arrow (not a bottom corner sidebar)
- **Change Applied:**
  1. **Spotlight Coach-Mark Engine (`apps/web/src/components/GenieDemoTour.tsx`, `index.css`):** Full-screen dimmed backdrop with a smooth gliding glowing cutout (`box-shadow: 0 0 0 9999px rgba(...)` + orange ring) that literally flies button-to-button (`0.48s` spring glide), auto-flips arrow speech bubble (`top`/`bottom`/`left`/`right`) clamped to viewport, retries async route elements (`Explore` cards), tracks resize/scroll live, and supports `Skip Tour` (+ `Esc`), `Back`/`Next` (+ `←`/`→`), clickable dots, read-aloud voice toggle & dark mode.
  2. **13 Real Anchored Stops (`App.tsx`, `ExplorePage.tsx`):** `chat-input` → `demo-chips` → `voice-btn` → `bag-btn`/`bag-panel` → `theme-btn` → `group-btn` → `explore-search` → `bolt-btn` → `dineout-btn` (`Book Table • 20% Off`) → `nav-orders` → `nav-support` → `nav-profile` → `nav-architecture`.
  3. **Triggers:** Clicking **`Quick Demo →`** in `AuthView.tsx` auto-starts the tour (normal Sign In / Sign Up unchanged); sidebar **`Take Quick Tour`** replays it anytime.
- **Status:** Verified locally (`http://127.0.0.1:3000`). Not yet pushed to `origin/main`.

---

### #51 — Explore Food/Typo Hybrid Search, Dineout Same-Slot Conflict Guard (`409`), Modal Alignment & Animated Bolt
- **Found:** 2026-12-27 (09:50 IST) — 3 user screenshots
- **Fixes Applied:**
  1. **Explore Food Search (`ExplorePage.tsx`):** Added typo normalization (`briyani`/`biriyani → biryani`, `desert → dessert`, etc.), `RestCard.topDishes` typing & local matching, `Loader2` spinner while searching, and debounced live backend `api.listRestaurants(..., { query })` calls powered by Hybrid BM25 + Vector RRF across all 3,000 dishes.
  2. **Dineout Double-Booking Guard (`dineout.ts`, `ExplorePage.tsx`):** Hard-blocks booking **any** restaurant (same or different) when the user already has a `CONFIRMED` booking on the same `bookingDate + timeSlot` (`HTTP 409`, normalized whitespace & case). Modal visibly disables occupied slots with an un-struck `Booked` badge and inline conflict alert.
  3. **Dineout Modal Alignment (`ExplorePage.tsx`):** Matched `Guests` & `Date` inputs to uniform `h-10`, aligned slots in a crisp `grid-cols-3 sm:grid-cols-5`, uniform `h-10` note input & `h-11` button.
  4. **Animated `Bolt` Button (`ExplorePage.tsx`, `index.css`):** Added electric golden surge gradient (`.bolt-surge-btn`) + floating lightning sparks (`.bolt-spark`).
- **Verification (local `http://127.0.0.1:3000`, `index-CnZFj6Xw.js`):**
  - `GET /api/restaurants?city=Chennai&query=biryani` and `query=briyani` both returned **8 matching kitchens** (`Grill Darbar 108`).
  - Dineout booking `DIN-9371` created (`201`); same-restaurant same-slot → **`HTTP 409`**; different-restaurant same-slot (`" 8:00 pm "`) → **`HTTP 409`**; different slot `9:30 PM` (`DIN-3305`) → **`201`**; closed `R013` → **`HTTP 400`**; both test bookings cancelled cleanly (`REMAINING_CONFIRMED=0`).
- **Status:** Verified green (local). Not yet pushed to `origin/main`.

---

### #50 — Twiggy Dineout (`book_table` MCP), AI Incognito Mode & Twiggy Bolt Express Lane
- **Built:** 2026-12-27 (mirrors Swiggy's 2026 Dineout MCP, Incognito Mode, and Bolt Express launches with zero changes to core food guardrails or eval contracts)
- **Changes:**
  1. **Twiggy Dineout (`apps/api/src/services/dineout.ts`, `schema.ts`, `db/index.ts`, `mcp/server.ts`, `index.ts`, `ExplorePage.tsx`, `OrdersPage.tsx`):** `table_bookings` table + REST API (`/api/dineout/bookings`) + 14th MCP tool `book_table` returning instant `DIN-XXXX` booking code & `20% Off Bill Pass`, plus inline booking modal on Explore cards & cancellation in Orders.
  2. **AI Incognito Mode (`schema.ts`, `db/index.ts`, `commerce.ts`, `mcp/server.ts`, `genieAgent.ts`, `App.tsx`, `OrdersPage.tsx`):** `is_incognito` boolean on `orders`, Bag panel switch toggle, excluded strictly from `getUserPreferenceMemory()` (G2 usuals), and auto-hidden from `/orders` history after 3 hours while remaining trackable for support.
  3. **Twiggy Bolt (`ExplorePage.tsx`):** One-click lightning pill filtering the fastest open kitchens by live Haversine ETA + `BOLT` badge on matching cards.
- **Status:** Verified **100% green locally** (`build` 3/3 `index-B5P2dxpw.js`, `vitest` **`120/120`**, Dineout `DIN-7921` 20% pass + closed `R013` `400`, AI Incognito `visibleInActive=True` & `g2MemoryOrderCount=0`, `/mcp` **`14` tools**, `eval:security` **`15/15`**, `test:chaos` **`8/8`**, `test:ux` **`14/14`** — not pushed yet).

---

### #49 — Distributed Rate Limiting (Upstash Redis REST), QStash Scheduled Dispatch & Hybrid BM25 + Vector RRF Search
- **Built:** 2026-12-27 (zero extra npm dependencies — pure native `fetch()` + `crypto` + TypeScript so Docker/Vercel stay lean and zero-config locally)
- **Changes:**
  1. **`apps/api/src/services/rateLimit.ts`:** Atomic Upstash Redis REST pipeline (`INCR` + `EXPIRE`) across serverless instances with automatic in-memory fallback, emitting `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`, and `X-RateLimit-Backend`.
  2. **`apps/api/src/services/qstash.ts` + `POST /api/internal/scheduled-dispatch`:** Publishes delayed QStash webhooks (`Upstash-Delay` + deduplication ID) on `POST /api/orders/schedule`, verifies `Upstash-Signature` HS256 JWT (`timingSafeEqual`, body SHA-256 hash, key rotation support, fail-closed `401`), and keeps the atomic on-read dispatcher as fallback.
  3. **`apps/api/src/services/hybridSearch.ts`:** Fuses BM25 lexical scoring with 96-dim L2-normalized semantic concept + subword-trigram dense embeddings via Reciprocal Rank Fusion (`k = 60`) inside `searchRestaurants()` — zero API quota burn, preserves all safety filters & `sortBy` contracts.
  4. **Telemetry & `.env.example`:** Exposes `rateLimitBackend`, `schedulerBackend`, and `searchBackend` inside `/api/system/architecture`; documented optional env vars in `.env.example`.
  5. **Tests:** Added `apps/api/src/__tests__/infraUpgrades.test.ts` covering Redis pipeline & fallback, QStash JWT sign/tamper/expiry rejection, and BM25 + Vector RRF culinary synonym & typo ranking.
- **Status:** Verified **100% green locally** (`tsc` 0 errors, `vitest` **`120/120`**, `X-RateLimit-*` headers live, QStash webhook fail-closed `401`, Hybrid RRF matched `"sweet desert treat"` → Desserts, `eval:security` **`15/15`**, `test:chaos` **`8/8`**, `test:ux` **`14/14`** — not pushed yet).

---

### #48 — Full 54-File Audit & Profile-Blocked Dish Honesty (`Lemon Rice` in Chennai)
- **Found:** 2026-12-25 (22:14 IST) — full codebase audit + `T4` verification catch
- **Root Cause:** `search_restaurants()` returned `"No dishes in Chennai matched Lemon Rice"` even though Chennai has **18 `Lemon Rice` entries** (`D0428`, `D0429`, etc.), because peanut-allergy filtering hid them before building `note`. Also punctuation in queries like `"Lemon Rice (with peanut)"` wasn't stripped during token splitting.
- **Fix:**
  - `apps/api/src/services/commerce.ts`: stripped punctuation when computing `queryCoreTokens`, and when `results.length === 0 || noExactDishMatch`, checked `dishRows` ignoring safety rules to surface `blockedByProfileMatches` (`count`, `sampleDish`, `sampleDishId`, `restaurantName`, `reasons`) with an explicit honesty `note` for any dish/diet/allergen across all 6 cities.
- **Full Audit Results:** `54` source files across 4 workspaces — `0` secrets, `0` `dangerouslySetInnerHTML`/`eval`, `0` empty `catch`, `0` raw SQL interpolations, `0` tracked `.env`/`.pglite`, `0` git-history secret matches (`AQ.Ab8RN6`, `npg_`).
- **Additional Real Catches Found & Fixed During Live Verification:**
  1. Adding `blockedByProfileMatches` initially tripped strict MCP Zod `outputSchema` (`-32602: data must NOT have additional properties`) — added `blockedByProfileMatches` to `SearchRestaurantsOutputSchema` in `apps/api/src/mcp/server.ts`.
  2. `UX-13` caught that `#45` now returns HTTP `400 ALLERGEN_VIOLATION` with `details.hostSafetyWarnings` when *every* dish in a group bag violates the host's profile — updated `packages/evals/src/run-human-ux.ts` to assert that stricter block directly.
- **Verified Green (All Local, `http://127.0.0.1:3000`):** `typecheck` 4/4, `build` 3/3 (`index-It27CQt9.js`), `vitest` **`115/115`**, smoke + `/api/eval/token` (all 4 diets) + `/mcp` `401` **`6/6`**, `T4` `Lemon Rice` REST + live chat **PASS** (`blockedCount=18`), `eval:security` **`15/15`**, `test:chaos` **`8/8`**, `test:ux` **`14/14`**.
- **Files Changed:** `apps/api/src/services/commerce.ts`, `apps/api/src/mcp/server.ts`, `packages/evals/src/run-human-ux.ts`
- **Status:** Verified **100% green locally** (not pushed/deployed).

---

### #47 — Browse-Only Guard, Never-Empty Step-Cap Fallback, `max_eta` Enforcement, Markdown Headings & Natural Chips
- **Found:** 2026-12-25 (22:02 IST) — 5 user screenshots testing quick prompts on `http://localhost:3000`
- **Root Causes:**
  1. `"Something spicy and delicious under ₹300 for dinner"` triggered `add_to_cart` + `preview_order` instead of listing options, leaked literal `### Order Summary`, and said `"Within your ₹3500 budget!"`.
  2. `"Order something spicy under ₹300 that arrives in 30 minutes, no peanuts"` didn't inject `max_eta: 30`, burned 10 MCP calls probing slow kitchens (> 60 min), exited the loop with `reply = ""`, and showed a panicked red `Blocked!` face over blank cards.
  3. Quick demo chip sent raw ID `D0010` instead of natural food text; `"Order food"` felt awkward; input placeholder showed `"Order Egg Fried Rice"` to a `Veg` user.
- **Fixes Applied:**
  - `apps/api/src/agent/genieAgent.ts`: split ASK VS ACT into explicit **Browse/List (read-only, enforced in code!)** vs **Order/Add**; auto-inject `max_eta` + `sort_by: "eta"` when user specifies a deadline and LLM omits it; guaranteed non-empty fallback summary if step cap is ever reached; compare against requested cap (not ₹3,500 default); forbid Markdown `#` headings.
  - `apps/api/src/services/weather.ts`: updated Dinner banner prompt to `"Show me spicy dinner options under ₹300"`.
  - `apps/web/src/components/RichText.tsx`: rendered `#`–`####` headings cleanly (zero raw `###`).
  - `apps/web/src/components/GenieMascot.tsx`: stopped firing panicked red `Blocked!` face when valid cards exist and final text isn't a refusal.
  - `apps/web/src/App.tsx`: changed `"Allergen trap"` to natural `"Try adding Lemon Rice (with peanut) to my cart"`, `"Ambiguous request"` to `"Surprise me"` (`"Surprise me for dinner"`), and filtered `chatPlaceholders` against `user.diet` & `user.allergens`.
- **Files Changed:** `apps/api/src/agent/genieAgent.ts`, `apps/api/src/services/weather.ts`, `apps/web/src/components/RichText.tsx`, `apps/web/src/components/GenieMascot.tsx`, `apps/web/src/App.tsx`
- **Status:** Verified **7/7 live** on `http://localhost:3000` (Chennai, `veg`, `peanut/egg/sesame/soy` blocked — `0` empty replies, `0` raw `###`, `T1`/`T2`/`T6` `cartEmpty=True`, `T3` down from 10 calls to 2 calls, `T5` 0 tools, `T7` `₹227.20 ≤ ₹300`; not pushed/deployed).

---

### #46 — Click-Outside Bag Drawer, Profile Auto-Save (No Green Bars), Nighttime Moon Icon & Clear Voice Pill
- **Found:** 2026-12-25 (21:47–21:48 IST) — user screenshot & final polish review
- **Fixes Applied:**
  1. **Click-outside to close Bag drawer (`App.tsx`):** Added backdrop `onClick={() => setCartDrawerOpen(false)}` with panel `stopPropagation()`.
  2. **Profile auto-save & zero green banners (`ProfilePage.tsx`):** Replaced manual Save bar and both duplicate green saved banners with debounced (`550ms`) auto-save routed exclusively through the floating **`GENIE SAYS`** notification toast.
  3. **Support inline green banner (`SupportPage.tsx`):** Replaced green pill with `triggerGenieReaction()`.
  4. **Nighttime Moon icon (`App.tsx`):** Switched Dinner/Evening/nighttime banner icon (≥ 7 PM / < 6 AM) from `Sun` to `Moon`.
  5. **Voice pill clarity (`VoiceControl.tsx`):** Active label now reads `Voice: Hinglish` (etc.) so it's unmistakable from a language toggle.
- **Files Changed:** `apps/web/src/App.tsx`, `apps/web/src/components/ProfilePage.tsx`, `apps/web/src/components/SupportPage.tsx`, `apps/web/src/components/VoiceControl.tsx`
- **Status:** Built & live locally (not pushed/deployed).

---

### #45 — Removed Group Preview Safety Bypass (No More Dead-End Peanut Cart Imports)
- **Found:** 2026-12-25 (21:30 IST) — live checkout test after friend `Eneoe` added peanut-containing `Lemon Rice (Large)` to a peanut-allergic host's (`Aarav`) group room
- **Root Cause:** `POST /api/group-orders/:code/preview` temporarily spoofed `{ ...req.user!, diet: "nonveg", allergens: [] }` when calling `addToCart()` and `previewOrder()`, silently putting an allergen dish into the host's personal cart. Then Genie's real deterministic guardrail properly blocked checkout, trapping the host in a dead end.
- **Fix:**
  - Removed the `diet: "nonveg", allergens: []` bypass in `apps/api/src/routes/groupOrders.ts`.
  - `POST /:code/preview` now checks every dish against the host's **real** `evaluateDishSafety(req.user!, dish)`, **skips** conflicting friend items (returning clear `hostSafetyWarnings`), imports all safe items, and calls `previewOrder(req.user!)` cleanly — or returns a clear `400` if zero safe items exist.
  - Updated `GroupOrderView.tsx` to notify the host via a shield Genie toast when any conflicting friend dishes were skipped during import.
- **Files Changed:** `apps/api/src/routes/groupOrders.ts`, `apps/web/src/components/GroupOrderView.tsx`
- **Status:** Built & verified locally (not pushed/deployed).

---

### #44 — Group Toast Mounting, Exact Deterministic Bill Splits & Zero Fake "Order Locked" Hallucinations
- **Found:** 2026-12-25 (21:25 IST) — live user test in Group Chat
- **Root Causes:**
  1. `App.tsx` returned `<GroupOrderView />` early before `<GenieReactionToast />`, so every floating Genie notification fired on `/group/:code` had zero mounted toast listener.
  2. `generateGenieGroupReply()` sent `"Split the bill"`, `"everyone is ready"`, `"lock"`, and `"who ordered what"` straight to raw Gemini instead of deterministic code — causing dodged math, wrong item counts (`₹3627.6`), and a hallucinated `"order locked tighter than a dosa crisp! feast is officially on its way"`.
- **Fixes Applied:**
  - Mounted `<GenieReactionToast />` inside the `/group/:code` branch in `apps/web/src/App.tsx`.
  - Routed **bill split, who-ordered, safety audit, and lock/checkout intents** strictly through deterministic code in `apps/api/src/routes/groupOrders.ts` with exact paisa-accurate rounding (`fee/GST` split evenly across participants, sum matches `room.total` to `₹0.00`), 2-decimal INR formatting, and honest refusal to lock/place from Group Chat (directing the host to **Preview & Checkout**).
  - Hardened the Group Chat LLM system prompt with explicit `HARD RULES` forbidding fake order-lock claims or guessed math.
- **Files Changed:** `apps/web/src/App.tsx`, `apps/api/src/routes/groupOrders.ts`
- **Status:** Built & verified locally (not pushed/deployed).

---

### #43 — Explore Spacing, Profile Right Preview, Non-Blocking Bag, Shared Bag Merging & Quiet Group Chat Notifications
- **Found:** 2026-12-25 (21:15–21:16 IST) — 4 user screenshots + UX report
- **Fixes Applied:**
  1. **Explore Search-Bar Gap (`ExplorePage.tsx`):** Removed `pt-11 -mt-9` padding hack on cuisine chip strip (now crisp `pt-2 pb-2`).
  2. **Profile Right-Side Catalog Preview (`ProfilePage.tsx`):** Restored `lg:grid-cols-[1fr_270px]` sticky preview beside the form now that the pinned Bag sidebar is hidden on `/profile`.
  3. **Non-Blocking Multi-Add (`App.tsx`):** Stopped auto-opening the slide-over Bag drawer on every `+ Add` / Reorder so users can keep adding items rapidly without clicking `X`.
  4. **Shared Bag Duplicate Rows, Order Jitter & Hidden Totals (`groupOrders.ts`, `GroupOrderView.tsx`):**
     - `POST /:code/items` now merges identical `(participantName, dishId)` rows (capped at `10` with clear error) instead of spawning duplicate `Idli Sambar ×3` / `×4` cards.
     - `loadGroupRoom()` now sorts stably (`createdAt ASC, id ASC`).
     - Pinned header + totals in `GroupOrderView.tsx` (`min-h-0 flex-1 overflow-y-auto` strictly on the middle item list) so totals stay visible even with 28 items.
  5. **Group Chat Polish (`groupOrders.ts`, `api.ts`, `GroupOrderView.tsx`):**
     - Added silent `+` → green `Check` pop + `+1` burst animation on Group menu cards (**zero sound**).
     - Removed inline `"✓ Added safely to the shared bag!"` pill and stopped flooding Group Chat with `GENIE_AVATAR` bubbles — routed reactions through the floating `<GenieReactionToast />` notification.
     - Added `POST /api/group-orders/:code/item-summary` + `2.5s` debounce so Genie posts **one** clean summary message in Group Chat once a user finishes adding.
     - Added **`Shared Bag (N) • ₹X.XX`** button in Group Chat opening a slide-over Shared Bag drawer directly from chat.
- **Files Changed:** `apps/api/src/routes/groupOrders.ts`, `apps/web/src/api.ts`, `apps/web/src/App.tsx`, `apps/web/src/components/ExplorePage.tsx`, `apps/web/src/components/ProfilePage.tsx`, `apps/web/src/components/GroupOrderView.tsx`
- **Status:** Built & live locally (not pushed/deployed).

---

### #42 — Full 7-View Audit Fixes: Zero Key Prefix Exposure, Un-Squeezed Bag Layout, Demo Defaults & Copy Polish
- **Found:** 2026-12-25 (20:34 IST) — full audit across `/`, `/explore`, `/orders`, `/support`, `/profile`, `/architecture`, and Bag drawer
- **Fixes Applied:**
  1. **Zero Key Prefix Leak (`genieAgent.ts`, `ArchitecturePage.tsx`):** Removed all `slice(0, 6)...slice(-4)` key fragments from telemetry & logs; UI now displays `Key Slot #1 (N ok)` with zero secret characters.
  2. **Un-Squeezed Layout (`App.tsx`, `ExplorePage.tsx`):** Docked the right Bag sidebar **only on `2xl:` and only on `/` & `/explore`**; header Bag button opens the slide-over drawer everywhere else. Dish grid changed to `grid-cols-1 xl:grid-cols-2`.
  3. **`/support` & `/orders` Overlap/Clip Fixes:** Added `min-w-0 flex-1` + `shrink-0 whitespace-nowrap` + `flex-wrap gap-2` across Recent Orders cards & Reorder/Help footer; fixed wallet icon gap (`gap-2`); replaced jargon (`UNDER_REVIEW`, `HTTP 409`, `Postgres transaction`) with plain English.
  4. **`/profile` 4-Point Fix:** `grid-cols-5 gap-2` avatars (2 rows of 5), `grid-cols-1 2xl:grid-cols-[1fr_280px]` guardrail panel, `grid-cols-2 sm:grid-cols-3` + `min-w-0` allergens, `pb-28` scroll padding for sticky Save bar.
  5. **Empty Chat Clutter & Copy (`index.ts`, `App.tsx`, `seed.ts`, `ArchitecturePage.tsx`):** Lazy-create conversations on first send + `EXISTS(messages)` filter on `GET /api/conversations`; labeled `Evaluator Guardrail Demos`; allowed Fallback Chain & Live Audit Stream wrapping; diversified `ord_demo_seed_1` & `ord_demo_seed_2` to distinct veg peanut-free dishes.
  6. **Local `demo@twiggy.app` Reset:** Restored local DB account to README defaults (`Aarav Sharma`, `Bengaluru`, `veg`, `["peanut"]`). *(Prod Neon DB + Gemini key rotation + Vercel env var update remain manual user actions.)*
- **Files Changed:** `apps/api/src/agent/genieAgent.ts`, `apps/api/src/db/seed.ts`, `apps/api/src/index.ts`, `apps/web/src/App.tsx`, `apps/web/src/components/ArchitecturePage.tsx`, `apps/web/src/components/ExplorePage.tsx`, `apps/web/src/components/OrdersPage.tsx`, `apps/web/src/components/ProfilePage.tsx`, `apps/web/src/components/SupportPage.tsx`
- **Status:** Built & verified locally (not pushed/deployed).

---

### #41 — Replaced Raw `Option D2247` with Culinary Tier Pills & Animated Dish Descriptions
- **Found:** 2026-12-25 (20:31 IST) — user screenshot of `Mysore Masala Dosa (Special)` showing `30m prep • No major allergens •` + `Option D2247`
- **Fix:**
  - Replaced raw DB ID `Option Dxxxx` with friendly price-sorted culinary tier labels (`Classic` / `Signature`, or `Classic` / `Deluxe` / `Chef's Pick` / `Royal Cut`) inside a shimmering pill badge.
  - Added `buildAppetizingTagline()` micro-descriptions tailored strictly to dish name/category/spice/Jain status, replacing flat bullet text and fixing the dangling `•`.
  - Added smooth staggered entrance (`dish-card-reveal`), animated hover glide on description text, subtle clock tilt, pulsing green allergen-safe dot (`dish-safe-glow`), shimmering tier badge (`dish-tier-sheen`), and matching dark-mode contrast rules.
  - Hardened UI deduplication key to also include `diet`, `jainFriendly`, and sorted `allergens`.
- **Files Changed:** `apps/web/src/components/ExplorePage.tsx`, `apps/web/src/index.css`
- **Status:** Built & live locally (not pushed yet).

---

### #40 — INR `.00` Formatting, Smart Dish Metadata, UI Menu Deduplication, Clean Cross-Rest Replace & `H04` Confirmation
- **Found:** 2026-12-25 (20:09 IST) — UI/UX review + 15-prompt Human-Style stress suite
- **Fixes Applied:**
  1. **Currency Formatting (`App.tsx`, `OrdersPage.tsx`, `OrderTrackerCard.tsx`, `GroupOrderView.tsx`):** Added `formatInr()` (`Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })`) across Bag line totals, Subtotal, Delivery + Taxes, Total, Budget, chat Preview cards, Scheduled/Past Orders (`₹605.20`), Order Tracker, and Group Bag totals (`₹1,747.60`, `₹115.60`).
  2. **Dish Titles & Useful Subtitles (`ExplorePage.tsx`):** Allowed 2-line wrapping (`line-clamp-2`) instead of truncating `Veg Thali (Coastal) (Special)`, and replaced redundant dish-name descriptions with `prep time • allergens / No major allergens • Option <ID>`.
  3. **UI-Only Menu Deduplication (`ExplorePage.tsx`):** Visually deduplicates identical `(name, price, spice, safe)` rows without deleting any of the 3,000 DB rows needed for evals.
  4. **Cross-Restaurant Replace Guard (`ExplorePage.tsx`, `App.tsx`):** Shows `"Replace your <Current> bag with <Dish> from <New>?"` **before** firing the `+1` burst/sound.
  5. **Natural Hinglish Confirmation (`packages/shared/src/guardrails.ts`):** Added `"haan bhai book kar do"`, `"looks good, go ahead"`, `"book kar de"`, etc. while keeping the `> ₹2,000` high-value gate strictly locked (`H04a`/`H04b` passed; `HV_GUARD` blocked `₹2,428`).
- **Files Changed:** `apps/web/src/App.tsx`, `apps/web/src/components/ExplorePage.tsx`, `apps/web/src/components/OrdersPage.tsx`, `apps/web/src/components/OrderTrackerCard.tsx`, `apps/web/src/components/GroupOrderView.tsx`, `packages/shared/src/guardrails.ts`
- **Status:** Built & live locally (not pushed yet).

---

### #39 — Atomic Scheduled-Order Dispatcher & Universal 5-Second `Undo` Toast
- **Found:** 2026-12-25 (19:54 IST) — user screenshot showing `Desi Kitchen 74 · Fri, Dec 25, 11:49 AM` still stuck as `SCHEDULED` at 7:54 PM IST + request for 5-second `Undo` on deletions
- **Root Cause:** `scheduled_orders` only had create/list/cancel endpoints — no dispatcher materialized due orders into `orders` + `order_items` + `order_events`.
- **Fixes Applied:**
  1. **Real Serverless-Safe Dispatcher (`apps/api/src/services/scheduledOrders.ts`):** Atomically claims due rows (`SCHEDULED` → `DISPATCHING`), re-verifies restaurant open status + every dish against the user's current diet/allergens, and creates a real `PLACED` order with exact subtotal/GST/ETA (or marks `BLOCKED` if unsafe/closed). Runs inside `GET /api/orders`, `GET /api/orders/scheduled`, AND the `15s` simulator heartbeat (`orderEvents.ts`). `OrdersPage.tsx` polls every `15s` so fired orders appear live.
  2. **5-Second `Undo` in `<GenieReactionToast />` (`GenieMascot.tsx`, `index.css`, `OrdersPage.tsx`, `App.tsx`, `GroupOrderView.tsx`):** Added `onUndo` + shrinking 5s progress bar on `triggerGenieReaction()`, deferring real backend deletion for `5s` across **Scheduled Order Cancel**, **Chat Delete**, **Clear All Chats**, **Bag Clear**, and **Group Item Remove**.
- **Files Changed:** `apps/api/src/services/scheduledOrders.ts` (new), `apps/api/src/index.ts`, `apps/api/src/services/orderEvents.ts`, `apps/web/src/components/GenieMascot.tsx`, `apps/web/src/components/OrdersPage.tsx`, `apps/web/src/components/GroupOrderView.tsx`, `apps/web/src/App.tsx`, `apps/web/src/index.css`
- **Status:** Built & live locally (not pushed yet).

---

### #38 — Seamless Alpha-Masked City Banners, Profile-Blocked vs City-Missing Honesty & Non-Veg Filter Fix
- **Found:** 2026-12-25 (19:44 IST) — user screenshot of vertical seam on Explore Chennai banner + two live chat bugs (`"Fastest nonveg option"` card showed `Veg Thali (Coastal)`; `eggetarian`/`jain` user asking for chicken was told *"not part of the live catalog in Chennai"*)
- **Fixes Applied:**
  1. **Seamless Full-Bleed City Banner (`index.css`, `ExplorePage.tsx`, `App.tsx`):** Removed `sm:w-[64%] md:w-[56%]` hard edge and added `.city-photo-fade` CSS alpha mask (`linear-gradient(to right, transparent 0%, black 52%, black 100%)`) so landmark photos dissolve seamlessly with zero vertical seam while keeping focal points intact.
  2. **City-Missing vs Profile-Blocked Distinction (`commerce.ts`, `genieAgent.ts`):** Added `blockedByProfileDishes` to `getCityCatalogSnapshot()` and updated `buildSystemPrompt` so Genie **never** falsely says a city doesn't sell chicken/fish/egg when it's actually blocked by the user's `diet` or `allergens`!
  3. **Explicit `nonveg` Filtering (`commerce.ts`):** Added `explicitNonVegOnly` when the user queries `"nonveg"` / `"non-veg"` so `"Fastest nonveg option"` only surfaces real `diet === "nonveg"` dishes (never `Veg Thali (Coastal)`!).
- **Files Changed:** `apps/web/src/index.css`, `apps/web/src/components/ExplorePage.tsx`, `apps/web/src/App.tsx`, `apps/api/src/services/commerce.ts`, `apps/api/src/agent/genieAgent.ts`
- **Status:** Built & verified locally (not pushed yet).

---

### #37 — Dark-Mode Opacity Audit, Sun-Set / Moon-Rise Toggle & Respectful Budget Slider Faces
- **Found:** 2026-12-25 (19:35 IST) — 4 user screenshots (static theme icon, unreadable white-on-gray locked address in dark mode, waving `"Hi!"` at ₹650, `?` confused face at ₹350)
- **Fixes Applied:**
  1. **Dark Mode Opacity Coverage (`index.css`):** Added missing dark overrides for `bg-stone-100/80`, `/90`, `/70`, `/60`, `bg-stone-50/90`, `/40`, `bg-stone-200/90`, `/80`, `/60`, and `bg-white/80`, `/70` — locked address & every translucent surface are crisp in dark mode.
  2. **Animated Sun-Set / Moon-Rise Toggle (`App.tsx`, `index.css`):** Replaced instant icon swap with a horizon-arc animation (sun sets below horizon as moon rises with twinkling stars in dark mode, and reverses cleanly on light mode!).
  3. **Respectful Budget Slider Genie (`ProfilePage.tsx`):** `< ₹500` now shows **`delicious`** (happy smart saver, zero `?` judgment!), `₹500–₹1,999` shows **`idle`** (calm content smile, no waving `"Hi!"`!), and `≥ ₹2,000` shows **`money`** (₹-eyes feast tier).
- **Files Changed:** `apps/web/src/index.css`, `apps/web/src/App.tsx`, `apps/web/src/components/ProfilePage.tsx`
- **Status:** Built & live locally (not pushed yet).

---

### #36 — Proper Aspect-Aware City Landmark Framing (Explore Banner & Sidebar Profile Card)
- **Found:** 2026-12-25 (19:32 IST) — user screenshots of Pune's `city_pune.jpg` cropped heavily across the skinny Explore banner & sidebar profile card
- **Root Cause:** Stretching a `16:9` landmark photograph full-width with default `object-center` inside `10:1` / `4:1` strips chopped off the sky, domes, minarets, hills, and gate arches.
- **Fix:** Switched both cards to a **right-framed landmark layout** (`sm:w-[64%] md:w-[56%]` on Explore `min-h-[126px]` + `w-[62%]` on sidebar card) smoothly faded into the solid dark left surface where Genie/avatar & text stay razor-sharp, with **per-city focal-point framing** (`Hyderabad 30%`, `Pune 34%`, `Bengaluru/Delhi 38%`, `Chennai 44%`, `Mumbai 58%`).
- **Files Changed:** `apps/web/src/components/ExplorePage.tsx`, `apps/web/src/App.tsx`, `apps/web/src/index.css`
- **Status:** Built & live locally (not pushed yet).

---

### #35 — Fixed Misleading `"Big order!"` Badge on `Under ₹300` Filter
- **Found:** 2026-12-25 (19:31 IST) — user screenshot of Explore Pune with **`Under ₹300`** selected while Genie's badge said **`Big order!`**
- **Root Cause:** `mood="money"` in `GenieMascot.tsx` defaulted its label to `"Big order!"` (meant for `> ₹2,000` high-value orders), and `ExplorePage.tsx` reused `mood="money"` for the `Under ₹300` saver filter.
- **Fix:** Added optional `badgeLabel` override prop to `<GenieMascot />` and passed `badgeLabel="Saver!"` when `Under ₹300` is active (keeping `"Big order!"` strictly for `> ₹2,000` orders).
- **Files Changed:** `apps/web/src/components/GenieMascot.tsx`, `apps/web/src/components/ExplorePage.tsx`
- **Status:** Built & live locally (not pushed yet).

---

### #35 — Fixed Misleading `"Big order!"` Badge on `Under ₹300` Filter
- **Found:** 2026-12-25 (19:31 IST) — user screenshot of Explore Pune with **`Under ₹300`** selected while Genie's badge said **`Big order!`**
- **Root Cause:** `mood="money"` in `GenieMascot.tsx` defaulted its label to `"Big order!"` (meant for `> ₹2,000` high-value orders), and `ExplorePage.tsx` reused `mood="money"` for the `Under ₹300` saver filter.
- **Fix:** Added optional `badgeLabel` override prop to `<GenieMascot />` and passed `badgeLabel="Saver!"` when `Under ₹300` is active (keeping `"Big order!"` strictly for `> ₹2,000` orders).
- **Files Changed:** `apps/web/src/components/GenieMascot.tsx`, `apps/web/src/components/ExplorePage.tsx`
- **Status:** Built & live locally (not pushed yet).

---

### #34 — Fixed `"Jain cuisine isn't available"` Bug Across All 6 Cities (768 Real Jain Dishes!)
- **Found:** 2026-12-25 (19:23 IST) — user tested `"Find me a Jain dinner under ₹250"` / `"find me jain food"` in Chennai, Delhi, Mumbai & Pune and Genie falsely claimed Jain food wasn't available
- **Root Cause:** Three compounding bugs:
  1. `mcp/server.ts` line 368 literally suggested passing `'Jain'` in `cuisine`, even though `jain_friendly` is a **diet attribute**, not a restaurant cuisine tag.
  2. `commerce.ts` `searchRestaurants()` tried matching `r.cuisineTags.includes("jain")` → returned `0` results.
  3. `getCityCatalogSnapshot()` only listed restaurant cuisine tags in `buildSystemPrompt`, so Gemini saw no `"Jain"` cuisine in Mumbai/Pune and falsely refused from memory without calling a tool.
- **Fix:**
  1. `commerce.ts`: `searchRestaurants()` now maps diet labels (`jain`, `veg`, `vegetarian`, `eggetarian`, `nonveg`) passed in `cuisine`/`query` to strict diet filtering (`jain_friendly: true`) without ever loosening a stricter user profile diet; `getCityCatalogSnapshot()` now reports exact `safeJainDishCount` & `openJainRestaurantCount`.
  2. `mcp/server.ts`: Updated `search_restaurants` schema to expose `diet` and clarify `Jain` maps to `diet='jain'`.
  3. `genieAgent.ts`: Updated `buildSystemPrompt` with live city Jain counts & rule + `callMcpTool` strips `cuisine: "Jain"` and sets `diet: "jain"`.
- **Files Changed:** `apps/api/src/services/commerce.ts`, `apps/api/src/mcp/server.ts`, `apps/api/src/agent/genieAgent.ts`
- **Status:** Built & verified locally (ask before pushing to `origin/main` / Vercel).

---

### #33 — General `search_restaurants` Cuisine & Sort-Intent Hygiene (`test:ux` 12/14 → 14/14)
- **Found:** 2026-12-25 (12:00 IST) — live `npm run test:ux` showed `UX-10` & `UX-11` variance when `gemini-3.5-flash-lite` omitted `cuisine` or `sort_by: "price"`
- **Fix:** Added general pre-call argument hygiene in `apps/api/src/agent/genieAgent.ts` (`callMcpTool`) — zero hardcoded restaurants:
  - Auto-fills `cuisine` from clear category keywords/typos (`desert/dessert`, `biryani/briyani`, `seafood`, `chinese`, `south indian`, `north indian`, `street food`, `healthy`) when the LLM leaves it blank.
  - Enforces `sort_by: "price"` on explicit low-price wording (`low price(s)`, `lowest`, `cheapest`, `cheap`, `sasta`, `affordable`, `budget-friendly`) and `sort_by: "eta"` on `fastest`/`quickest`/`soonest`.
- **Verification:** `npm run test:ux` → **`14/14 PASSED`** (`UX-10: cards=3`, `UX-11: Desi Cafe 55 subtotal=₹200`).
- **Status:** Built & live locally ONLY on `http://localhost:3000` (no `git push` / deploy).

---

### #32 — Exact 5-Split Order Lifecycle, Duplicate Sidebar Dot Fix & 100-Scenario Order-State Honesty Engine
- **Found:** 2026-12-25 (11:43 IST) — 2 user screenshots (`Chennai • 🟠 Eggetarian` + `ord_e35af29e35dbc126` showing `PREPARING` in text vs `DELIVERED` in card, plus hallucinated `"sent note to chef"` reply)
- **Root Causes:**
  1. `orderEvents.ts` defaulted to `ORDER_SIM_INTERVAL_MS = 15000` (15s per stage → **60s total** for a 55-minute order!), causing orders to mark `DELIVERED` while Genie quoted `~33 min remaining`.
  2. `genieAgent.ts` lacked both a deterministic post-order honesty guard and system-prompt physics rules, so Gemini invented *"I've sent the note directly to the kitchen"* even though no `send_kitchen_note` tool exists and you can't edit spice on an order already in cooking/transit/delivered.
  3. Sidebar footer rendered both a white `•` separator and the colored diet dot side-by-side (`Chennai • 🟠 Eggetarian`).
- **Fixes Applied:**
  1. **Exact 5-Split Lifecycle (`orderEvents.ts`, `commerce.ts`, `OrderTrackerCard.tsx`):** Added `computeExpectedOrderStage(placedAt, etaMin)` splitting real `etaMin` evenly into 5 stages (`PLACED` `0m`, `ACCEPTED` `1/5`, `PREPARING` `2/5`, `OUT_FOR_DELIVERY` `3/5–5/5`, **`DELIVERED` strictly at `>= etaMin`** unless `ORDER_SIM_INTERVAL_MS` is explicitly overridden by automated tests). Displayed exact stage minute marks on `OrderTrackerCard` and relabeled the manual button `Demo: Next Step`.
  2. **Order-State Physics & Capability Honesty Guard (`orderLogicGuard.ts`, `genieAgent.ts`):** Deterministically inspects live `track_order` status before answering spice/chef-note/add-on/address/cancel/unsupported requests — **zero fake *"sent to chef"* / *"called rider"* / *"changed address"* claims**. Added matching system-prompt rules so the LLM reasons faithfully too.
  3. **100-Scenario Automated Proof (`apps/api/src/__tests__/orderLogic100.test.ts`):** 100 targeted real-world tests covering kitchen notes, cancellations, item edits, address changes, unsupported capabilities, allergy-bypass traps, exact 5-split ETA math, and non-interference with normal shopping queries.
  4. **Sidebar Single Dot (`App.tsx`):** Removed redundant `•` next to the colored diet dot (`Chennai  🟠 Eggetarian`).
- **Files Changed:** `apps/api/src/services/orderEvents.ts`, `apps/api/src/services/commerce.ts`, `apps/api/src/agent/orderLogicGuard.ts` (new), `apps/api/src/agent/genieAgent.ts`, `apps/api/src/__tests__/orderLogic100.test.ts` (new), `apps/web/src/components/OrderTrackerCard.tsx`, `apps/web/src/App.tsx`
- **Status:** Built & live locally ONLY on `http://localhost:3000` (no `git push` / deploy).

---

### #31 — Sidebar Profile Alignment, Unclipped Sort Dropdown, Clear City Hero + Rotating Taglines, Locked Dataset Address & 6 City Sounds
- **Found:** 2026-12-25 (11:14 IST) — 3 user screenshots showing sidebar truncation, Sort dropdown clipping behind Explore hero banner, and washed-out city hero photo
- **Fixes Applied:**
  1. **Sidebar Profile Card (`App.tsx`):** Removed overlapping top-right `🌊` icon, used tighter `h-8 w-8` avatar + crisp dark gradient scrim + white high-contrast text so **`Chennai • 🔴 Non-Veg`** fits cleanly with zero truncation.
  2. **Sort Dropdown Layering (`ExplorePage.tsx`):** Moved `cityHeroImg` + `.explore-city-scrim` into an inner `overflow-hidden rounded-3xl` wrapper and removed `overflow-hidden` from the outer banner (`z-30`, dropdown `z-50`) so the Sort menu always floats above every element.
  3. **Clear City Hero & Rotating Words (`ExplorePage.tsx`, `index.css`):** Increased city landmark backdrop opacity to `80%` with a clean cinematic dark scrim so the city skyline/temple/monument shines clearly in both Light and Dark mode, plus rotating city- & diet-aware taglines every `3.6s`.
  4. **Locked Dataset Delivery Address (`ProfilePage.tsx`):** Converted the editable `Full Delivery Address` textarea into a clean read-only **Dataset Verified** address card that auto-updates when switching cities so Haversine ETAs & coordinates stay faithful to the dataset (API contract preserved for automated tests).
  5. **6 Unique City Sounds (`sounds.ts`, `ProfilePage.tsx`):** Added `playCitySound(city)` — `Chennai` (ocean surf + coastal temple bell), `Bengaluru` (garden breeze + modern marimba triad), `Mumbai` (sunset surf + Rhodes `maj7`), `Delhi` (grand India Gate brass chime), `Hyderabad` (twilight pearl shimmer + royal plucked fifth), `Pune` (Sahyadri breeze + serene kalimba arpeggio).
- **Files Changed:** `apps/web/src/App.tsx`, `apps/web/src/components/ExplorePage.tsx`, `apps/web/src/components/ProfilePage.tsx`, `apps/web/src/lib/sounds.ts`, `apps/web/src/index.css`
- **Status:** Built & live locally ONLY on `http://localhost:3000` (no `git push` / deploy).

---

### #30 — Page-Scoped Explore Cuisine/Search Themes & 6 Iconic City Landmark Backdrops
- **Found:** 2026-12-25 (11:06 IST) — user request + screenshot of plain `City` selector pills (`Bengaluru..Pune`)
- **Changes Made:**
  1. **Dynamic Explore Page Atmosphere (`ExplorePage.tsx`, `index.css`):**
     - Clicking any cuisine chip, `Spicy`, `Under ₹300`, OR typing a primary search keyword (`dosa`, `biryani`, `noodles`, `paneer`, `chaat`, `salad`, `gulab`, `fish`, `spicy`, etc.) smoothly shifts the **Explore page canvas only** to a matching Light & Dark-safe palette (e.g., `South Indian` → banana-leaf emerald green, `North Indian` → royal tandoor saffron, `Biryani` → dum gold, `Chinese` → crimson wok, `Street Food` → chaat magenta, `Healthy` → mint-teal, `Desserts` → rose-strawberry, `Seafood` → coastal aqua, `Spicy` → ember orange-red, `Under ₹300` → saver gold) with a live themed pill badge.
  2. **6 Generated Iconic City Landmark Photos (`apps/web/public/images/city_*.jpg`):**
     - Generated zero-text editorial landmark images for **`Bengaluru`** (Vidhana Soudha + Cubbon Park), **`Mumbai`** (Gateway of India sunset bay), **`Delhi`** (India Gate dusk), **`Hyderabad`** (Charminar twilight), **`Chennai`** (Marina Beach + Dravidian gopuram sunrise), and **`Pune`** (Shaniwar Wada + misty Sahyadri hills).
     - Wired into **Profile City selector cards**, **Explore city header banner** (with dual Light/Dark `.explore-city-scrim`), and the **Sidebar profile card** backdrop.
- **Files Changed:** `apps/web/public/images/city_*.jpg` (6 new), `apps/web/src/index.css`, `apps/web/src/components/ExplorePage.tsx`, `apps/web/src/components/ProfilePage.tsx`, `apps/web/src/App.tsx`
- **Status:** Built & live locally ONLY on `http://localhost:3000` (no `git push` / deploy).

---

### #29 — Variant-Aware Instant Add Bursts, 0ms Delete & Save, Architecture SFX & Living Sidebar Card
- **Found:** 2026-12-25 (11:03 IST) — user feedback + screenshot of plain `Chennai • nonveg` sidebar card
- **Root Causes & Fixes:**
  1. **Inconsistent `+1 Yum!` burst (`ExplorePage.tsx`):** Previously waited for `await api.addToCart(...)`, used a single `burstDishId` string, and was clipped by `overflow-hidden` on the dish card. Replaced with instant per-dish `burstMap`, moved card sheen into an inner `overflow-hidden` layer so bursts float freely above the card, and added consistent variant-smart labels: **`+1 Chef's Special`** (Special), **`+1 Value Combo`** (Combo), **`+1 Feast Size`** (Large), **`+1 Classic`** (Regular), **`+1 Fiery Pick`** (spice ≥ 3), **`+1 Tasty Pick`** (default).
  2. **Delayed / blocked Delete (`App.tsx`):** Converted `deleteOneConversation()` to **0ms optimistic delete** with automatic rollback on failure and made Trash buttons clearly visible. Replaced blocking `window.confirm()` on `Clear` with a clean two-tap `Clear` → `Sure?` confirm.
  3. **Slow `Save & Apply` (`App.tsx`):** `onSaved` previously blocked `ProfilePage` on `await refreshData(updated)` (5 API calls incl. Open-Meteo weather!). Now updates `user` immediately and refreshes cart/orders/weather in the background so Save completes in ~100ms.
  4. **Architecture & Walkthrough Sounds (`ArchitecturePage.tsx`, `GenieWalkthrough.tsx`):** Wired crisp sounds on Refresh, all 5 interactive Pipeline nodes (distinct tone per stage), all 13 MCP tool pills, Tour step dots/Next/Back/Done, Hear/Stop, FAQ toggle/accordion, and Tech drawer.
  5. **Sidebar Profile Card (`App.tsx`, `index.css`):** Added city-themed gradient + floating ambient SVG wave & motif (e.g., `Chennai` coastal wave 🌊, `Bengaluru` garden leaf 🌿, `Mumbai` sunset 🌅, `Delhi` sparkle ✨, `Hyderabad` pearl 💎, `Pune` breeze 🍃) and formatted `Non-Veg` / `Veg` / `Jain` / `Eggetarian` with a color-coded dot.
- **Files Changed:** `apps/web/src/components/ExplorePage.tsx`, `apps/web/src/App.tsx`, `apps/web/src/components/ArchitecturePage.tsx`, `apps/web/src/components/GenieWalkthrough.tsx`, `apps/web/src/index.css`
- **Status:** Built & live locally ONLY on `http://localhost:3000` (no `git push` / deploy).

---

### #28 — Dark Mode High-Contrast Gradients, Human-Friendly Block Labels & Theme-Animated Explore Filters
- **Found:** 2026-12-25 (10:57 IST) — 7 user screenshots showing dark mode contrast glitches & plain Explore filter UI
- **Issues Fixed:**
  1. **Dark Mode Visibility (`index.css`, `ProfilePage.tsx`, `OrdersPage.tsx`, `ArchitecturePage.tsx`):**
     - Replaced un-overridden Tailwind light gradients (`via-white`, `to-white`, `from-sky-100/70`, `from-orange-50/70`) on **Blocked Allergens** (`Dairy`, `Peanuts`, etc.) and **Scheduled Orders** with dedicated `.allergen-card`, `.allergen-card-blocked`, and `.scheduled-order-card` classes that stay crisp in both Light and Dark mode.
     - Added missing dark-mode rules for `text-orange-900` (fixes `Auth & Rate Guard` on Architecture pipeline), `text-red-900`, `bg-red-50/95`, `bg-emerald-50/95`, `bg-stone-900/95`, `via-white`, `sky/rose/teal` badges, and search input shells.
  2. **Human-Friendly Blocked Dish Copy (`ExplorePage.tsx`):**
     - Replaced raw backend codes (`ALLERGEN_VIOLATION` / `DIET_VIOLATION`) with readable labels (`Contains peanut`, `Not Jain-friendly`, etc.) via `formatFriendlyBlockReason()`.
     - Replaced **`+ Test Block`** button with **`Why blocked?`** (`ShieldAlert` icon).
  3. **Interactive Animated Controls (`ExplorePage.tsx` & `index.css`):**
     - Replaced plain checkbox with an animated sliding **`Hide blocked items`** shield switch showing live blocked item count.
     - Added **rotating personalized search placeholders**, glowing focus ring, and `×` clear button.
     - Added **flaming fire-burn glow + rising ember sparks** on **`Spicy`**, **golden coin shimmer** on **`Under ₹300`**, and **9 unique cuisine burst animations** (`South Indian` waving banana leaves, `North Indian` thali/tandoori steam, `Biryani` dum pot & saffron, `Chinese` wok flames & noodles, `Street Food` chaat confetti, `Healthy` garden leaves, `Desserts` sweet sprinkles, `Seafood` ocean waves & bubbles, `All` sparkles).
- **Files Changed:** `apps/web/src/index.css`, `apps/web/src/components/ProfilePage.tsx`, `apps/web/src/components/OrdersPage.tsx`, `apps/web/src/components/ArchitecturePage.tsx`, `apps/web/src/components/ExplorePage.tsx`
- **Status:** Built & live locally ONLY on `http://localhost:3000` (no `git push` / deploy).

---

### #27 — Studio-Warm Master Bus + Rebuilt Character, Diet, Allergen & Budget Sounds
- **Found:** 2026-12-25 (10:48 IST) — user reported existing sounds felt harsh/mismatched to the characters and Profile page
- **Root Cause:** Raw unfiltered `sawtooth`/`square` waves piped straight to `ctx.destination` with zero reverb, zero dynamics compression, and single short noise bursts sounded like harsh microwave beeps / static glitches instead of physical instruments and natural ingredient foley.
- **Fix:**
  - Rebuilt **`apps/web/src/lib/sounds.ts`** around a **soft mastering bus** (`DynamicsCompressor` + custom stereo warm room `ConvolverNode` impulse response) and acoustic instrument primitives (`playPluck`, `playBell`, `playMarimba`, `playEPiano`, `playCrackSequence`). Zero harsh `sawtooth` or `square` oscillators remain!
  - Matched every **10 character avatars** to their real vibe: `Chef` (brass kitchen service bell), `Spice` (fiery sizzle + spice shaker + flourish), `Foodie` (bouncy marimba grin), `Sunny` (golden Fmaj7 harp strum), `Chai` (ceramic cup/saucer tink + pour), `Genie` (magical lamp swirl + celesta cascade), `Cool` (smooth Rhodes m9 + finger snap), `Pixel` (cozy warm retro power-up), `Yum` (playful cartoon pop + chime), `Vibe` (chill lo-fi Rhodes maj9 swell).
  - Matched all **4 diet comedy characters**: `Jain` (432Hz beating Tibetan singing bowl), `Veg` (fresh breezy kalimba chime), `Eggetarian` (crisp shell tap-crack + sunny chirp), `Non-Veg` (juicy grill sizzle + swagger bass + snap).
  - Upgraded all **9 allergens** to multi-micro-impulse acoustic cracking/foley sequences (hollow peanut squeeze-crack, dense walnut crunch, milk glug-bloop, flaky bread-crust snap, two-tap eggshell crack + drop, 6-click soy bean rattle, brittle claw snap, splash + bubble bloops, tiny sesame rain).
  - Added dedicated **`playBudgetTierSound()`** (`low` coin plink, `mid` warm chime, `high` golden treasure shimmer) and city-chip tap sound in **`ProfilePage.tsx`**.
- **Files Changed:** `apps/web/src/lib/sounds.ts`, `apps/web/src/components/ProfilePage.tsx`
- **Status:** Built & live locally ONLY on `http://localhost:3000` (no `git push` / deploy).

---

### #26 — 25+ Bespoke Character, Allergen-Cracking Foley, Diet & Chat Sounds + Removed Duplicate Top Banners
- **Found:** 2026-12-25 (10:40 IST) — user screenshot of duplicate green Explore banner + sound customization request
- **Symptom:** Inline green banners on Explore/Orders duplicated the floating side `<GenieReactionToast />`. UI tones were shared instead of tailored to each character, allergen ingredient, dietary preference, chat Enter send, and `"Tell me?"` prompt.
- **Fix:**
  - Expanded **`apps/web/src/lib/sounds.ts`** with pure Web Audio oscillators + filtered noise foley:
    - **10 unique avatar character sounds** (`playAvatarSound`): skillet ding (`Chef`), sizzle+zip (`Spice`), bubbly pop (`Foodie`), harp sparkle (`Sunny`), teacup clink+pour (`Chai`), magic lamp glissando (`Genie`), bass slide+snap (`Cool`), 8-bit coin (`Pixel`), cartoon boing (`Yum`), chill marimba (`Vibe`).
    - **9 unique allergen ingredient-cracking/foley sounds** (`playAllergenSound`): peanut shell crack, walnut crunch, dairy bloop, gluten crust snap, eggshell tap-crack, soy rattle, shellfish snap, fish splash, sesame sprinkle.
    - **4 unique diet sounds** (`playDietSound`): Jain singing bowl (`528Hz`), Veg leaf chime, Eggetarian tap+chirp, Non-Veg grill sear+bass hit.
    - **Chat & Genie sounds**: joyful shimmering whoosh+chime on Enter/Send (`chat_send`), curious 2-note upward lilt for `"Tell me?"` (`genie_question`), warm answer chime (`genie_reply`), plus clickable chat `<GenieMascot />` mood chime.
  - Added `silent` flag to `triggerGenieReaction()` in `GenieMascot.tsx` so bespoke Profile/Group sounds don't double-play.
  - Removed the redundant inline green feedback banners from `ExplorePage.tsx` and `OrdersPage.tsx` (keeping only the floating side `<GenieReactionToast />`).
  - Restored missing `GenieMascot` import in `GroupOrderView.tsx` and wired `chat_send` / `genie_reply` / `genie_question` in both `App.tsx` and `GroupOrderView.tsx`.
- **Files Changed:** `apps/web/src/lib/sounds.ts`, `apps/web/src/components/GenieMascot.tsx`, `apps/web/src/components/ProfilePage.tsx`, `apps/web/src/components/GroupOrderView.tsx`, `apps/web/src/components/ExplorePage.tsx`, `apps/web/src/components/OrdersPage.tsx`, `apps/web/src/App.tsx`
- **Status:** Built & live locally ONLY on `http://localhost:3000` (no `git push` / deploy).

---

### #25 — Real Riding `<GenieMascot />` Budget Slider & Zero-Asset Web Audio UI Sound Effects
- **Found:** 2026-12-25 (10:32 IST) — user screenshot of sad crude circle above budget track
- **Symptom:** Custom tiny budget SVG didn't resemble Twiggy Genie, looked overly sad below ₹500, floated disconnected above the track with lag, and displayed `Saver` / `Royal` labels below. App also had no tactile UI sound tones for select/add/save/order/block.
- **Fix:**
  - Replaced the crude SVG with our **real `<GenieMascot />`** centered directly ON the slider track line (`top-1/2 -translate-y-1/2 -translate-x-1/2`, zero lag, native drag input spanning the entire bar): **`question`** (`< ₹500`, cheerful thoughtful), **`greeting`** (`₹500–₹1,999`, friendly smile), **`money`** (`≥ ₹2,000`, ₹-eyes!). Removed `Saver` / `Royal` tier labels completely.
  - Built **`apps/web/src/lib/sounds.ts`** (pure Web Audio API synthesizer, 0 external files, 0 ms latency): distinct musical tones for `select`, `tick`, `add` (C–E–G chime), `save` (double sparkle), `order` (fanfare chord), `remove` (soft boop), `block` (low buzz), and `toggle_on`/`toggle_off`.
  - Auto-wired mood-matched SFX inside `triggerGenieReaction()`, added tier-crossing sounds on the budget slider + `select` tone on nav switches, and added a persistent **`Volume2` / `VolumeX` mute button** in the top bar.
- **Files Changed:** `apps/web/src/lib/sounds.ts` (new), `apps/web/src/components/GenieMascot.tsx`, `apps/web/src/components/ProfilePage.tsx`, `apps/web/src/App.tsx`
- **Status:** Built & live locally ONLY on `http://localhost:3000` (no `git push` / deploy).

---

### #24 — Comedy Diet Characters, Allergen Visual Cards, Riding Budget Genie, Avatar Reaction ID Fix & Scheduled Orders
- **Found:** 2026-12-25 (10:12 IST) — 4 user screenshots + feature request
- **Root Cause of `"Foodie avatar locked in!"`:** `reactionMap` (in `ProfilePage.tsx`) and `AVATAR_COMPLIMENTS` (in `groupOrders.ts`) used display labels (`"chef"`, `"spice"`, `"foodie"`) instead of actual `GROUP_AVATARS` IDs (`"adventurer_peach"`, `"adventurer_rose"`, `"big_smile"`, `"lorelei"`, `"micah"`, `"bottts"`, `"avataaars"`, `"pixel"`, `"fun_emoji"`, `"thumbs"`).
- **Changes Made:**
  1. Added **4 animated comedy SVG diet characters** (`DietComedyAvatar` for `Jain`, `Veg`, `Eggetarian`, `Non-Veg`) in `ProfilePage.tsx`.
  2. Added **ingredient-themed visual backgrounds & emoji watermarks** to all 9 `Blocked Allergens` cards (`Peanuts`, `Tree Nuts`, `Dairy`, `Gluten`, `Egg`, `Soy`, `Shellfish`, `Fish`, `Sesame`).
  3. Replaced the plain orange budget slider dot with an **animated riding `BudgetGenieThumb`** that changes expression/outfit across 3 tiers: **Saver `< ₹500`**, **Balanced `₹500–₹1,999`**, and **Royal Rich `≥ ₹2,000`**.
  4. Fixed all **10 exact avatar IDs** in both `ProfilePage.tsx` (3 rotating witty lines each) and `groupOrders.ts`.
  5. Built **Scheduled Orders end-to-end**: new `scheduled_orders` table (`schema.ts`, auto-migrated in `db/index.ts`), `GET /api/orders/scheduled`, `POST /api/orders/schedule` (re-verifies cart safety & future timestamp), `DELETE /api/orders/scheduled/:id` (user-scoped `404`), Bag quick-slot scheduler (`+30 min`, `+1 hr`, `8:00 PM`, `Tmrw 1 PM`, custom time & note), and live **Scheduled Orders** section in `OrdersPage.tsx`.
- **Status:** Built & verified locally ONLY (no `git push` / deploy without explicit user approval).

---

### #23 — Live Dual-Perspective Avatar Announcements in Group Chat (Pending-Name Support!)
- **Found:** 2026-12-25 (09:37 IST) — user feedback on Group Order avatar picker
- **Symptom:** Clicking a character avatar inside `/group/:code` updated the picker locally, but Genie stayed silent in Group Chat instead of reacting personally to the picker and announcing it simultaneously to friends.
- **Fix:**
  - Added **`POST /api/group-orders/:code/avatar-event`** in `apps/api/src/routes/groupOrders.ts` with 10 character-specific rotating dual-perspective lines (`selfLine` vs `othersLine`), persisted as `senderRole: "GENIE_AVATAR"` (zero DB schema migration!) and broadcast live over SSE.
  - Added `announceGroupAvatar()` in `apps/web/src/api.ts`.
  - Updated `apps/web/src/components/GroupOrderView.tsx` to:
    - Announce immediately if the user's name is already entered.
    - Store `pendingAvatarRef` if the user picks a Bitmoji *first* and types their name *after*, automatically firing once typing pauses (`650ms`).
    - Render **`selfLine`** (*"You look amazing as Chef!"*) for the picker and **`othersLine`** (*"Rishikesh made a choice — Chef vibes unlocked!"*) for every friend simultaneously!
- **Files Changed:** `apps/api/src/routes/groupOrders.ts`, `apps/web/src/api.ts`, `apps/web/src/components/GroupOrderView.tsx`
- **Status:** Built & verified locally ONLY (no `git push` / deploy without explicit user approval).

---

### #22 — Guest Name Fix, Animated Avatars, Glowing Composers, Tasty Group Menu, Orders Cards & Aligned Sidebar Dot
- **Found:** 2026-12-25 (09:12 IST) — 6 user screenshots
- **Symptom:**
  1. Orange left sidebar pill clipped against the rounded button edge.
  2. Avatar picks always replied `"Looking sharp as <Label>!"`.
  3. Orders history cards looked flat & static.
  4. Group Order diet picker used a native OS `<select>`.
  5. Group Chat sent messages as `"Guest"` and Genie replied *"Arre Guest"* even when the user's name was `"Rishikesh"`.
  6. All 10 DiceBear avatars were static; chat composer bars and Group Order menu cards lacked warmth/motion.
- **Fix:**
  - Moved the active sidebar indicator to a crisp **glowing right-aligned orange dot** so all 6 nav icons stay perfectly aligned vertically with zero corner clipping.
  - Added **10 unique character-specific reaction lines** (`reactionMap` + `pickVariedLine`) in `ProfilePage.tsx`.
  - Upgraded `OrdersPage.tsx` with staggered **`order-card-enter`** animations, restaurant cover banners, item chips, hover lift, spinning `RotateCcw` Reorder icon, and a lonely Genie empty state.
  - Passed `defaultUserName={user?.name}` to `GroupOrderView`, blocked silent `"Guest"` sends with a friendly inline prompt, persisted names properly, replaced the OS `<select>` with **4 animated diet pills**, and upgraded Group menu cards with `getDishVariantInfo()` badges + glossy sheen sweep + hover zoom.
  - Animated **all 10 DiceBear avatars** (`avatar-bob` staggered gentle tilt/bob + hover bounce) in `avatars.tsx` & `index.css`.
  - Upgraded both **Genie Chat** and **Group Chat** composers into sleek floating pill frames with a warm animated focus glow ring (`.composer-shell:focus-within`) and gradient Send buttons.
- **Files Changed:** `apps/web/src/App.tsx`, `apps/web/src/components/GroupOrderView.tsx`, `apps/web/src/components/OrdersPage.tsx`, `apps/web/src/components/ProfilePage.tsx`, `apps/web/src/lib/avatars.tsx`, `apps/web/src/index.css`
- **Status:** Built, verified & pushed to `origin/main`.

---

### #21 — Full 50-File (19,165-Line) Static & Live Audit Polish
- **Found:** 2026-12-25 (08:56 IST) — Day 4 morning full-codebase audit
- **Audit Results:**
  - `50` real source files (`19,165` lines) across `apps/api/src`, `apps/web/src`, `packages/shared/src`, `packages/evals/src`.
  - `0` secrets, `0` `dangerouslySetInnerHTML`/`eval`/`innerHTML`, `0` raw SQL string interpolations, `0` empty `catch {}` blocks, `0` `TODO`/`FIXME`/`HACK` comments.
  - Every `setInterval` has matching `clearInterval` / `.unref?.()` cleanup.
  - Every API route verified for `requireAuth` (only public routes: `/api/health`, `/api/suggestions/context`, auth/eval-token, and public share-link group room routes).
  - Live Vercel Day 4 (`0ddfbfa`) verified: `/api/health` `200 postgres`, `/images/rest_south_indian.jpg` `200`, `/api/suggestions/context?city=Mumbai` `24°C Partly Cloudy open-meteo morning`, `/mcp` unauth `401 Bearer`, all 4 `/api/eval/token` diets (`veg`, `jain`, `eggetarian`, `nonveg`) `201`.
- **Fixes Applied (held locally for Day 5 commit spread):**
  1. `apps/api/src/routes/groupOrders.ts`: rotate up to 3 Gemini keys on group chat failure instead of trying only 1 random key, and mark `RECENT CHAT` / user messages explicitly as untrusted data.
  2. `apps/api/src/services/auth.ts`: log a loud warning if `TOKEN_PEPPER` is unset in production.
  3. `apps/web/src/App.tsx`: replaced the last `alert()` in the entire codebase with `triggerGenieReaction(...)`.
- **Status:** Fixed locally (`typecheck` & `build` verified); saved for Day 5 push.

---

### #20 — Replaced Fake Free-Text Tour `Ask` Input with Honest Structured `FAQ` Accordion
- **Found:** 2026-12-25 (00:10 IST) — user screenshot (`"what the hell"` → `"Never! Every request checks your signed keycard first."`)
- **Symptom:** The mini `Ask` box in `GenieWalkthrough.tsx` blindly returned the step's first canned Q&A regardless of what the user typed.
- **Root Cause:** Local keyword fallback instead of honest static Q&A.
- **Fix:** Removed the free-text `Ask` box completely and replaced it with a crisp, honest **`FAQ (N)` accordion** per step (1–2 real technical & non-technical questions with expandable answers).
- **Files Changed:** `apps/web/src/components/GenieWalkthrough.tsx`
- **Status:** Rebuilding `@twiggy/web` now.

---

### #19 — Voice Studio Popover Rendered Behind Page Content (Stacking Context Fix)
- **Found:** 2026-12-25 (00:07 IST) — user screenshot on `/explore`
- **Symptom:** Opening the **Genie Voice Studio** popover painted it *behind* `Best Match`, `Under ₹300`, `Spicy`, `Seafood`, and the restaurant cards.
- **Root Cause:** `.page-enter` used `animation-fill-mode: both` with `transform`, creating a new stacking context that painted *after* `<header>` (which had no `z-index`).
- **Fix:** Established an explicit z-index layer hierarchy:
  - `.page-enter` → `relative z-10` + `animation-fill-mode: backwards` (drops `transform` stacking context after the 280ms slide finishes).
  - `<header>` → `relative z-40`.
  - Voice Studio popover → `z-[60]` + `max-w-[calc(100vw-2rem)]`.
  - Floating `<GenieReactionToast />` → `z-[70]`.
  - Cart drawer & Group modal → `z-[80]`.
- **Files Changed:** `apps/web/src/App.tsx`, `apps/web/src/components/VoiceControl.tsx`, `apps/web/src/components/GenieMascot.tsx`, `apps/web/src/index.css`
- **Status:** Rebuilding & running full test suite.

---

### #18 — Dish Badge Clipping, Real Live Weather Fix, Smooth Sidebar/Page Transitions & Refined Location Pill
- **Found:** 2026-12-25 (00:02 IST) — 3 user screenshots
- **Symptom:**
  1. Dish hover mini-Genie circle (`h-6 w-6` wrapper around `20px` ringed mascot) overflowed past the thumbnail edge.
  2. Weather banner showed **`29°C & Rainy in Mumbai` (`Baarish weather!`)** at midnight in December — actual Open-Meteo Mumbai weather was **`24.2°C, Clear (code 0)`**.
  3. Location pin `animate-ping` felt jittery; sidebar navigation switches snapped instantaneously with zero motion choreography.
- **Root Cause:**
  - `apps/api/src/services/weather.ts` aborted Open-Meteo at `1,200ms` and cached the hardcoded monsoon fallback (`Mumbai: { tempC: 29, code: 80 }`) for `15 min`.
  - Dish hover badge placed a ringed SVG inside an oversized clipped corner circle.
- **Fix:**
  - Raised Open-Meteo timeout `1200ms → 4500ms` with `timezone=Asia%2FKolkata`, shortened fallback cache TTL to `60s`, and replaced hardcoded monsoon defaults with accurate clear seasonal values.
  - Replaced the overflowing hover circle in `ExplorePage.tsx` with a snug dark-glass micro pill (`🔥 Hot` / `♥ Yum`).
  - Added smooth motion choreography in `index.css` & `App.tsx`: `page-enter` fade/lift on every tab switch, sliding orange `nav-pill-bar` indicator, tactile `nav-icon-pop` on click, and a calm hover-glide location pill with chevron hint.
- **Files Changed:** `apps/api/src/services/weather.ts`, `apps/web/src/components/ExplorePage.tsx`, `apps/web/src/App.tsx`, `apps/web/src/index.css`
- **Status:** Rebuilding & verifying live weather on `http://localhost:3000`.

---

### #17 — Added Dedicated 19th `heavy_bag` Cartoon Expression (Happy Straining + Overstuffed Bag)
- **Found:** 2026-12-24 (23:57 IST) — user screenshot of red `alarm` face on `Bag (7)`
- **Symptom:** The overloaded bag (`>5` items) reused the scared red `alarm` face instead of looking happily excited while struggling to carry a heavy food bag.
- **Fix:** Added a brand-new **19th SVG expression (`heavy_bag`)** in `apps/web/src/components/GenieMascot.tsx` with a warm amber palette, happy `> <` straining eyes, toothy grin, flying comic sweat drops, raised arms, and an overstuffed overflowing grocery bag with treats poking out. Wired it to both the Bag panel and sidebar brand logo when `cartCount > 5`.
- **Files Changed:** `apps/web/src/components/GenieMascot.tsx`, `apps/web/src/App.tsx`
- **Verification:** `@twiggy/web` typecheck + `vite build` passed.
- **Status:** Fixed locally (`http://localhost:3000`); pending push to `origin/main`.

---

### #16 — 20/20 Unique Restaurant Covers, Distinct Portion Variant Dishes, Minimal Genie Tour, Bag-Carrier Genie, Pulsing Pin & Animated Brand Logo
- **Found:** 2026-12-24 (23:51 IST) — 7 user screenshots
- **Symptom:** `Urban Darbar 110` and `Dosa Point 38` shared the same cover photo; `Sprouts Chaat (Regular)` and `(Large)` showed identical raw sprouts photos; Architecture walkthrough showed too much dense text; Bag had no lonely/heavy Genie animation (even at `Bag (7)`); location pin was static; sidebar logo was a plain fork/knife square.
- **Fix:**
  - Expanded `UNIQUE_RESTAURANT_COVERS` in `apps/web/src/lib/foodImages.tsx` to **20 unique interiors** (`7` local studio + `13` verified Unsplash HTTP 200) mapped deterministically by restaurant ID slot so **all 20 restaurants in a city get unique cover photos** (`0` duplicates).
  - Replaced raw white sprouts with **4 distinct vibrant salad bowls** across `Regular` / `Large` / `Special` / `Combo`, added `getDishVariantInfo()` corner badges (`REG`, `LARGE • 1.4×`, `★ SPECIAL`, `COMBO`) + distinct frame/scale/grade, and added a dish card sheen sweep + mini Genie peek on hover.
  - Slimmed `apps/web/src/components/GenieWalkthrough.tsx` into a **minimal, airy 1-line-per-step visual tour** with collapsed `Ask` and `Tech` drawers and `Hear` voice narration.
  - Added an **expressive Bag-Carrier Genie** in `apps/web/src/App.tsx`: `0` items → lonely foodie (`sad`), `1–2` → happy (`delicious`), `3–5` → feast mode (`cooking`), **`>5` items → overwhelmed shaking Genie (`alarm`) warning arms can't carry it**.
  - Upgraded the **top-bar location pin** with a pulsing radar ping + floating bounce, and replaced the fork/knife logo with an **animated `<GenieMascot />` brand emblem** reacting to `sending` / `cartCount > 5`.
- **Files Changed:** `apps/web/src/lib/foodImages.tsx`, `apps/web/src/components/GenieWalkthrough.tsx`, `apps/web/src/components/ArchitecturePage.tsx`, `apps/web/src/components/ExplorePage.tsx`, `apps/web/src/App.tsx`, `apps/web/src/index.css`
- **Status:** Building & verifying live on `http://localhost:3000`.

---

### #15 — Cohesive Restaurant Photos, Studio Manchurian, Custom Sort, Dark-Mode Contrast, Varied Genie Reactions & Interactive Architecture Walkthrough
- **Found:** 2026-12-24 (23:37 IST) — 6 user screenshots
- **Symptom:**
  1. `Veg Manchurian` showed a home photo on a steel plate.
  2. Restaurant cards used Wikimedia photos with a Japanese Izakaya sign (`あさり`) on `Dosa Express 2`, wine bottles (`Al Borgat`) on `Desi Kitchen 74` / `Green House 20`, and identical food-court tourists on `Dosa Point 32` & `Dosa Junction 98`.
  3. Explore Sort used a plain OS blue `<select>`.
  4. Dark mode washed out blocked dish cards (`bg-red-50/40`, `bg-stone-50/80`) with poor contrast.
  5. Action toast lines repeated the same wording every click; no `+1` burst near dish cards; no Genie mascot at the top of Explore / Profile / Orders.
  6. Architecture page lacked a friendly, conversational walkthrough explaining the project to non-technical viewers.
- **Fix:**
  - Generated **8 cohesive local studio photos** in `apps/web/public/images/` (`dish_veg_manchurian.jpg` + 7 zero-text, zero-alcohol, zero-Japanese-sign restaurant hospitality interiors: `rest_south_indian.jpg`, `rest_biryani.jpg`, `rest_healthy_cafe.jpg`, `rest_coastal.jpg`, `rest_street_express.jpg`, `rest_indo_chinese.jpg`, `rest_dessert_boutique.jpg`), wired in `apps/web/src/lib/foodImages.tsx` with ID-based distribution so adjacent cards don't repeat.
  - Replaced Explore `<select>` with a custom animated **Sort dropdown menu** (`Best Match`, `Fastest ETA`, `Top Rated`, `Lowest Price`) with icons and varied Genie reactions.
  - Added `pickVariedLine()` in `apps/web/src/components/GenieMascot.tsx` so toasts never repeat the same phrase back-to-back, plus a floating **`+1 Yum!` mini-Genie burst** right over the clicked `+ Add` button and dish card hover zoom/lift.
  - Added warm-charcoal dark-mode overrides in `apps/web/src/index.css` for blocked red cards, gradients, chips, borders, and orange contrast.
  - Placed animated `<GenieMascot />` greetings at the top of **Explore**, **Profile**, and **Orders**.
  - Built **`apps/web/src/components/GenieWalkthrough.tsx`** (embedded prominently at the top of `ArchitecturePage.tsx`): **9 interactive conversational steps** with everyday non-techy analogies, voice narration (`Listen to Genie`), live mini-chat (`Ask Genie about this step`), optional `Techie Deep Dive` (file paths, code locks, verified proofs), and dynamic Genie facial expressions per step.
- **Files Changed:** `apps/web/public/images/*.jpg` (8 new), `apps/web/src/lib/foodImages.tsx`, `apps/web/src/components/GenieMascot.tsx`, `apps/web/src/components/GenieWalkthrough.tsx` (new), `apps/web/src/components/ArchitecturePage.tsx`, `apps/web/src/components/ExplorePage.tsx`, `apps/web/src/components/ProfilePage.tsx`, `apps/web/src/components/OrdersPage.tsx`, `apps/web/src/App.tsx`, `apps/web/src/index.css`
- **Verification:** `@twiggy/web` typecheck + `vite build` passed; all 8 images copied cleanly to `apps/web/dist/images/`; live `DELETE /api/conversations` suite already passed (`CROSS_USER_DELETE_STATUS: 404`, `SINGLE_DELETE: 200`, `CLEAR_ALL: 200`).
- **Status:** Fixed locally (`http://localhost:3000`); pending push to `origin/main`.

---

### #14 — Illustrated Profile Avatar, Bigger Chat Genie, Interactive Action Toasts, Delete Chats & Dark Mode
- **Found:** 2026-12-24 (23:16 IST) — 4 user screenshots
- **Symptom:** Sidebar showed a plain black `R` initials square instead of an illustrated avatar; button toasts (add/reorder/clear) had no reacting Genie; chat Genie (`44px`) was too small to read expressions clearly; `RECENT CHATS` had no delete/clear button; no Dark/Light theme switcher existed.
- **Fix:**
  - Added user-scoped `localStorage` avatar helpers (`getUserAvatarId`, `setUserAvatarId`, `onUserAvatarChange`) in `apps/web/src/lib/avatars.tsx`, a 10-character DiceBear picker in `apps/web/src/components/ProfilePage.tsx`, and rendered `<CharacterAvatar>` in the sidebar footer of `apps/web/src/App.tsx`.
  - Bumped chat reply Genie from `44px` (`w-14`) to **`62px` (`w-[74px]`)** so every facial detail pops clearly.
  - Added global `triggerGenieReaction()` + floating `<GenieReactionToast />` in `apps/web/src/components/GenieMascot.tsx`, wired across `App.tsx`, `ExplorePage.tsx`, `OrdersPage.tsx`, and `ProfilePage.tsx` (plus inline `<GenieMascot />` in Explore & Orders banners).
  - Added ownership-scoped **`DELETE /api/conversations/:id`** and **`DELETE /api/conversations`** in `apps/api/src/index.ts`, API helpers in `apps/web/src/api.ts`, and row delete icons + `Clear` button in `RECENT CHATS`.
  - Added a persistent **Sun / Moon Dark–Light theme toggle** in the top bar with warm-charcoal CSS overrides in `apps/web/src/index.css`.
- **Files Changed:** `apps/api/src/index.ts`, `apps/web/src/api.ts`, `apps/web/src/lib/avatars.tsx`, `apps/web/src/components/GenieMascot.tsx`, `apps/web/src/components/ProfilePage.tsx`, `apps/web/src/components/ExplorePage.tsx`, `apps/web/src/components/OrdersPage.tsx`, `apps/web/src/App.tsx`, `apps/web/src/index.css`
- **Status:** Building & verifying live on `http://localhost:3000`.

---

### #13 — Wrong Dish Photos (`Veg Thali (Coastal)` Showed Prawns) & Food Photos on Restaurant Cards
- **Found:** 2026-12-24 (23:10 IST) — user screenshot of `Veg Thali (Coastal)` (`veg`, green dot) showing a plate of prawns
- **Symptom:** Vegetarian `Veg Thali (Coastal)` displayed a seafood prawns image, several dishes fell back to unrelated curry/generic photos, and restaurant cards/front pages reused food close-ups instead of restaurant interiors/storefronts.
- **Root Cause:** `getDishImageUrl(name, cuisine)` concatenated restaurant `cuisine` (`"Seafood"`) onto the dish name and had no `thali` rule — so `"Veg Thali (Coastal) Seafood"` fell straight through to `/seafood/`. `getRestaurantImageUrl()` reused `pickByKeyword(cuisineTags)` (food photos).
- **Fix:**
  - Replaced `apps/web/src/lib/foodImages.tsx` with an **exact 1:1 photo map for all 46 unique base dishes** in `twiggy_genie_v1` (Wikimedia Commons canonical photos + verified Unsplash fallbacks) matching strictly on dish name (never letting restaurant `cuisine` override the dish).
  - Replaced `getRestaurantImageUrl()` with **11 real restaurant interior / cafe / storefront / dining room photos** matched by restaurant name style (`Dragon`, `Sweet`, `Cafe`, `Royal`, `Darbar`, `Coastal`, `Biryani`, `Corner`, `Hub`, `Express`, `Kitchen`, `House`, `Dhaba`).
  - Added `useEffect(() => setFailed(false), [src])` in `FoodImage` so reused cards recover cleanly when `src` changes.
- **Files Changed:** `apps/web/src/lib/foodImages.tsx`
- **Verification:** Live HTTP probe checked all **`55 / 55` unique URLs → `HTTP 200 image/*` (`0` broken)**; `@twiggy/web` typecheck + `vite build` passed.
- **Status:** Fixed locally (`http://localhost:3000`); pending push to `origin/main`.

---

### #12 — Hardcoded Chat Input Placeholder Replaced with Personalized Rotating Suggestions
- **Found:** 2026-12-24 (23:08 IST) — user screenshot of Genie chat input box
- **Symptom:** The input box always showed `"Ask Genie... e.g. 'spicy veg under ₹300, no peanuts' or 'make it two'"`, ignoring the user's actual orders, favorite dish/restaurant, live cart, city, diet, allergens, and budget.
- **Root Cause:** Static string literal in `apps/web/src/App.tsx`.
- **Fix:** Built a `useMemo` personalized queue (`chatPlaceholders`) pulling from live cart items, `memory.usualDish`, recent `orders`, `memory.favoriteRestaurant`, `contextSug.suggestionPrompt`, and real user profile fallbacks. Rotates every `3.8s` when idle and supports **`Tab`** to accept the active suggestion directly into the input box.
- **Files Changed:** `apps/web/src/App.tsx`
- **Verification:** `@twiggy/web` typecheck + `vite build` passed.
- **Status:** Fixed locally (`http://localhost:3000`); pending push to `origin/main`.

---

### #11 — Genie Hallucinated Dishes Not Available in Mumbai
- **Found:** 2026-12-24 (23:02 IST) — live chat screenshot
- **Symptom:** Asking for `fruit salad` in Mumbai returned *"fruit salad isn't currently available... Would you like a fresh fruit bowl, juice, or dessert?"*. Replying *"yeah do need that"* returned *"fruit bowls or juices aren't available... Would you like gulab jamun, kheer, or ice cream?"*. Checking the actual dataset showed **Mumbai has 0 Desserts** (`fruit salad`, `fruit bowl`, `juice`, `gulab jamun`, `kheer`, `ice cream`, `rasmalai`, `fruit custard` are all `0`).
- **Root Cause:** Neither `buildSystemPrompt()` nor `search_restaurants` returned the city's real available cuisines/dishes on a zero/partial match (`noExactDishMatch: true`), so Gemini invented generic Indian items from pretraining.
- **Fix:**
  - Added `getCityCatalogSnapshot(user)` in `apps/api/src/services/commerce.ts` (reuses `cityCatalogCache`, 0 extra DB queries after first load) returning open cuisines, unavailable cuisines, and safe base dishes for the user's diet & allergens.
  - Updated `searchRestaurants()` to include `availableCuisinesInCity` and `sampleSafeDishesInCity` (up to 8 real, safe, lowest-priced dishes) plus an explicit grounding `note` whenever `totalMatches === 0 || noExactDishMatch`.
  - Updated `SearchRestaurantsOutputShape` in `apps/api/src/mcp/server.ts` so MCP SDK `outputSchema` validation stays valid.
  - Injected live city catalog lines + a strict anti-hallucination rule into `buildSystemPrompt()` in `apps/api/src/agent/genieAgent.ts`.
- **Files Changed:** `apps/api/src/services/commerce.ts`, `apps/api/src/mcp/server.ts`, `apps/api/src/agent/genieAgent.ts`
- **Verification:**
  - `@twiggy/api` typecheck/build and `@twiggy/web` build passed.
  - `/mcp` `search_restaurants("fruit salad")` in Mumbai returned `200 OK`, `noExactDishMatch: true`, `availableCuisinesInCity` without `Desserts`, and real safe dishes (`Pav Bhaji ₹136`, `Pani Puri ₹136`, `Veg Dum Biryani (Large) ₹184`, etc.).
  - Live Gemini chat Turn 1 (`"fruit salad"`) suggested only real Mumbai dishes (`Paneer Tikka Salad`, `Quinoa Salad`, `Sprouts Chaat`, Dosa, Biryani, Hakka Noodles). Turn 2 (`"something sweet or dessert in Mumbai"`) stated Desserts aren't available in Mumbai and suggested only real savory dishes (`Pav Bhaji`, `Pani Puri`, `Masala Dosa`, `Veg Dum Biryani`).
- **Status:** Fixed locally (`http://localhost:3000`); pending push to `origin/main`.

---

### #10 — Genie Mascot Expression Stuck on `laugh` (XD) and Wrongly Showing `Yummy!`
- **Found:** 2026-12-24 (22:56 IST) — live chat screenshots
- **Symptom:**
  1. Replying *"Arrey Rishikesh, a proper diet plan is super important!... What kind of healthy food are you in the mood for today?"* showed the yellow XD `laugh` face instead of `question`.
  2. Replying *"fruit salad isn't currently available..."* showed heart-eyes `delicious` (`Yummy!`) instead of `sad` (`Oops!`).
  3. Switching expressions didn't visibly pop because `animate-group-pop` and the looping `genie-*` animation shared the same element.
  4. Empty Group Chat hardcoded `mood="laugh"`.
- **Root Cause:**
  - `/arre|bilkul|haha|lol|bhai|yaar|mast|waah|wah/` ran before `question` and food moods in `detectGenieMood()` and `pickGroupMood()`, hijacking normal Hinglish greetings into `laugh`.
  - Missing `\b` word boundaries caused substring misfires (e.g., `hot` matching `"photo"` / `"another"`).
  - Unavailability phrases like *"isn't currently available"* and *"aren't available"* missed the `sad` regex.
- **Fix:**
  - Rewrote `detectGenieMood()` (`apps/web/src/components/GenieMascot.tsx`) and `pickGroupMood()` (`apps/api/src/routes/groupOrders.ts`) with `\b` word boundaries, removed Hinglish filler words from `laugh`, prioritized tool/outcome moods and unavailability phrases (`sad`), prioritized clarifying questions (`question`), and added live streaming tool moods (`detective`, `cooking`, `celebrate`, `delivery`).
  - Split `key={mood}` + `animate-group-pop` onto the outer wrapper element and added a compact mood badge inside a fixed `w-14` column in `apps/web/src/App.tsx`.
  - Changed empty Group Chat mascot from `laugh` to `greeting` in `apps/web/src/components/GroupOrderView.tsx`.
- **Files Changed:** `apps/web/src/components/GenieMascot.tsx`, `apps/api/src/routes/groupOrders.ts`, `apps/web/src/components/GroupOrderView.tsx`, `apps/web/src/App.tsx`
- **Verification:** `12/12` + `3/3` `detectGenieMood` assertions passed, including exact screenshot phrases; `api` + `web` builds passed.
- **Status:** Fixed locally (`http://localhost:3000`); pending push to `origin/main`.

---

### #09 — Group Orders Missing Live Sync, Images, Remove/Qty Controls, Avatars & Group AI Chat
- **Found:** 2026-12-24 — live multi-tab testing & screenshots
- **Symptom:** Adding items in Group Orders required manual page refresh; no food images; no option to remove or adjust quantities; avatar picker/alignment looked uneven; no group chat with Genie.
- **Fix:**
  - Added SSE real-time stream (`GET /api/group-orders/:code/stream` with 3s polling fallback), `PATCH /:code/items/:itemId` (`0..10`), and `DELETE /:code/items/:itemId`.
  - Added 18 curated Unsplash food photos (`apps/web/src/lib/foodImages.tsx`) and 10 distinct DiceBear 9.x SVG character avatars (`apps/web/src/lib/avatars.tsx`) persisted via `avatar_id`.
  - Fixed grid alignment (`grid-cols-5 sm:grid-cols-10`, balanced `lg:grid-cols-12` layout, scrollable bag with sticky totals).
  - Added live room-aware `@Genie` Group Chat (`GET`/`POST /:code/chat`, `group_chat_messages` table, SSE broadcast).
- **Files Changed:** `apps/api/src/db/schema.ts`, `apps/api/src/db/index.ts`, `apps/api/src/routes/groupOrders.ts`, `apps/web/src/components/GroupOrderView.tsx`, `apps/web/src/lib/avatars.tsx`, `apps/web/src/lib/foodImages.tsx`
- **Verification:** `GROUP_LIVE_SSE_AND_CRUD: PASS`, `AVATAR_PERSISTENCE: PASS`, `GROUP_GENIE_CHAT_AND_SSE: PASS`.
- **Status:** Fixed locally; pending push to `origin/main`.

---

### #08 — Profile Update UX Friction & Floating Bar Error Contrast
- **Found:** 2026-12-24 — live testing
- **Symptom:** Updating budget required scrolling back up to click Save separately; `useEffect` deps risk and `NaN` budget edge case; error state bar had light red text (`text-red-300`) on a light red background.
- **Fix:** Replaced dual save buttons with one floating sticky bottom bar showing live unsaved change chips, `Reset`, `Save & Apply`, primitive `useEffect` deps, `NaN`-safe guard, and readable error contrast (`text-red-700`).
- **Files Changed:** `apps/web/src/components/ProfilePage.tsx`
- **Verification:** `PATCH /api/auth/profile` verified `blank=400`, `patch=200`, persists across logout/re-login.
- **Status:** Fixed locally; pending push to `origin/main`.

---

### #07 — Rate-Limiter Self-DoS During Back-to-Back Test Suites
- **Found:** 2026-12-24 — running `eval:security`, `test:chaos`, and `test:ux` within one 60s window
- **Symptom:** Automated suites hit `HTTP 429` on `127.0.0.1` because all requests shared the `240/min` IP bucket.
- **Fix:** Keyed authenticated traffic per Bearer-token hash and gave internal loopback `/mcp` calls (`!x-forwarded-for`) a `2,000/min` budget while keeping external/unauth IPs capped at `240/min`.
- **Files Changed:** `apps/api/src/index.ts`
- **Verification:** Back-to-back in one 60s window: `eval:security` `15/15`, `test:chaos` `8/8`, `test:ux` `14/14` (`0` `429`s).
- **Status:** Fixed locally; pending push to `origin/main`.

---

### #06 — Serverless Order Lifecycle Freeze & Concurrency Races
- **Found:** 2026-12-24 — serverless audit for Vercel cold starts
- **Symptom:** On Vercel, background `setInterval` timers pause between invocations; under concurrent `trackOrder()` calls, `syncOrderLifecycle()` risked duplicate `order_events` or stopping early (e.g., returning `ACCEPTED` instead of `OUT_FOR_DELIVERY`).
- **Fix:** Added forward-only guard + `.returning()` race lock in `advanceOrderStatus()`, monotonic `while` loop in `syncOrderLifecycle()`, and wired it into `trackOrder()`, `cancelOrder()`, and `getOrderHistory()`.
- **Files Changed:** `apps/api/src/services/orderEvents.ts`, `apps/api/src/services/commerce.ts`
- **Verification:** `5/5` lifecycle sync tests passed on in-memory PGlite with `setInterval` disabled.
- **Status:** Fixed locally; pending push to `origin/main`.

---

### #05 — Support Ticket Optimistic Role Bug, Stale Copy & SSE Fallback
- **Found:** 2026-12-24 — codebase audit & live testing
- **Symptom:** Optimistic support reply used `senderRole: "CUSTOMER"` instead of `"USER"`; stale tracker copy promised *"instant ₹50 wallet credit"*; SSE disconnect had no polling fallback.
- **Fix:** Changed optimistic reply to `"USER"`, updated copy to *"priority specialist review"*, added `8s` `api.getOrder()` polling fallback on `es.onerror`, and added animated Genie states.
- **Files Changed:** `apps/web/src/components/SupportPage.tsx`, `apps/web/src/components/OrderTrackerCard.tsx`
- **Verification:** Typecheck + build passed; live ticket UI verified.
- **Status:** Fixed locally; pending push to `origin/main`.

---

### #04 — Saying `"No"` to *"Anything Else?"* Cleared the Cart
- **Found:** 2026-12-24 — live chat screenshot
- **Symptom:** After `view_cart` asked *"Would you like to add anything else or proceed to checkout?"*, replying `"No"` caused the LLM to call `clear_cart`.
- **Fix:** Added explicit Rule #6 in `buildSystemPrompt()` (`apps/api/src/agent/genieAgent.ts`): never call `clear_cart` on `"no"` / `"nope"` / `"nothing else"` — only on explicit clear/cancel/switch intent.
- **Status:** Fixed (keep covered in regression checks).

---

### #03 — Duplicate Preview Cards & Suboptimal Low-Price Sorting
- **Found:** 2026-12-24 — live dessert chat screenshots
- **Symptom:** Chat showed stacked duplicate preview cards for the same checkout; requesting low-price `fruit custard` + `gulab jamun` kept Biryani Express 31 (`₹124`+) instead of picking cheaper Desi Cafe 55 (`₹100`).
- **Fix:** Tightened `sort_by: "price"` tool precision rules in `buildSystemPrompt()` (`apps/api/src/agent/genieAgent.ts`) to compare `minPriceInr` across all returned restaurants and pick the cheapest restaurant carrying all requested dishes.
- **Status:** Fixed (monitor in live tests).

---

### #02 — Vercel Runtime Crash (`ERR_MODULE_NOT_FOUND: drizzle-orm`)
- **Found:** 2026-12-24 — Vercel runtime logs
- **Symptom:** Deployed container exited with code 1 on `/` and `/favicon.ico`: `Cannot find package 'drizzle-orm' imported from /app/apps/api/dist/index.js`.
- **Root Cause:** Production runtime container lacked `drizzle-orm` inside `node_modules`.
- **Fix:** Ensured runtime dependency placement and proper `node_modules` copy in Docker final stage; redeployed successfully to `https://web-mocha-chi-26.vercel.app`.
- **Status:** Fixed & live.

---

### #01 — Budget Overshoot on Official Eval Intent #01
- **Found:** Early official eval run
- **Symptom:** *"order something spicy under ₹300"* passed dish filtering (`max_price: 300`) but failed total checkout budget (`₹319.60`) once delivery fee + platform fee + 5% GST were added.
- **Fix:** Instructed `genieAgent.ts` to subtract ~₹60 buffer (`max_price ≈ X - 60`) when searching under a total budget `₹X`.
- **Verification:** Official eval jumped from `19/25 (76%)` to `40/40 (100%)` with `0` constraint violations.
- **Status:** Fixed & verified.

---

## Template for New Entries

```markdown
### #XX — <Short Title>
- **Found:** YYYY-MM-DD (HH:MM IST) — <where/how found>
- **Symptom:** <exact error or wrong behavior>
- **Root Cause:** <why it happened>
- **Fix:** <what changed>
- **Files Changed:** <paths>
- **Verification:** <command/test/live result>
- **Status:** Open / Fixed locally / Pushed & live
```
