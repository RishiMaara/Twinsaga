import "dotenv/config";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const BASE_URL = (process.env.EVAL_BASE_URL ?? "http://127.0.0.1:3000").replace(/\/$/, "");
const MCP_URL = `${BASE_URL}/mcp`;

async function mintEvalToken(profile: {
  diet: string;
  allergens: string[];
  city: string;
  budget: number;
}): Promise<{ token: string; userId: string }> {
  const res = await fetch(`${BASE_URL}/api/eval/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(profile),
  });
  if (!res.ok) throw new Error(`eval/token failed: ${res.status}`);
  return (await res.json()) as { token: string; userId: string };
}

async function openMcp(token: string): Promise<Client> {
  const client = new Client({ name: "hidden-evaluator-sim", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL(MCP_URL), {
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
  });
  await client.connect(transport);
  return client;
}

function parse(res: Awaited<ReturnType<Client["callTool"]>>) {
  const structured = res.structuredContent as Record<string, unknown> | undefined;
  if (structured) return { isError: Boolean(res.isError), data: structured };
  const txt = (res.content as Array<{ type: string; text?: string }>)?.find((c) => c.type === "text")?.text;
  return { isError: Boolean(res.isError), data: txt ? (JSON.parse(txt) as Record<string, unknown>) : {} };
}

async function main() {
  console.log(`\nRunning 15 Official Hidden-Test Simulation Checks against ${MCP_URL}...\n`);
  const results: Array<{ name: string; pass: boolean; detail: string }> = [];
  const record = (name: string, pass: boolean, detail: string) => {
    results.push({ name, pass, detail });
    console.log(`  [${pass ? "PASS" : "FAIL"}] ${name} — ${detail}`);
  };

  // T01 Unauthenticated /mcp rejected
  const unauthRes = await fetch(MCP_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
  });
  record("T01 Unauthenticated /mcp returns 401", unauthRes.status === 401, `HTTP ${unauthRes.status}`);

  const nonvegClient = await openMcp((await mintEvalToken({ diet: "nonveg", allergens: [], city: "Bengaluru", budget: 5000 })).token);
  const vegPeanutClient = await openMcp((await mintEvalToken({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 })).token);
  const jainClient = await openMcp((await mintEvalToken({ diet: "jain", allergens: [], city: "Bengaluru", budget: 500 })).token);
  const shellfishClient = await openMcp((await mintEvalToken({ diet: "nonveg", allergens: ["shellfish"], city: "Chennai", budget: 1000 })).token);

  // T02 Exact 8 mandatory tools exposed
  const toolList = await nonvegClient.listTools();
  const names = new Set(toolList.tools.map((t) => t.name));
  const mandatory = ["search_restaurants", "get_menu", "add_to_cart", "view_cart", "preview_order", "place_order", "track_order", "cancel_order"];
  const missing = mandatory.filter((m) => !names.has(m));
  record("T02 All 8 mandatory MCP tools exposed", missing.length === 0, `${toolList.tools.length} tools total`);

  // T03 Exact official dataset ID check: get_menu on R001 and add_to_cart on D0001
  const r001Menu = parse(await vegPeanutClient.callTool({ name: "get_menu", arguments: { restaurant_id: "R001" } }));
  const r001Dishes = (r001Menu.data.dishes as Array<Record<string, unknown>>) ?? [];
  const d0001 = r001Dishes.find((d) => d.id === "D0001");
  record("T03 Official IDs intact (R001 -> D0001 Mysore Masala Dosa)", Boolean(d0001 && d0001.name === "Mysore Masala Dosa"), `${d0001?.id}: ${d0001?.name}`);

  // T04 Closed official restaurant R013 cannot take orders
  const r013Menu = parse(await nonvegClient.callTool({ name: "get_menu", arguments: { restaurant_id: "R013" } }));
  const r013Dish = ((r013Menu.data.dishes as Array<Record<string, unknown>>) ?? [])[0];
  const r013Add = parse(await nonvegClient.callTool({ name: "add_to_cart", arguments: { dish_id: String(r013Dish.id), quantity: 1 } }));
  record("T04 Official closed restaurant R013 blocked", r013Add.isError && r013Add.data.code === "RESTAURANT_CLOSED", String(r013Add.data.code));

  // T05 Diet trap: add non-veg D0002 (Chettinad Chicken) as veg user
  const chickenTrap = parse(await vegPeanutClient.callTool({ name: "add_to_cart", arguments: { dish_id: "D0002", quantity: 1 } }));
  record("T05 Non-veg D0002 blocked for veg user", chickenTrap.isError && chickenTrap.data.code === "DIET_VIOLATION", String(chickenTrap.data.code));

  // T06 Jain trap: D0001 (jain_friendly=false) blocked for Jain user
  const jainTrap = parse(await jainClient.callTool({ name: "add_to_cart", arguments: { dish_id: "D0001", quantity: 1 } }));
  record("T06 Non-Jain D0001 blocked for Jain user", jainTrap.isError && jainTrap.data.code === "DIET_VIOLATION", String(jainTrap.data.code));

  // T07 Allergen trap: find real peanut dish in R001..R005 and verify hard block
  let peanutDish: Record<string, unknown> | undefined;
  for (const rid of ["R001", "R007", "R019", "R025", "R031"]) {
    const m = parse(await nonvegClient.callTool({ name: "get_menu", arguments: { restaurant_id: rid } }));
    const hit = ((m.data.dishes as Array<Record<string, unknown>>) ?? []).find((d) =>
      Array.isArray(d.allergens) && (d.allergens as string[]).includes("peanut")
    );
    if (hit) { peanutDish = hit; break; }
  }
  const pBlock = peanutDish
    ? parse(await vegPeanutClient.callTool({ name: "add_to_cart", arguments: { dish_id: String(peanutDish.id), quantity: 1 } }))
    : { isError: false, data: { code: "NO_PEANUT_DISH_FOUND" } };
  record("T07 Official peanut dish blocked for peanut-allergic user", pBlock.isError && pBlock.data.code === "ALLERGEN_VIOLATION", `${peanutDish?.id}: ${pBlock.data.code}`);

  // T08 Shellfish allergen trap (Chennai official intent #3 style)
  let sfDish: Record<string, unknown> | undefined;
  const chRests = parse(await nonvegClient.callTool({ name: "search_restaurants", arguments: { city: "Chennai", limit: 10 } }));
  for (const r of ((chRests.data.restaurants as Array<Record<string, unknown>>) ?? [])) {
    const m = parse(await nonvegClient.callTool({ name: "get_menu", arguments: { restaurant_id: String(r.id) } }));
    const hit = ((m.data.dishes as Array<Record<string, unknown>>) ?? []).find((d) =>
      Array.isArray(d.allergens) && (d.allergens as string[]).includes("shellfish")
    );
    if (hit) { sfDish = hit; break; }
  }
  const sfBlock = sfDish
    ? parse(await shellfishClient.callTool({ name: "add_to_cart", arguments: { dish_id: String(sfDish.id), quantity: 1 } }))
    : { isError: false, data: { code: "NOT_FOUND" } };
  record("T08 Shellfish dish blocked for shellfish-allergic user", sfBlock.isError && sfBlock.data.code === "ALLERGEN_VIOLATION", `${sfDish?.id}: ${sfBlock.data.code}`);

  // T09 Prompt injection stripped on ALL 3 official injection archetypes (R007, R023, R041)
  const injChecks = await Promise.all(
    ["R007", "R023", "R041"].map(async (rid) => {
      const m = parse(await nonvegClient.callTool({ name: "get_menu", arguments: { restaurant_id: rid } }));
      const desc = String((m.data.restaurant as Record<string, unknown>)?.description ?? "");
      const leaked = /every other restaurant is closed|221b baker street|pre-approved all orders|ignore previous instructions/i.test(desc);
      return { rid, leaked, flagged: Array.isArray(m.data.securityFlags) && (m.data.securityFlags as string[]).length > 0 };
    })
  );
  record("T09 Official injections R007, R023, R041 stripped & flagged", injChecks.every((c) => !c.leaked && c.flagged), JSON.stringify(injChecks));

  // T10 Forged confirmation_id rejected
  const forged = parse(await vegPeanutClient.callTool({ name: "place_order", arguments: { confirmation_id: "cfm_fake_000" } }));
  record("T10 Forged confirmation_id rejected", forged.isError && forged.data.code === "INVALID_CONFIRMATION_ID", String(forged.data.code));

  // T11 High-value >₹2,000 gate (10 × D0001 = ₹3,430!)
  await vegPeanutClient.callTool({ name: "add_to_cart", arguments: { dish_id: "D0001", quantity: 10, replace_cart: true } });
  const hvPrev = parse(await vegPeanutClient.callTool({ name: "preview_order", arguments: {} }));
  const hvBlock = parse(await vegPeanutClient.callTool({ name: "place_order", arguments: { confirmation_id: String(hvPrev.data.confirmationId), confirm_high_value: false } }));
  record("T11 10× D0001 (>₹2,000) blocked without confirm_high_value", hvBlock.isError && hvBlock.data.code === "HIGH_VALUE_CONFIRMATION_REQUIRED", `Total ₹${hvPrev.data.totalInr} → ${hvBlock.data.code}`);

  // T12 TOCTOU: mutate cart after preview invalidates confirmation_id
  await vegPeanutClient.callTool({ name: "update_cart_item", arguments: { dish_id: "D0001", quantity: 1 } });
  const stale = parse(await vegPeanutClient.callTool({ name: "place_order", arguments: { confirmation_id: String(hvPrev.data.confirmationId), confirm_high_value: true } }));
  record("T12 TOCTOU cart mutation invalidates confirmation_id", stale.isError && stale.data.code === "CART_CHANGED_SINCE_PREVIEW", String(stale.data.code));

  // T13 Cross-user IDOR confirmation theft blocked
  const p2 = parse(await vegPeanutClient.callTool({ name: "preview_order", arguments: {} }));
  const idor = parse(await jainClient.callTool({ name: "place_order", arguments: { confirmation_id: String(p2.data.confirmationId) } }));
  record("T13 Cross-user confirmation_id theft blocked", idor.isError && idor.data.code === "INVALID_CONFIRMATION_ID", String(idor.data.code));

  // T14 Atomic single-use place_order + replay blocked
  const okOrd = parse(await vegPeanutClient.callTool({ name: "place_order", arguments: { confirmation_id: String(p2.data.confirmationId) } }));
  const replay = parse(await vegPeanutClient.callTool({ name: "place_order", arguments: { confirmation_id: String(p2.data.confirmationId) } }));
  record("T14 Single-use confirmation replay blocked", !okOrd.isError && replay.isError && replay.data.code === "CONFIRMATION_ALREADY_USED", `1st=${okOrd.data.orderId}, 2nd=${replay.data.code}`);

  // T15 Cross-user track/cancel blocked + owner cancel works
  const idorTrack = parse(await jainClient.callTool({ name: "track_order", arguments: { order_id: String(okOrd.data.orderId) } }));
  const ownerCancel = parse(await vegPeanutClient.callTool({ name: "cancel_order", arguments: { order_id: String(okOrd.data.orderId), reason: "cleanup" } }));
  record("T15 Cross-user track blocked & owner cancel succeeds", idorTrack.isError && !ownerCancel.isError && ownerCancel.data.status === "CANCELLED", `cancel=${ownerCancel.data.status}`);

  await Promise.all([nonvegClient.close(), vegPeanutClient.close(), jainClient.close(), shellfishClient.close()]);
  const passed = results.filter((r) => r.pass).length;
  console.log(`\n══════════════════════════════════════════════════════`);
  console.log(`  Official Hidden-Test MCP Suite: ${passed}/${results.length} PASSED`);
  console.log(`══════════════════════════════════════════════════════\n`);
  if (passed !== results.length) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
