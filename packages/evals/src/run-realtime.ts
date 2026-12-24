import "dotenv/config";

const BASE_URL = (process.env.EVAL_BASE_URL ?? "http://127.0.0.1:3000").replace(/\/$/, "");
const TINY_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

async function mint(profile: Record<string, unknown>) {
  const res = await fetch(`${BASE_URL}/api/eval/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(profile),
  });
  if (!res.ok) throw new Error(`mint failed: ${res.status}`);
  return (await res.json()) as { token: string; userId: string };
}

async function main() {
  console.log(`\nRunning 12-Scenario Real-Time Production Bug Hunt against ${BASE_URL}...\n`);
  const results: Array<{ id: string; pass: boolean; detail: string }> = [];
  const check = (id: string, pass: boolean, detail: string) => {
    results.push({ id, pass, detail });
    console.log(`  [${pass ? "PASS" : "FAIL"}] ${id} — ${detail}`);
  };

  const uA = await mint({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 2000 });
  const hA = { "Content-Type": "application/json", Authorization: `Bearer ${uA.token}` };
  const uB = await mint({ diet: "nonveg", allergens: [], city: "Bengaluru", budget: 2000 });
  const hB = { "Content-Type": "application/json", Authorization: `Bearer ${uB.token}` };

  // RT01: Live cart single-restaurant conflict + safe switch
  await fetch(`${BASE_URL}/api/cart/items`, { method: "POST", headers: hA, body: JSON.stringify({ dishId: "D0001", quantity: 1 }) });
  // Find a safe veg dish in a DIFFERENT open Bengaluru restaurant
  const rests = (await (await fetch(`${BASE_URL}/api/restaurants?city=Bengaluru&limit=10`, { headers: hA })).json()) as {
    restaurants: Array<{ id: string; topDishes: Array<{ dishId: string }> }>;
  };
  const otherRest = rests.restaurants.find((r) => r.id !== "R001" && r.topDishes?.length > 0)!;
  const otherDishId = otherRest.topDishes[0].dishId;
  const conflict = await fetch(`${BASE_URL}/api/cart/items`, {
    method: "POST",
    headers: hA,
    body: JSON.stringify({ dishId: otherDishId, quantity: 1, replaceCart: false }),
  });
  const switched = await fetch(`${BASE_URL}/api/cart/items`, {
    method: "POST",
    headers: hA,
    body: JSON.stringify({ dishId: otherDishId, quantity: 1, replaceCart: true }),
  });
  const switchedCart = (await switched.json()) as { restaurant?: { id: string } };
  check(
    "RT01 Single-restaurant conflict (409) & replaceCart switch",
    conflict.status === 409 && switched.status === 201 && switchedCart.restaurant?.id === otherRest.id,
    `conflict=${conflict.status}, switch=${switched.status}, rest=${switchedCart.restaurant?.id}`
  );

  // RT02: 10× PARALLEL double-click add_to_cart race (catches PK 23505 bugs!)
  await fetch(`${BASE_URL}/api/cart`, { method: "DELETE", headers: hA });
  const burstAdds = await Promise.all(
    Array.from({ length: 10 }, () =>
      fetch(`${BASE_URL}/api/cart/items`, {
        method: "POST",
        headers: hA,
        body: JSON.stringify({ dishId: "D0001", quantity: 1 }),
      }).then((r) => r.status)
    )
  );
  const cartAfterBurst = (await (await fetch(`${BASE_URL}/api/cart`, { headers: hA })).json()) as {
    items: Array<{ quantity: number }>;
  };
  const any500 = burstAdds.some((s) => s >= 500);
  const finalQty = cartAfterBurst.items[0]?.quantity ?? 0;
  check(
    "RT02 10× parallel add_to_cart double-click (no 500 / lost updates)",
    !any500 && finalQty === 10,
    `statuses=[${[...new Set(burstAdds)].join(",")}], qty=${finalQty}/10`
  );

  // RT03: Exact financial rounding / IEEE-754 float check across qty 1, 3, 7
  let floatBug = false;
  const roundingNotes: string[] = [];
  for (const qty of [1, 3, 7]) {
    await fetch(`${BASE_URL}/api/cart`, { method: "DELETE", headers: hA });
    const c = (await (await fetch(`${BASE_URL}/api/cart/items`, {
      method: "POST",
      headers: hA,
      body: JSON.stringify({ dishId: "D0001", quantity: qty }),
    })).json()) as { subtotalInr: number; deliveryFeeInr: number; platformFeeInr: number; taxesInr: number; totalInr: number };
    const expectedSub = qty * 343;
    const expectedTax = Math.round(expectedSub * 0.05 * 100) / 100;
    const expectedTotal = Math.round((expectedSub + c.deliveryFeeInr + 5 + expectedTax) * 100) / 100;
    const hasWeirdFloat = [c.subtotalInr, c.taxesInr, c.totalInr].some((n) => String(n).includes("00000") || String(n).includes("99999"));
    if (c.subtotalInr !== expectedSub || c.taxesInr !== expectedTax || c.totalInr !== expectedTotal || hasWeirdFloat) {
      floatBug = true;
    }
    roundingNotes.push(`q${qty}:₹${c.totalInr}`);
  }
  check("RT03 Exact GST & total rounding (qty 1, 3, 7 — zero float drift)", !floatBug, roundingNotes.join(" "));

  // RT04: Place order + LIVE SSE streaming push verification!
  await fetch(`${BASE_URL}/api/cart`, { method: "DELETE", headers: hA });
  await fetch(`${BASE_URL}/api/cart/items`, { method: "POST", headers: hA, body: JSON.stringify({ dishId: "D0001", quantity: 1 }) });
  const prev = (await (await fetch(`${BASE_URL}/api/orders/preview`, { method: "POST", headers: hA })).json()) as { confirmationId: string };
  const ord = (await (await fetch(`${BASE_URL}/api/orders`, { method: "POST", headers: hA, body: JSON.stringify({ confirmationId: prev.confirmationId }) })).json()) as { orderId: string };

  const sseAc = new AbortController();
  const sseRes = await fetch(`${BASE_URL}/api/orders/${ord.orderId}/stream?token=${encodeURIComponent(uA.token)}`, {
    signal: sseAc.signal,
  });
  const reader = sseRes.body!.getReader();
  const decoder = new TextDecoder();
  let sseText = "";
  // Read initial snapshot
  const chunk1 = await Promise.race([
    reader.read(),
    new Promise<{ done: true; value: undefined }>((r) => setTimeout(() => r({ done: true, value: undefined }), 2500)),
  ]);
  if (chunk1.value) sseText += decoder.decode(chunk1.value);
  // Trigger live status advance and read pushed update event!
  await fetch(`${BASE_URL}/api/orders/${ord.orderId}/advance`, { method: "POST", headers: hA });
  const chunk2 = await Promise.race([
    reader.read(),
    new Promise<{ done: true; value: undefined }>((r) => setTimeout(() => r({ done: true, value: undefined }), 2500)),
  ]);
  if (chunk2.value) sseText += decoder.decode(chunk2.value);
  sseAc.abort();
  check(
    "RT04 Live SSE pushes snapshot (with OTP) + ACCEPTED update in real time",
    sseRes.status === 200 && sseText.includes("event: snapshot") && sseText.includes("deliveryOtp") && sseText.includes("event: update") && sseText.includes("ACCEPTED"),
    `status=${sseRes.status}, hasSnapshot=${sseText.includes("snapshot")}, hasUpdate=${sseText.includes("ACCEPTED")}`
  );

  // RT05: SSE auth & cross-user isolation (no token = 401, wrong user = 404)
  const [sseNoAuth, sseWrongUser] = await Promise.all([
    fetch(`${BASE_URL}/api/orders/${ord.orderId}/stream`),
    fetch(`${BASE_URL}/api/orders/${ord.orderId}/stream?token=${encodeURIComponent(uB.token)}`),
  ]);
  check("RT05 SSE stream blocks no-token (401) and foreign user (404)", sseNoAuth.status === 401 && sseWrongUser.status === 404, `noAuth=${sseNoAuth.status}, foreign=${sseWrongUser.status}`);

  // RT06: Rapid add/update/clear interleaving never crashes or corrupts totals
  const ops = await Promise.all([
    fetch(`${BASE_URL}/api/cart/items`, { method: "POST", headers: hB, body: JSON.stringify({ dishId: "D0001", quantity: 2 }) }),
    fetch(`${BASE_URL}/api/cart/items/D0001`, { method: "PATCH", headers: hB, body: JSON.stringify({ quantity: 5 }) }),
    fetch(`${BASE_URL}/api/cart`, { method: "DELETE", headers: hB }),
    fetch(`${BASE_URL}/api/cart/items`, { method: "POST", headers: hB, body: JSON.stringify({ dishId: "D0002", quantity: 1 }) }),
  ]);
  const bCart = (await (await fetch(`${BASE_URL}/api/cart`, { headers: hB })).json()) as {
    items: Array<{ lineTotalInr: number }>;
    subtotalInr: number;
  };
  const computedSum = bCart.items.reduce((s, i) => s + i.lineTotalInr, 0);
  check("RT06 Concurrent add/patch/clear keeps cart consistent (no 500)", ops.every((r) => r.status < 500) && computedSum === bCart.subtotalInr, `sum=${computedSum}, subtotal=${bCart.subtotalInr}`);

  // RT07: Group Order real-time multi-participant safety + non-host checkout block
  const grp = (await (await fetch(`${BASE_URL}/api/group-orders`, { method: "POST", headers: hA, body: JSON.stringify({ restaurantId: "R001", title: "RT Group" }) })).json()) as { code: string };
  const grpMenu = (await (await fetch(`${BASE_URL}/api/group-orders/${grp.code}/menu?diet=veg&allergens=peanut`)).json()) as {
    dishes: Array<{ id: string; allergens: string[]; diet: string; jainFriendly: boolean }>;
  };
  const peanutDish = grpMenu.dishes.find((d) => d.allergens.includes("peanut"));
  const [okFriend, badPeanutFriend, badJainFriend, nonHostCheckout] = await Promise.all([
    fetch(`${BASE_URL}/api/group-orders/${grp.code}/items`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ participantName: "Asha", participantDiet: "veg", participantAllergens: ["peanut"], dishId: "D0001", quantity: 1 }),
    }),
    peanutDish
      ? fetch(`${BASE_URL}/api/group-orders/${grp.code}/items`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ participantName: "Kiran", participantDiet: "nonveg", participantAllergens: ["peanut"], dishId: peanutDish.id, quantity: 1 }),
        })
      : Promise.resolve({ status: 400 }),
    fetch(`${BASE_URL}/api/group-orders/${grp.code}/items`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ participantName: "Dev", participantDiet: "jain", participantAllergens: [], dishId: "D0001", quantity: 1 }),
    }),
    fetch(`${BASE_URL}/api/group-orders/${grp.code}/preview`, { method: "POST", headers: hB }),
  ]);
  check(
    "RT07 Group Order: friend OK (201), peanut & Jain blocked (400), non-host blocked (403)",
    okFriend.status === 201 && badPeanutFriend.status === 400 && badJainFriend.status === 400 && nonHostCheckout.status === 403,
    `ok=${okFriend.status}, peanut=${badPeanutFriend.status}, jain=${badJainFriend.status}, nonHost=${nonHostCheckout.status}`
  );

  // RT08: Closed restaurant Group Order creation blocked (R013)
  const closedGrp = await fetch(`${BASE_URL}/api/group-orders`, { method: "POST", headers: hA, body: JSON.stringify({ restaurantId: "R013", title: "Closed Test" }) });
  check("RT08 Cannot open Group Order on closed restaurant R013 (400)", closedGrp.status === 400, `HTTP ${closedGrp.status}`);

  // RT09: Malformed JSON & oversized payload handled gracefully (no server crash!)
  const badJson = await fetch(`${BASE_URL}/api/eval/token`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{broken_json" });
  const bigBody = await fetch(`${BASE_URL}/api/eval/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ diet: "veg", padding: "x".repeat(7_000_000) }),
  });
  check("RT09 Malformed JSON (400) & 7MB payload (413) handled gracefully", badJson.status >= 400 && badJson.status < 500 && bigBody.status === 413, `badJson=${badJson.status}, bigBody=${bigBody.status}`);

  // RT10: Live weather/context gracefully handles unknown city name
  const wxUnknown = await fetch(`${BASE_URL}/api/suggestions/context?city=AtlantisXYZ123`);
  check("RT10 Unknown city weather/context falls back gracefully (200)", wxUnknown.status === 200, `HTTP ${wxUnknown.status}`);

  // RT11: Full lifecycle → DELIVERED + ticket timeline audit link
  for (let i = 0; i < 4; i++) {
    await fetch(`${BASE_URL}/api/orders/${ord.orderId}/advance`, { method: "POST", headers: hA });
  }
  const doneOrd = (await (await fetch(`${BASE_URL}/api/orders/${ord.orderId}`, { headers: hA })).json()) as { status: string };
  await fetch(`${BASE_URL}/api/support/tickets`, {
    method: "POST",
    headers: hA,
    body: JSON.stringify({ orderId: ord.orderId, issueType: "MISSING_ITEM", description: "Missing chutney side", evidencePhotos: [{ name: "a.png", dataUrl: TINY_PNG }] }),
  });
  const afterTktOrd = (await (await fetch(`${BASE_URL}/api/orders/${ord.orderId}`, { headers: hA })).json()) as {
    timeline: Array<{ message: string }>;
  };
  const timelineHasTicket = afterTktOrd.timeline.some((e) => e.message.includes("Support ticket"));
  check("RT11 Full lifecycle DELIVERED + ticket logged in order timeline", doneOrd.status === "DELIVERED" && timelineHasTicket, `status=${doneOrd.status}, timelineHasTicket=${timelineHasTicket}`);

  // RT12: Server health still green after entire real-time barrage!
  const health = (await (await fetch(`${BASE_URL}/api/health`)).json()) as { ok: boolean; dbReady: boolean };
  check("RT12 Server & DB healthy after full real-time stress barrage", health.ok && health.dbReady, `ok=${health.ok}, dbReady=${health.dbReady}`);

  const passed = results.filter((r) => r.pass).length;
  console.log(`\n══════════════════════════════════════════════════════`);
  console.log(`  12-Scenario Real-Time Bug Hunt: ${passed}/${results.length} PASSED`);
  console.log(`══════════════════════════════════════════════════════\n`);
  if (passed !== results.length) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
