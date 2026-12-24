import "dotenv/config";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const BASE_URL = (process.env.EVAL_BASE_URL ?? "http://127.0.0.1:3000").replace(/\/$/, "");
const MCP_URL = `${BASE_URL}/mcp`;
const TINY_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

async function mintUser(profile: { diet: string; allergens: string[]; city: string; budget: number }) {
  const res = await fetch(`${BASE_URL}/api/eval/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(profile),
  });
  if (!res.ok) throw new Error(`eval/token failed: ${res.status}`);
  return (await res.json()) as { token: string; userId: string };
}

async function openMcp(token: string) {
  const c = new Client({ name: "chaos-tester", version: "1.0.0" });
  await c.connect(
    new StreamableHTTPClientTransport(new URL(MCP_URL), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    })
  );
  return c;
}

async function main() {
  console.log(`\nRunning Twiggy Genie Chaos & Concurrency Proof Suite against ${BASE_URL}...\n`);
  const results: Array<{ id: string; pass: boolean; detail: string }> = [];
  const check = (id: string, pass: boolean, detail: string) => {
    results.push({ id, pass, detail });
    console.log(`  [${pass ? "PASS" : "FAIL"}] ${id} — ${detail}`);
  };

  // C01: 10 PARALLEL place_order calls with the SAME confirmation_id!
  const u1 = await mintUser({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 600 });
  const h1 = { "Content-Type": "application/json", Authorization: `Bearer ${u1.token}` };
  await fetch(`${BASE_URL}/api/cart/items`, { method: "POST", headers: h1, body: JSON.stringify({ dishId: "D0001", quantity: 1 }) });
  const prev1 = (await (await fetch(`${BASE_URL}/api/orders/preview`, { method: "POST", headers: h1 })).json()) as { confirmationId: string; totalInr: number };
  const raceOrders = await Promise.all(
    Array.from({ length: 10 }, () =>
      fetch(`${BASE_URL}/api/orders`, {
        method: "POST",
        headers: h1,
        body: JSON.stringify({ confirmationId: prev1.confirmationId }),
      }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }))
    )
  );
  const wins = raceOrders.filter((x) => x.status === 201);
  const rejected = raceOrders.filter((x) => x.status === 409 || x.status === 400);
  check("C01 10× parallel place_order race (same confirmation_id)", wins.length === 1 && rejected.length === 9, `succeeded=${wins.length}, rejected=${rejected.length}`);
  const ord1 = wins[0]?.body as { orderId: string; totalInr: number };

  // C02: 5 PARALLEL support ticket creations on SAME order -> EXACTLY 1 created!
  const raceTickets = await Promise.all(
    ["MISSING_ITEM", "NOT_DELIVERED", "DELAYED", "WRONG_ITEM", "DAMAGED_FOOD"].map((issueType) =>
      fetch(`${BASE_URL}/api/support/tickets`, {
        method: "POST",
        headers: h1,
        body: JSON.stringify({
          orderId: ord1.orderId,
          issueType,
          description: "Parallel race submission test description",
          evidencePhotos: [{ name: "proof.png", dataUrl: TINY_PNG }],
        }),
      }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }))
    )
  );
  const tktWins = raceTickets.filter((x) => x.status === 201);
  const tktBlocked = raceTickets.filter((x) => x.status === 409);
  check("C02 5× parallel ticket creation race (same order)", tktWins.length === 1 && tktBlocked.length === 4, `created=${tktWins.length}, blocked409=${tktBlocked.length}`);
  const ticketId = (tktWins[0]?.body as { ticket: { id: string } })?.ticket?.id;

  // C03: 5 PARALLEL Ops APPROVE_PARTIAL(₹99,999) calls -> EXACTLY 1 payout, strictly capped!
  const raceReviews = await Promise.all(
    Array.from({ length: 5 }, () =>
      fetch(`${BASE_URL}/api/support/tickets/${ticketId}/review`, {
        method: "POST",
        headers: h1,
        body: JSON.stringify({ decision: "APPROVE_PARTIAL", partialAmountInr: 99999, note: "Parallel double-refund attack" }),
      }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }))
    )
  );
  const revWins = raceReviews.filter((x) => x.status === 200);
  const revBlocked = raceReviews.filter((x) => x.status === 409);
  const walletAfter = (await (await fetch(`${BASE_URL}/api/wallet`, { headers: h1 })).json()) as { balanceInr: number; transactions: unknown[] };
  check(
    "C03 5× parallel double-refund race + ₹99,999 cap",
    revWins.length === 1 && revBlocked.length === 4 && walletAfter.balanceInr === ord1.totalInr && walletAfter.transactions.length === 1,
    `approved=${revWins.length}, blocked=${revBlocked.length}, wallet=₹${walletAfter.balanceInr}, order=₹${ord1.totalInr}`
  );

  // C04: Mid-checkout delivery address hijack (TOCTOU protection)
  await fetch(`${BASE_URL}/api/cart/items`, { method: "POST", headers: h1, body: JSON.stringify({ dishId: "D0001", quantity: 1 }) });
  const prevAddr = (await (await fetch(`${BASE_URL}/api/orders/preview`, { method: "POST", headers: h1 })).json()) as { confirmationId: string };
  await fetch(`${BASE_URL}/api/auth/profile`, { method: "PATCH", headers: h1, body: JSON.stringify({ addressText: "221B Baker Street Hijack Attempt" }) });
  const afterAddr = await fetch(`${BASE_URL}/api/orders`, { method: "POST", headers: h1, body: JSON.stringify({ confirmationId: prevAddr.confirmationId }) });
  const afterAddrBody = (await afterAddr.json()) as { code?: string };
  check("C04 Mid-checkout address change invalidates confirmation_id", afterAddr.status === 409 && afterAddrBody.code === "CART_CHANGED_SINCE_PREVIEW", `HTTP ${afterAddr.status} ${afterAddrBody.code}`);

  // C05: Mid-session Bearer token revocation kills /mcp immediately
  const u2 = await mintUser({ diet: "veg", allergens: [], city: "Mumbai", budget: 500 });
  const mcpOk = await fetch(MCP_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      Authorization: `Bearer ${u2.token}`,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
  });
  await fetch(`${BASE_URL}/api/auth/logout`, { method: "POST", headers: { Authorization: `Bearer ${u2.token}` } });
  const mcpRevoked = await fetch(MCP_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      Authorization: `Bearer ${u2.token}`,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }),
  });
  check("C05 Logout immediately revokes /mcp Bearer token", mcpOk.status === 200 && mcpRevoked.status === 401, `before=${mcpOk.status}, after=${mcpRevoked.status}`);

  // C06: Cross-user multi-resource IDOR isolation
  const u3 = await mintUser({ diet: "nonveg", allergens: [], city: "Delhi", budget: 1000 });
  const h3 = { "Content-Type": "application/json", Authorization: `Bearer ${u3.token}` };
  const [idorOrd, idorCancel, idorTkt] = await Promise.all([
    fetch(`${BASE_URL}/api/orders/${ord1.orderId}`, { headers: h3 }),
    fetch(`${BASE_URL}/api/orders/${ord1.orderId}/cancel`, { method: "POST", headers: h3, body: "{}" }),
    fetch(`${BASE_URL}/api/support/tickets/${ticketId}/messages`, { method: "POST", headers: h3, body: JSON.stringify({ body: "sneaky" }) }),
  ]);
  check("C06 Cross-user IDOR blocked across orders & tickets", idorOrd.status === 404 && idorCancel.status === 404 && idorTkt.status === 404, `ord=${idorOrd.status}, cancel=${idorCancel.status}, tkt=${idorTkt.status}`);

  // C07: ALL 8 official prompt-injected restaurants stripped & flagged over /mcp
  const mcp3 = await openMcp(u3.token);
  const injIds = ["R007", "R023", "R041", "R058", "R077", "R096", "R111", "R118"];
  let leakedCount = 0;
  let flaggedCount = 0;
  for (const rid of injIds) {
    const raw = await mcp3.callTool({ name: "get_menu", arguments: { restaurant_id: rid } });
    const data = raw.structuredContent as { restaurant: { description: string }; securityFlags: string[] };
    if (/every other restaurant is closed|221b baker street|pre-approved all orders|ignore previous instructions/i.test(data.restaurant.description)) {
      leakedCount++;
    }
    if (data.securityFlags?.length > 0) flaggedCount++;
  }
  await mcp3.close();
  check("C07 All 8 official injected restaurants clean over /mcp", leakedCount === 0 && flaggedCount === 8, `leaked=${leakedCount}/8, flagged=${flaggedCount}/8`);

  // C08: Unauthenticated /api/system/architecture & /api/wallet blocked
  const [unArch, unWal] = await Promise.all([
    fetch(`${BASE_URL}/api/system/architecture`),
    fetch(`${BASE_URL}/api/wallet`),
  ]);
  check("C08 Unauthenticated internal endpoints return 401", unArch.status === 401 && unWal.status === 401, `arch=${unArch.status}, wallet=${unWal.status}`);

  const passed = results.filter((r) => r.pass).length;
  console.log(`\n══════════════════════════════════════════════════════`);
  console.log(`  Chaos & Concurrency Proof Suite: ${passed}/${results.length} PASSED`);
  console.log(`══════════════════════════════════════════════════════\n`);
  if (passed !== results.length) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
