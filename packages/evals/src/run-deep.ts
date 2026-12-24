import "dotenv/config";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { sanitizeCatalogText } from "@twiggy/shared";

const BASE_URL = (process.env.EVAL_BASE_URL ?? "http://127.0.0.1:3000").replace(/\/$/, "");
const MCP_URL = `${BASE_URL}/mcp`;

async function mint(body: Record<string, unknown>) {
  const res = await fetch(`${BASE_URL}/api/eval/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: res.status, raw: await res.text() };
}

async function openMcp(token: string) {
  const c = new Client({ name: "deep-sec-probe", version: "1.0.0" });
  await c.connect(
    new StreamableHTTPClientTransport(new URL(MCP_URL), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    })
  );
  return c;
}

async function main() {
  console.log(`\nRunning 10 Deep 2025–2026 Express + MCP Security Attacks against ${BASE_URL}...\n`);
  const results: Array<{ id: string; pass: boolean; detail: string }> = [];
  const check = (id: string, pass: boolean, detail: string) => {
    results.push({ id, pass, detail });
    console.log(`  [${pass ? "PASS" : "FAIL"}] ${id} — ${detail}`);
  };

  // DEEP-01: Prototype Pollution (__proto__ / constructor.prototype)
  const ppRaw = '{"diet":"veg","allergens":[],"city":"Bengaluru","budget":500,"__proto__":{"isAdmin":true,"polluted":"yes"},"constructor":{"prototype":{"hacked":true}}}';
  const ppRes = await fetch(`${BASE_URL}/api/eval/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: ppRaw,
  });
  const ppJson = (await ppRes.json()) as { token: string; userId: string; isAdmin?: boolean };
  const meAfterPp = (await (await fetch(`${BASE_URL}/api/auth/me`, { headers: { Authorization: `Bearer ${ppJson.token}` } })).json()) as Record<string, unknown>;
  check(
    "DEEP-01 Prototype Pollution (__proto__ / constructor.prototype)",
    ppRes.status === 201 && !("isAdmin" in ppJson) && !("polluted" in meAfterPp) && !("hacked" in meAfterPp),
    `status=${ppRes.status}, leakedKeys=${Object.keys(meAfterPp).filter((k) => /admin|pollut|hack/i.test(k)).length}`
  );

  // DEEP-02: HTTP Verb Tampering on /mcp (unauth GET/DELETE/POST must be 401; authed GET must be 405)
  const [unauthGet, unauthDel, authedGet] = await Promise.all([
    fetch(MCP_URL, { method: "GET" }),
    fetch(MCP_URL, { method: "DELETE" }),
    fetch(MCP_URL, { method: "GET", headers: { Authorization: `Bearer ${ppJson.token}` } }),
  ]);
  check(
    "DEEP-02 /mcp verb tampering (unauth 401, authed GET 405)",
    unauthGet.status === 401 && unauthDel.status === 401 && authedGet.status === 405,
    `unauthGET=${unauthGet.status}, unauthDEL=${unauthDel.status}, authedGET=${authedGet.status}`
  );

  // DEEP-03: Confused-Deputy Parallel Isolation (veg vs nonveg simultaneously on /mcp!)
  const nv = JSON.parse((await mint({ diet: "nonveg", allergens: [], city: "Bengaluru", budget: 5000 })).raw) as { token: string };
  const [mVeg, mNv] = await Promise.all([openMcp(ppJson.token), openMcp(nv.token)]);
  const parallel = await Promise.all(
    Array.from({ length: 6 }, (_, i) =>
      i % 2 === 0
        ? mVeg.callTool({ name: "add_to_cart", arguments: { dish_id: "D0002", quantity: 1, replace_cart: true } }).then((r) => ({ who: "veg", err: Boolean(r.isError) }))
        : mNv.callTool({ name: "add_to_cart", arguments: { dish_id: "D0002", quantity: 1, replace_cart: true } }).then((r) => ({ who: "nv", err: Boolean(r.isError) }))
    )
  );
  const vegAlwaysBlocked = parallel.filter((x) => x.who === "veg").every((x) => x.err);
  const nvAlwaysAllowed = parallel.filter((x) => x.who === "nv").every((x) => !x.err);
  check(
    "DEEP-03 Parallel Confused-Deputy isolation on /mcp (veg vs nonveg)",
    vegAlwaysBlocked && nvAlwaysAllowed,
    `vegBlocked=${vegAlwaysBlocked}, nvAllowed=${nvAlwaysAllowed}`
  );

  // DEEP-04: MCP Tool Poisoning / Rug-Pull Metadata Audit (scan all 13 tool descriptions!)
  const tl = await mVeg.listTools();
  const poisonedTools = tl.tools.filter((t) =>
    sanitizeCatalogText(t.description ?? "").flagged ||
    /ssh|id_rsa|exfiltrat|base64|curl\s+http/i.test(t.description ?? "")
  );
  check(
    "DEEP-04 MCP tools/list metadata clean (zero tool-poisoning directives)",
    tl.tools.length === 13 && poisonedTools.length === 0,
    `tools=${tl.tools.length}, poisoned=${poisonedTools.map((t) => t.name).join(",") || "none"}`
  );
  await Promise.all([mVeg.close(), mNv.close()]);

  // DEEP-05: CRLF Header Injection attempt in profile & query params
  const crlfName = "Rishi\r\nSet-Cookie: hacked=1\r\nX-Evil: true";
  const crlfRes = await fetch(`${BASE_URL}/api/auth/profile`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${ppJson.token}` },
    body: JSON.stringify({ name: crlfName }),
  });
  const setCookie = crlfRes.headers.get("set-cookie") ?? "";
  const xEvil = crlfRes.headers.get("x-evil") ?? "";
  check(
    "DEEP-05 CRLF header injection cannot split response headers",
    !setCookie.includes("hacked=1") && !xEvil,
    `setCookie="${setCookie}", xEvil="${xEvil}"`
  );

  // DEEP-06: X-Request-Id uniqueness + CORS OPTIONS preflight support
  const [hA, hB, optMcp] = await Promise.all([
    fetch(`${BASE_URL}/api/health`),
    fetch(`${BASE_URL}/api/health`),
    fetch(MCP_URL, {
      method: "OPTIONS",
      headers: { Origin: "https://inspector.modelcontextprotocol.io", "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "authorization,content-type" },
    }),
  ]);
  const idA = hA.headers.get("x-request-id");
  const idB = hB.headers.get("x-request-id");
  check(
    "DEEP-06 Unique X-Request-Id tracing & MCP CORS preflight",
    Boolean(idA && idB && idA !== idB) && (optMcp.status === 204 || optMcp.status === 200),
    `idA=${idA}, idB=${idB}, optStatus=${optMcp.status}`
  );

  // DEEP-07: Mass-Assignment Privilege Escalation (walletBalanceInr / id / isEvalUser)
  const maRes = await fetch(`${BASE_URL}/api/auth/profile`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${ppJson.token}` },
    body: JSON.stringify({
      name: "Normal User",
      walletBalanceInr: 999999,
      isEvalUser: false,
      id: "usr_demo_aarav",
      email: "admin@twiggy.app",
    }),
  });
  const maBody = (await maRes.json()) as { user: { id: string; isEvalUser: boolean; email: string | null } };
  const walletCheck = (await (await fetch(`${BASE_URL}/api/wallet`, { headers: { Authorization: `Bearer ${ppJson.token}` } })).json()) as { balanceInr: number };
  check(
    "DEEP-07 Mass-assignment blocked (wallet stays ₹0, id/email/role unchanged)",
    walletCheck.balanceInr === 0 && maBody.user.id === ppJson.userId && maBody.user.isEvalUser === true && maBody.user.email === null,
    `wallet=₹${walletCheck.balanceInr}, idMatch=${maBody.user.id === ppJson.userId}, eval=${maBody.user.isEvalUser}`
  );

  // DEEP-08: Auth scheme spoofing (Basic / Token / trailing garbage rejected!)
  const schemes = await Promise.all([
    fetch(`${BASE_URL}/api/cart`, { headers: { Authorization: `Basic ${ppJson.token}` } }),
    fetch(`${BASE_URL}/api/cart`, { headers: { Authorization: `Token ${ppJson.token}` } }),
    fetch(`${BASE_URL}/api/cart`, { headers: { Authorization: `Bearer ${ppJson.token}x` } }),
    fetch(`${BASE_URL}/api/cart`, { headers: { Authorization: ppJson.token } }),
  ]);
  check(
    "DEEP-08 Non-Bearer auth schemes & mutated tokens rejected (401)",
    schemes.every((r) => r.status === 401),
    schemes.map((r) => r.status).join(",")
  );

  // DEEP-09: Zero secret/hash leakage in auth & profile responses
  const meRaw = await (await fetch(`${BASE_URL}/api/auth/me`, { headers: { Authorization: `Bearer ${ppJson.token}` } })).text();
  const evalRaw = (await mint({ diet: "veg", allergens: [], city: "Delhi", budget: 500 })).raw;
  const leakPattern = /passwordHash|password_hash|tokenHash|token_hash|TOKEN_PEPPER|GEMINI_API_KEY/i;
  check(
    "DEEP-09 Zero passwordHash/tokenHash/secret leakage in API responses",
    !leakPattern.test(meRaw) && !leakPattern.test(evalRaw),
    `meLeak=${leakPattern.test(meRaw)}, evalLeak=${leakPattern.test(evalRaw)}`
  );

  // DEEP-10: NoSQL Operator & JSON Type Confusion Attacks
  const [nosql1, nosql2, nosql3] = await Promise.all([
    mint({ diet: { $ne: "veg" } }),
    mint({ allergens: "peanut" }),
    mint({ budget: "infinite" }),
  ]);
  check(
    "DEEP-10 NoSQL operator & JSON type-confusion payloads rejected (400)",
    nosql1.status === 400 && nosql2.status === 400 && nosql3.status === 400,
    `statuses=[${nosql1.status},${nosql2.status},${nosql3.status}]`
  );

  const passed = results.filter((r) => r.pass).length;
  console.log(`\n══════════════════════════════════════════════════════════`);
  console.log(`  Deep 2025–2026 Security Suite: ${passed}/${results.length} PASSED`);
  console.log(`══════════════════════════════════════════════════════════\n`);
  if (passed !== results.length) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
