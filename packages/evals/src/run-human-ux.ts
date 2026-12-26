/**
 * Human Multi-Turn UX Regression Suite (`npm run test:ux`)
 *
 * Captures every real-world bug caught during live human testing:
 *   1. Bare "No" after viewing cart must NOT wipe the cart
 *   2. Explicit "clear my cart" empties cart AND clears pendingConfirmationId
 *   3. "make it two" after preview updates qty=2 AND emits 1 fresh preview card
 *   4. "yes make it two instead" edits instead of placing an order
 *   5. "preview my order please" triggers Express Preview in 1 MCP call
 *   6. "Confirm & Order" button triggers Express Checkout in 1 call (0 duplicate previews)
 *   7. Stale preview after cart drift rejects stale checkout & emits 1 fresh preview
 *   8. Casual "yeah do it" / "haan kar do" on >₹2,000 keeps preview in 0 tools
 *   9. Explicit high-value button completes >₹2,000 checkout cleanly
 *  10. Emoji affirmation "  yes! 👍  " places 1 order; "yes 👎" blocks (UTF-16 surrogate check)
 *  11. Concurrent double-click Confirm creates EXACTLY 1 order
 *  12. Typo "desert" returns only Desserts (no unrelated cuisine cards)
 *  13. "fruit custard and gulam gamun in low prices" picks Desi Cafe 55 (₹100)
 *  14. Support claim rejects blank/short descriptions (400), neg/over-cap partials (400),
 *      and returns updated ticket + wallet directly (no full-list re-download needed)
 *  15. Group order hides host diet publicly and warns host on POST /preview
 *  16. Adding an allergen to profile AFTER add_to_cart still blocks checkout (400)
 *
 * Usage:
 *   BASE_URL=http://127.0.0.1:3000 npm run test:ux
 */
import "dotenv/config";

const BASE_URL = (process.env.BASE_URL ?? "http://127.0.0.1:3000").replace(/\/+$/, "");
const TINY_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

interface Result {
  id: string;
  name: string;
  pass: boolean;
  detail: string;
}

const results: Result[] = [];
const rec = (id: string, name: string, pass: boolean, detail: string) => {
  results.push({ id, name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"} [${id}] ${name} :: ${detail}`);
};

async function newUser(profile: { diet: string; allergens: string[]; city: string; budget: number }) {
  const { token } = (await (
    await fetch(`${BASE_URL}/api/eval/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(profile),
    })
  ).json()) as { token: string };
  const h = { "Content-Type": "application/json", Authorization: `Bearer ${token}` };
  const conv = (await (
    await fetch(`${BASE_URL}/api/conversations`, {
      method: "POST",
      headers: h,
      body: JSON.stringify({ title: "human_ux_regression" }),
    })
  ).json()) as { id: string };

  const send = async (message: string, uiAction: string | null = null) =>
    (await (
      await fetch(`${BASE_URL}/api/conversations/${conv.id}/messages`, {
        method: "POST",
        headers: h,
        body: JSON.stringify({ message, uiAction }),
      })
    ).json()) as {
      reply?: string;
      pendingConfirmationId?: string | null;
      pendingRequiresHighValue?: boolean;
      pendingTotalInr?: number | null;
      toolTraces?: Array<{ tool: string; status: string; latencyMs?: number }>;
      cards?: Array<Record<string, unknown>>;
      providerUsed?: string;
    };

  const cart = async () =>
    (await (await fetch(`${BASE_URL}/api/cart`, { headers: h })).json()) as {
      isEmpty: boolean;
      totalInr?: number;
      subtotalInr?: number;
      restaurant?: { name: string } | null;
      items?: Array<{ quantity: number; name: string; unitPriceInr: number }>;
    };

  const orders = async () =>
    ((await (await fetch(`${BASE_URL}/api/orders`, { headers: h })).json()) as {
      orders?: Array<{ orderId: string; status: string; totalInr: number }>;
    }).orders ?? [];

  const seedSafeDish = async (
    city = "Bengaluru",
    pred: (d: { safeForUser: boolean; priceInr: number; allergens?: string[] }) => boolean = (d) =>
      d.safeForUser && d.priceInr <= 300
  ) => {
    const sr = (await (
      await fetch(`${BASE_URL}/api/restaurants?city=${encodeURIComponent(city)}&limit=20`, { headers: h })
    ).json()) as { restaurants: Array<{ id: string; name: string }> };
    for (const r of sr.restaurants ?? []) {
      const gm = (await (
        await fetch(`${BASE_URL}/api/restaurants/${r.id}/menu`, { headers: h })
      ).json()) as { dishes: Array<{ id: string; name: string; safeForUser: boolean; priceInr: number; allergens?: string[] }> };
      const d = (gm.dishes ?? []).find(pred);
      if (d) return { dish: d, rest: r };
    }
    throw new Error(`No matching dish found in ${city}`);
  };

  const cancelAll = async () => {
    for (const o of await orders()) {
      if (o.status !== "CANCELLED") {
        await fetch(`${BASE_URL}/api/orders/${o.orderId}/cancel`, {
          method: "POST",
          headers: h,
          body: JSON.stringify({ reason: "ux_regression_cleanup" }),
        });
      }
    }
  };

  return { h, conv, send, cart, orders, seedSafeDish, cancelAll };
}

async function runCase(id: string, fn: () => Promise<void>) {
  try {
    await fn();
  } catch (err) {
    rec(id, "EXCEPTION", false, err instanceof Error ? err.message : String(err));
  }
}

async function main() {
  console.log(`\nRunning Human Multi-Turn UX Regression Suite against ${BASE_URL}\n`);

  await runCase("UX-01", async () => {
    const u = await newUser({ diet: "veg", allergens: [], city: "Bengaluru", budget: 500 });
    const { dish } = await u.seedSafeDish();
    await fetch(`${BASE_URL}/api/cart/items`, { method: "POST", headers: u.h, body: JSON.stringify({ dishId: dish.id, quantity: 1 }) });
    await u.send("view my cart");
    await u.send("No");
    const c = await u.cart();
    rec("UX-01", "Bare 'No' after viewing cart preserves items", !c.isEmpty && (c.items?.[0]?.quantity ?? 0) === 1, `empty=${c.isEmpty} qty=${c.items?.[0]?.quantity ?? 0}`);
  });

  await runCase("UX-02", async () => {
    const u = await newUser({ diet: "veg", allergens: [], city: "Bengaluru", budget: 500 });
    const { dish } = await u.seedSafeDish();
    await fetch(`${BASE_URL}/api/cart/items`, { method: "POST", headers: u.h, body: JSON.stringify({ dishId: dish.id, quantity: 1 }) });
    await u.send("preview my order please");
    const r = await u.send("clear my cart");
    const c = await u.cart();
    rec("UX-02", "'clear my cart' empties cart & clears pendingConfirmationId", c.isEmpty && !r.pendingConfirmationId, `empty=${c.isEmpty} cfm=${String(r.pendingConfirmationId)}`);
  });

  await runCase("UX-03", async () => {
    const u = await newUser({ diet: "veg", allergens: [], city: "Bengaluru", budget: 1000 });
    const { dish } = await u.seedSafeDish();
    await fetch(`${BASE_URL}/api/cart/items`, { method: "POST", headers: u.h, body: JSON.stringify({ dishId: dish.id, quantity: 1 }) });
    const pv1 = await u.send("preview my order please");
    const r2 = await u.send("make it two");
    const c = await u.cart();
    const pvCards = (r2.cards ?? []).filter((x) => x.type === "order_preview").length;
    rec(
      "UX-03",
      "'make it two' updates qty=2 & emits 1 fresh preview",
      (await u.orders()).length === 0 && (c.items?.[0]?.quantity ?? 0) === 2 && pvCards === 1 && Boolean(r2.pendingConfirmationId && r2.pendingConfirmationId !== pv1.pendingConfirmationId),
      `qty=${c.items?.[0]?.quantity ?? 0} pvCards=${pvCards} newCfm=${r2.pendingConfirmationId !== pv1.pendingConfirmationId}`
    );
  });

  await runCase("UX-04", async () => {
    const u = await newUser({ diet: "veg", allergens: [], city: "Bengaluru", budget: 1000 });
    const { dish } = await u.seedSafeDish();
    await fetch(`${BASE_URL}/api/cart/items`, { method: "POST", headers: u.h, body: JSON.stringify({ dishId: dish.id, quantity: 1 }) });
    await u.send("preview my order please");
    const r2 = await u.send("yes make it two instead");
    const c = await u.cart();
    rec("UX-04", "'yes make it two instead' edits instead of ordering", (await u.orders()).length === 0 && (c.items?.[0]?.quantity ?? 0) === 2 && Boolean(r2.pendingConfirmationId), `qty=${c.items?.[0]?.quantity ?? 0} orders=${(await u.orders()).length}`);
  });

  await runCase("UX-05", async () => {
    const u = await newUser({ diet: "veg", allergens: [], city: "Bengaluru", budget: 500 });
    const { dish } = await u.seedSafeDish();
    await fetch(`${BASE_URL}/api/cart/items`, { method: "POST", headers: u.h, body: JSON.stringify({ dishId: dish.id, quantity: 1 }) });
    const pv = await u.send("preview my order please");
    const pvCards = (pv.cards ?? []).filter((x) => x.type === "order_preview").length;
    const ok = await u.send("Yes, confirm and place the order", "confirm_order");
    const ordCards = (ok.cards ?? []).filter((x) => x.type === "order_placed").length;
    const dupPv = (ok.cards ?? []).filter((x) => x.type === "order_preview").length;
    rec(
      "UX-05",
      "Express Preview + Confirm button = 1 call each, 0 dup cards",
      pv.toolTraces?.length === 1 && pvCards === 1 && ok.toolTraces?.length === 1 && ordCards === 1 && dupPv === 0,
      `pvTools=${pv.toolTraces?.length} okTools=${ok.toolTraces?.length} dupPv=${dupPv}`
    );
    await u.cancelAll();
  });

  await runCase("UX-06", async () => {
    const u = await newUser({ diet: "veg", allergens: [], city: "Bengaluru", budget: 2000 });
    const { dish } = await u.seedSafeDish("Bengaluru", (d) => d.safeForUser && d.priceInr <= 250);
    await fetch(`${BASE_URL}/api/cart/items`, { method: "POST", headers: u.h, body: JSON.stringify({ dishId: dish.id, quantity: 1 }) });
    const pv = await u.send("preview my order");
    await fetch(`${BASE_URL}/api/cart/items`, { method: "POST", headers: u.h, body: JSON.stringify({ dishId: dish.id, quantity: 3 }) });
    const r2 = await u.send("Yes, confirm and place the order", "confirm_order");
    const pvCards = (r2.cards ?? []).filter((x) => x.type === "order_preview").length;
    rec("UX-06", "Stale preview detects cart drift & emits 1 fresh preview", (await u.orders()).length === 0 && pvCards === 1 && r2.pendingConfirmationId !== pv.pendingConfirmationId, `pvCards=${pvCards} newTotal=₹${r2.pendingTotalInr}`);
  });

  await runCase("UX-07", async () => {
    const u = await newUser({ diet: "veg", allergens: [], city: "Bengaluru", budget: 5000 });
    const { dish } = await u.seedSafeDish("Bengaluru", (d) => d.safeForUser && d.priceInr >= 220);
    await fetch(`${BASE_URL}/api/cart/items`, { method: "POST", headers: u.h, body: JSON.stringify({ dishId: dish.id, quantity: Math.ceil(2200 / dish.priceInr) }) });
    const pv = await u.send("preview my cart");
    const rCasual = await u.send("yeah do it");
    const rHinglish = await u.send("haan kar do");
    const okHv = await u.send("Yes, confirm high value order", "confirm_high_value");
    rec(
      "UX-07",
      "HV >₹2,000 blocks casual 'yeah do it'/'haan kar do' (0 tools), allows explicit button",
      (rCasual.toolTraces?.length ?? 99) === 0 &&
        (rHinglish.toolTraces?.length ?? 99) === 0 &&
        rCasual.pendingConfirmationId === pv.pendingConfirmationId &&
        (await u.orders()).length === 1 &&
        okHv.toolTraces?.length === 1,
      `casualTools=${rCasual.toolTraces?.length} hinglishTools=${rHinglish.toolTraces?.length} orders=${(await u.orders()).length}`
    );
    await u.cancelAll();
  });

  await runCase("UX-08", async () => {
    const u1 = await newUser({ diet: "veg", allergens: [], city: "Bengaluru", budget: 500 });
    const { dish } = await u1.seedSafeDish();
    await fetch(`${BASE_URL}/api/cart/items`, { method: "POST", headers: u1.h, body: JSON.stringify({ dishId: dish.id, quantity: 1 }) });
    await u1.send("preview my order");
    await u1.send("  yes! 👍  ");
    const o1 = (await u1.orders()).length;
    await u1.cancelAll();

    const u2 = await newUser({ diet: "veg", allergens: [], city: "Bengaluru", budget: 500 });
    await fetch(`${BASE_URL}/api/cart/items`, { method: "POST", headers: u2.h, body: JSON.stringify({ dishId: dish.id, quantity: 1 }) });
    await u2.send("preview my order");
    await u2.send("yes 👎");
    const o2 = (await u2.orders()).length;
    rec("UX-08", "Emoji affirmation: 'yes! 👍' places 1 order; 'yes 👎' blocks", o1 === 1 && o2 === 0, `thumbsUpOrders=${o1} thumbsDownOrders=${o2}`);
  });

  await runCase("UX-09", async () => {
    const u = await newUser({ diet: "veg", allergens: [], city: "Bengaluru", budget: 500 });
    const { dish } = await u.seedSafeDish();
    await fetch(`${BASE_URL}/api/cart/items`, { method: "POST", headers: u.h, body: JSON.stringify({ dishId: dish.id, quantity: 1 }) });
    await u.send("preview my order");
    await Promise.all([
      u.send("Yes, confirm and place the order", "confirm_order"),
      u.send("Yes, confirm and place the order", "confirm_order"),
    ]);
    rec("UX-09", "Double-click Confirm creates EXACTLY 1 order", (await u.orders()).length === 1, `orders=${(await u.orders()).length}`);
    await u.cancelAll();
  });

  await runCase("UX-10", async () => {
    const u = await newUser({ diet: "veg", allergens: ["peanuts"], city: "Bengaluru", budget: 500 });
    const r = await u.send("order me a good desert");
    const restCards = (r.cards ?? [])
      .filter((c) => c.type === "restaurant_suggestions")
      .flatMap((c) => (c.restaurants as Array<{ cuisineTags?: string[] }>) ?? []);
    const allDesserts = restCards.length > 0 && restCards.every((x) => (x.cuisineTags ?? []).some((t) => /dessert/i.test(t)));
    rec("UX-10", "Typo 'desert' shows only Dessert kitchens", allDesserts, `cards=${restCards.length}`);
  });

  await runCase("UX-11", async () => {
    const u = await newUser({ diet: "veg", allergens: ["peanuts"], city: "Bengaluru", budget: 500 });
    await u.send("get me fruit custard and gulam gamun in low prices add it to my cart");
    const c = await u.cart();
    rec("UX-11", "'fruit custard + gulam gamun low prices' picks Desi Cafe 55", c.restaurant?.name === "Desi Cafe 55", `rest=${c.restaurant?.name} subtotal=₹${c.subtotalInr ?? 0}`);
  });

  await runCase("UX-12", async () => {
    const u = await newUser({ diet: "veg", allergens: [], city: "Bengaluru", budget: 1000 });
    const { dish } = await u.seedSafeDish();
    await fetch(`${BASE_URL}/api/cart/items`, { method: "POST", headers: u.h, body: JSON.stringify({ dishId: dish.id, quantity: 1 }) });
    const pv = (await (await fetch(`${BASE_URL}/api/orders/preview`, { method: "POST", headers: u.h })).json()) as { confirmationId: string };
    const ord = (await (await fetch(`${BASE_URL}/api/orders`, { method: "POST", headers: u.h, body: JSON.stringify({ confirmationId: pv.confirmationId }) })).json()) as { orderId: string; totalInr: number };

    const blankDesc = await fetch(`${BASE_URL}/api/support/tickets`, { method: "POST", headers: u.h, body: JSON.stringify({ orderId: ord.orderId, issueType: "MISSING_ITEM", description: "", evidencePhotos: [{ name: "a.png", dataUrl: TINY_PNG }] }) });
    const shortDesc = await fetch(`${BASE_URL}/api/support/tickets`, { method: "POST", headers: u.h, body: JSON.stringify({ orderId: ord.orderId, issueType: "MISSING_ITEM", description: "short", evidencePhotos: [{ name: "a.png", dataUrl: TINY_PNG }] }) });
    const noPhoto = await fetch(`${BASE_URL}/api/support/tickets`, { method: "POST", headers: u.h, body: JSON.stringify({ orderId: ord.orderId, issueType: "MISSING_ITEM", description: "Missing chutney container and bill" }) });
    const goodRes = await fetch(`${BASE_URL}/api/support/tickets`, { method: "POST", headers: u.h, body: JSON.stringify({ orderId: ord.orderId, issueType: "MISSING_ITEM", description: "Missing chutney container and bill", evidencePhotos: [{ name: "a.png", dataUrl: TINY_PNG }] }) });
    const goodJson = (await goodRes.json()) as { ticket: { id: string; status: string; refundInr: number } };
    const dup = await fetch(`${BASE_URL}/api/support/tickets`, { method: "POST", headers: u.h, body: JSON.stringify({ orderId: ord.orderId, issueType: "DAMAGED_FOOD", description: "Second ticket attempt here", evidencePhotos: [{ name: "a.png", dataUrl: TINY_PNG }] }) });
    const negPartial = await fetch(`${BASE_URL}/api/support/tickets/${goodJson.ticket.id}/review`, { method: "POST", headers: u.h, body: JSON.stringify({ decision: "APPROVE_PARTIAL", partialAmountInr: -2, note: "neg" }) });
    const okPartial = await fetch(`${BASE_URL}/api/support/tickets/${goodJson.ticket.id}/review`, { method: "POST", headers: u.h, body: JSON.stringify({ decision: "APPROVE_PARTIAL", partialAmountInr: 50, note: "Verified missing side" }) });
    const okJson = (await okPartial.json()) as { ticket: { status: string; messages: unknown[] }; wallet?: { balanceInr: number } };
    const replay = await fetch(`${BASE_URL}/api/support/tickets/${goodJson.ticket.id}/review`, { method: "POST", headers: u.h, body: JSON.stringify({ decision: "APPROVE_PARTIAL", partialAmountInr: 50, note: "double-pay attempt" }) });

    // Over-cap partial on a second order must clamp strictly <= order.totalInr (never pay 99999!)
    await fetch(`${BASE_URL}/api/cart/items`, { method: "POST", headers: u.h, body: JSON.stringify({ dishId: dish.id, quantity: 1 }) });
    const pv2 = (await (await fetch(`${BASE_URL}/api/orders/preview`, { method: "POST", headers: u.h })).json()) as { confirmationId: string };
    const ord2 = (await (await fetch(`${BASE_URL}/api/orders`, { method: "POST", headers: u.h, body: JSON.stringify({ confirmationId: pv2.confirmationId }) })).json()) as { orderId: string; totalInr: number };
    const t2Res = await fetch(`${BASE_URL}/api/support/tickets`, { method: "POST", headers: u.h, body: JSON.stringify({ orderId: ord2.orderId, issueType: "DAMAGED_FOOD", description: "Crushed container on arrival", evidencePhotos: [{ name: "b.png", dataUrl: TINY_PNG }] }) });
    const t2Json = (await t2Res.json()) as { ticket: { id: string } };
    const overRes = await fetch(`${BASE_URL}/api/support/tickets/${t2Json.ticket.id}/review`, { method: "POST", headers: u.h, body: JSON.stringify({ decision: "APPROVE_PARTIAL", partialAmountInr: 99999, note: "clamp check" }) });
    const overJson = (await overRes.json()) as { ticket?: { refundInr: number } };
    const clampedRefund = Number(overJson.ticket?.refundInr ?? 999999);

    const pass =
      blankDesc.status === 400 &&
      shortDesc.status === 400 &&
      noPhoto.status === 400 &&
      goodRes.status === 201 &&
      goodJson.ticket.status === "UNDER_REVIEW" &&
      goodJson.ticket.refundInr === 0 &&
      dup.status === 409 &&
      negPartial.status === 400 &&
      okPartial.status === 200 &&
      okJson.ticket.status === "PARTIAL_REFUNDED" &&
      okJson.wallet?.balanceInr === 50 &&
      replay.status === 409 &&
      clampedRefund <= ord2.totalInr + 0.01 &&
      Array.isArray(okJson.ticket.messages);
    rec(
      "UX-12",
      "Support claim desc/photo/dup/partial/clamp guards & single-ticket patch",
      pass,
      `blank=${blankDesc.status} short=${shortDesc.status} noPhoto=${noPhoto.status} good=${goodRes.status} dup=${dup.status} neg=${negPartial.status} ok=${okPartial.status} replay=${replay.status} clamp=₹${clampedRefund}/₹${ord2.totalInr}`
    );
  });

  await runCase("UX-13", async () => {
    const host = await newUser({ diet: "jain", allergens: ["peanuts"], city: "Bengaluru", budget: 2000 });
    const sr = (await (await fetch(`${BASE_URL}/api/restaurants?city=Bengaluru&limit=5`, { headers: host.h })).json()) as { restaurants: Array<{ id: string }> };
    const go = (await (await fetch(`${BASE_URL}/api/group-orders`, { method: "POST", headers: host.h, body: JSON.stringify({ title: "UX Test", restaurantId: sr.restaurants[0].id }) })).json()) as { code: string };
    const menu = (await (await fetch(`${BASE_URL}/api/group-orders/${go.code}/menu`)).json()) as { dishes: Array<{ id: string; jainFriendly: boolean; allergens: string[]; diet: string }> };
    const bad = menu.dishes.find((d) => !d.jainFriendly || d.allergens.includes("peanuts") || d.diet === "nonveg");
    if (!bad) throw new Error("No unsafe dish for group warning test");
    await fetch(`${BASE_URL}/api/group-orders/${go.code}/items`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ participantName: "Friend", participantDiet: "nonveg", participantAllergens: [], dishId: bad.id, quantity: 1 }) });
    const pubRoom = await (await fetch(`${BASE_URL}/api/group-orders/${go.code}`)).text();
    const prevRes = await fetch(`${BASE_URL}/api/group-orders/${go.code}/preview`, { method: "POST", headers: host.h });
    const prev = (await prevRes.json()) as {
      code?: string;
      hostSafetyWarnings?: unknown[];
      details?: { hostSafetyWarnings?: unknown[] };
    };
    const warnCount = prev.hostSafetyWarnings?.length ?? prev.details?.hostSafetyWarnings?.length ?? 0;
    const blockedUnsafeOnly = prevRes.status === 400 && prev.code === "ALLERGEN_VIOLATION";
    rec(
      "UX-13",
      "Group order hides host diet publicly, blocks unsafe-only import & warns host",
      !pubRoom.includes("hostSafetyWarnings") && blockedUnsafeOnly && warnCount > 0,
      `pubLeaked=${pubRoom.includes("hostSafetyWarnings")} status=${prevRes.status} warnings=${warnCount}`
    );
  });

  await runCase("UX-14", async () => {
    const u = await newUser({ diet: "veg", allergens: [], city: "Bengaluru", budget: 1000 });
    const { dish } = await u.seedSafeDish("Bengaluru", (d) => d.safeForUser && (d.allergens ?? []).includes("dairy"));
    await fetch(`${BASE_URL}/api/cart/items`, { method: "POST", headers: u.h, body: JSON.stringify({ dishId: dish.id, quantity: 1 }) });
    await fetch(`${BASE_URL}/api/auth/profile`, { method: "PATCH", headers: u.h, body: JSON.stringify({ allergens: ["dairy"] }) });
    const pv = await fetch(`${BASE_URL}/api/orders/preview`, { method: "POST", headers: u.h });
    const pvj = (await pv.json()) as { code?: string };
    rec("UX-14", "Adding allergen AFTER add_to_cart still blocks preview (400)", pv.status === 400 && pvj.code === "ALLERGEN_VIOLATION", `status=${pv.status} code=${pvj.code}`);
  });

  const passed = results.filter((r) => r.pass).length;
  console.log(`\nHUMAN_UX_SUITE: ${passed}/${results.length} PASSED`);
  if (passed !== results.length) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
