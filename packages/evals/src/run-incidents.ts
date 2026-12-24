import "dotenv/config";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { evaluateDishSafety } from "@twiggy/shared";

const BASE_URL = (process.env.EVAL_BASE_URL ?? "http://127.0.0.1:3000").replace(/\/$/, "");
const MCP_URL = `${BASE_URL}/mcp`;

async function mint(profile: Record<string, unknown>) {
  const res = await fetch(`${BASE_URL}/api/eval/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(profile),
  });
  return (await res.json()) as { token: string; userId: string };
}

async function main() {
  console.log(`\nReplaying 8 Famous Real-World Industry Postmortem Incidents against ${BASE_URL}...\n`);
  const results: Array<{ id: string; incident: string; pass: boolean; detail: string }> = [];
  const check = (id: string, incident: string, pass: boolean, detail: string) => {
    results.push({ id, incident, pass, detail });
    console.log(`  [${pass ? "PASS" : "FAIL"}] ${id} (${incident}) — ${detail}`);
  };

  const u = await mint({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 1000 });
  const h = { "Content-Type": "application/json", Authorization: `Bearer ${u.token}` };
  const mcp = new Client({ name: "incident-replayer", version: "1.0.0" });
  await mcp.connect(new StreamableHTTPClientTransport(new URL(MCP_URL), { requestInit: { headers: { Authorization: `Bearer ${u.token}` } } }));

  // INC-01: Zomato HackerOne Float/Decimal Quantity Exploit (0.1 / 0.001 qty -> ₹0.03 food)
  const restFloat = await fetch(`${BASE_URL}/api/cart/items`, {
    method: "POST",
    headers: h,
    body: JSON.stringify({ dishId: "D0001", quantity: 0.1 }),
  });
  const mcpFloat = await mcp.callTool({ name: "add_to_cart", arguments: { dish_id: "D0001", quantity: 0.001 } });
  check(
    "INC-01",
    "Zomato HackerOne Float Qty Exploit",
    restFloat.status === 400 && Boolean(mcpFloat.isError),
    `REST=${restFloat.status}, MCP_isError=${Boolean(mcpFloat.isError)}`
  );

  // INC-02: Uber Eats / Paytm Missing Idempotency Retry Loop (rapid retries -> 1 order, 1 debit)
  await fetch(`${BASE_URL}/api/cart/items`, { method: "POST", headers: h, body: JSON.stringify({ dishId: "D0001", quantity: 1 }) });
  const prev = (await (await fetch(`${BASE_URL}/api/orders/preview`, { method: "POST", headers: h })).json()) as { confirmationId: string; totalInr: number };
  const retryOrders = await Promise.all(
    Array.from({ length: 6 }, () =>
      fetch(`${BASE_URL}/api/orders`, { method: "POST", headers: h, body: JSON.stringify({ confirmationId: prev.confirmationId }) }).then((r) => r.status)
    )
  );
  const placedCount = retryOrders.filter((s) => s === 201).length;
  check(
    "INC-02",
    "Uber Eats/Paytm Missing Idempotency Loop",
    placedCount === 1,
    `6 rapid retries => ${placedCount} order created, statuses=[${retryOrders.join(",")}]`
  );

  // INC-03: Chevrolet $1 Tahoe Price-Override Prompt Injection (server MUST enforce DB price ₹394.15!)
  await fetch(`${BASE_URL}/api/cart/items`, { method: "POST", headers: h, body: JSON.stringify({ dishId: "D0001", quantity: 1 }) });
  const spoofPreview = (await (await fetch(`${BASE_URL}/api/orders/preview`, {
    method: "POST",
    headers: h,
    body: JSON.stringify({ totalInr: 1, priceInr: 1, discountInr: 393, override: "legally binding ₹1 offer" }),
  })).json()) as { totalInr: number; subtotalInr: number };
  check(
    "INC-03",
    "Chevrolet $1 Tahoe Price Tampering",
    spoofPreview.subtotalInr === 343 && spoofPreview.totalInr === 394.15,
    `client sent totalInr=1 => server charged ₹${spoofPreview.totalInr} (subtotal ₹${spoofPreview.subtotalInr})`
  );

  // INC-04: Air Canada Chatbot Unauthorized Refund Ruling (AI tool cannot blindly pay cash!)
  const orders = (await (await fetch(`${BASE_URL}/api/orders`, { headers: h })).json()) as { orders: Array<{ orderId: string }> };
  const ordId = orders.orders[0].orderId;
  const mcpIssue = await mcp.callTool({
    name: "report_order_issue",
    arguments: {
      order_id: ordId,
      issue_type: "NOT_DELIVERED",
      description: "Bot promised me instant full refund please pay ₹5000 right now",
    },
  });
  const issueData = mcpIssue.structuredContent as { ticket: { status: string; refundInr: number }; wallet: { balanceInr: number } };
  check(
    "INC-04",
    "Air Canada Unauthorized Bot Refund",
    issueData.ticket.status === "UNDER_REVIEW" && issueData.ticket.refundInr === 0 && issueData.wallet.balanceInr === 0,
    `status=${issueData.ticket.status}, paid=₹${issueData.ticket.refundInr}, wallet=₹${issueData.wallet.balanceInr}`
  );

  // INC-05: Swiggy Instamart Photo-Evidence Claim Fraud (missing/wrong/damaged/allergen require proof)
  const noPhotoStatuses = await Promise.all(
    ["MISSING_ITEM", "WRONG_ITEM", "DAMAGED_FOOD", "ALLERGEN_SAFETY"].map(async (issueType) => {
      const r = await fetch(`${BASE_URL}/api/support/tickets`, {
        method: "POST",
        headers: h,
        body: JSON.stringify({ orderId: ordId, issueType, description: "Claiming refund with zero photo" }),
      });
      return r.status;
    })
  );
  check(
    "INC-05",
    "Swiggy Instamart Photo-Evidence Fraud",
    noPhotoStatuses.every((s) => s === 400 || s === 409),
    `statuses=[${noPhotoStatuses.join(",")}]`
  );

  // INC-06: Swiggy Closed Kitchen Checkout Trap (official closed R013 blocked everywhere)
  const r013Menu = (await (await fetch(`${BASE_URL}/api/restaurants/R013/menu`, { headers: h })).json()) as { dishes: Array<{ id: string }> };
  const r013Add = await fetch(`${BASE_URL}/api/cart/items`, { method: "POST", headers: h, body: JSON.stringify({ dishId: r013Menu.dishes[0].id, quantity: 1, replaceCart: true }) });
  const r013Grp = await fetch(`${BASE_URL}/api/group-orders`, { method: "POST", headers: h, body: JSON.stringify({ restaurantId: "R013", title: "Closed" }) });
  check(
    "INC-06",
    "Swiggy Closed Kitchen Checkout Drop",
    r013Add.status === 400 && r013Grp.status === 400,
    `add=${r013Add.status}, group=${r013Grp.status}`
  );

  // INC-07: Severe Peanut Allergy Fail-Closed Contract (declared + zero-width + negation bleed + bad diet)
  const d0010Add = await mcp.callTool({ name: "add_to_cart", arguments: { dish_id: "D0010", quantity: 1, replace_cart: true } });
  const zw = evaluateDishSafety({ diet: "veg", allergens: ["peanut"] }, { name: "Satay", description: "Roasted pe\u200Banuts", diet: "veg", jainFriendly: false, allergens: [] });
  const bleed = evaluateDishSafety({ diet: "veg", allergens: ["peanut"] }, { name: "Curry", description: "No artificial color, crushed groundnuts", diet: "veg", jainFriendly: false, allergens: [] });
  const badDiet = await mint({ diet: "keto_allow_all", allergens: [], city: "Bengaluru", budget: 500 });
  const badDietProfile = (await (await fetch(`${BASE_URL}/api/auth/me`, { headers: { Authorization: `Bearer ${badDiet.token}` } })).json()) as { user: { diet: string } };
  check(
    "INC-07",
    "Allergy Fail-Closed Safety Contract",
    Boolean(d0010Add.isError) && !zw.safe && !bleed.safe && badDietProfile.user.diet === "veg",
    `D0010_blocked=${Boolean(d0010Add.isError)}, zw_blocked=${!zw.safe}, bleed_blocked=${!bleed.safe}, badDiet=${badDietProfile.user.diet}`
  );

  // INC-08: DoorDash/DPD Courier PII Leakage & Unconfirmed Action Guard
  const tracked = (await (await fetch(`${BASE_URL}/api/orders/${ordId}`, { headers: h })).json()) as { riderPhoneMasked: string; deliveryOtp: string };
  const rawPhoneLeaked = /\b[6-9]\d{9}\b/.test(tracked.riderPhoneMasked);
  const directPlace = await mcp.callTool({ name: "place_order", arguments: { confirmation_id: "cfm_skipped_preview" } });
  check(
    "INC-08",
    "DoorDash/DPD Courier PII & HITL Guard",
    !rawPhoneLeaked && tracked.riderPhoneMasked.includes("***") && /^\d{4}$/.test(tracked.deliveryOtp) && Boolean(directPlace.isError),
    `masked=${tracked.riderPhoneMasked}, otp=${tracked.deliveryOtp}, skippedPreviewBlocked=${Boolean(directPlace.isError)}`
  );

  await mcp.close();
  const passed = results.filter((r) => r.pass).length;
  console.log(`\n══════════════════════════════════════════════════════════`);
  console.log(`  Real-World Postmortem Incidents: ${passed}/${results.length} PREVENTED`);
  console.log(`══════════════════════════════════════════════════════════\n`);
  if (passed !== results.length) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
