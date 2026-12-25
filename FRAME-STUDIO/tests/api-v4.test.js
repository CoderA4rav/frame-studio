// Run: node --test tests/*.test.js . Uses a mocked Supabase to test the API layer; the database rules themselves are tested in tests/rls_test.py.
const test = require("node:test"), assert = require("node:assert");
const ADMIN = "11111111-1111-1111-1111-111111111111", CLIENT = "33333333-3333-3333-3333-333333333333";
Object.assign(process.env, { SUPABASE_URL: "https://x.supabase.co", SUPABASE_ANON_KEY: "anon", ADMIN_USER_ID: ADMIN, SITE_URL: "https://s.test" });
delete process.env.RESEND_API_KEY;
const client = require("../api/client"), admin = require("../api/admin");

let calls, world;
global.fetch = async (url, o = {}) => {
  const path = url.replace(process.env.SUPABASE_URL, ""), method = o.method || "GET";
  calls.push({ path, method, auth: o.headers?.Authorization, body: typeof o.body === "string" ? JSON.parse(o.body) : o.body });
  const res = (s, d) => ({ ok: s < 400, status: s, json: async () => d, arrayBuffer: async () => d });
  if (path === "/auth/v1/user") { const id = { "Bearer tok-admin": ADMIN, "Bearer tok-client": CLIENT }[o.headers.Authorization]; return id ? res(200, { id, email: "c@x.co" }) : res(401, {}); }
  for (const [re, m, fn] of world.routes) if (re.test(path) && m === method) return fn(o);
  return res(200, []);
};
const R = (re, m, fn) => world.routes.push([re, m, fn]);
const res_ = (s, d) => ({ ok: s < 400, status: s, json: async () => d, arrayBuffer: async () => d });
const req = (method, query, body, cookie, extra = {}) => ({ method, query, body, headers: { "x-requested-with": "fetch", cookie, ...extra } });
const out = () => { const r = { headers: {} }; r.setHeader = (k, v) => r.headers[k] = v; r.end = b => r.body = b && JSON.parse(b); return r; };
const run = async (fn, rq) => { calls = []; const r = out(); await fn(rq, r); return r; };
const C = "cl_at=tok-client", A = "fs_at=tok-admin";
test.beforeEach(() => { world = { routes: [] }; });

test("client API: no session is refused", async () => { for (const a of ["me", "pay", "download"]) assert.equal((await run(client, req(a === "me" ? "GET" : "POST", { action: a }, {}))).statusCode, 401); });
test("pay: validates input and sends only whitelisted fields with the client's own token", async () => {
  R(/\/rest\/v1\/payments/, "POST", () => res_(201, null));
  assert.equal((await run(client, req("POST", { action: "pay" }, { project_id: 1, method: "paypal", reference: "ABC123", amount: 100 }, C))).statusCode, 400);
  const r = await run(client, req("POST", { action: "pay" }, { project_id: 1, method: "esewa", reference: "ABC123", amount: 100, status: "verified", verified_at: "x" }, C));
  const ins = calls.find(c => c.path.startsWith("/rest/v1/payments"));
  assert.equal(r.statusCode, 200); assert.equal(ins.auth, "Bearer tok-client"); assert.equal(ins.body.status, undefined); assert.deepEqual(Object.keys(ins.body).sort(), ["amount", "method", "paid_on", "project_id", "reference"]);
});
test("pay: duplicate reference returns 409", async () => { R(/\/rest\/v1\/payments/, "POST", () => res_(409, {})); assert.equal((await run(client, req("POST", { action: "pay" }, { project_id: 1, method: "khalti", reference: "DUP999", amount: 5 }, C))).statusCode, 409); });
test("download: not your delivery (RLS returns nothing) is 404 and never signed", async () => {
  R(/rest\/v1\/deliveries/, "GET", () => res_(200, []));
  assert.equal((await run(client, req("POST", { action: "download" }, { id: 9 }, C))).statusCode, 404); assert.ok(!calls.some(c => c.path.includes("/sign/")));
});
test("download: unpaid/locked is 403 and never signed", async () => {
  R(/rest\/v1\/deliveries/, "GET", () => res_(200, [{ id: 1, file_path: "1/a.zip", file_name: "a.zip" }])); R(/rpc\/delivery_ok/, "POST", () => res_(200, false));
  assert.equal((await run(client, req("POST", { action: "download" }, { id: 1 }, C))).statusCode, 403); assert.ok(!calls.some(c => c.path.includes("/sign/")));
});
test("download: eligible gets a 60-second signed URL and a log entry", async () => {
  R(/rest\/v1\/deliveries/, "GET", () => res_(200, [{ id: 1, file_path: "1/a.zip", file_name: "a.zip" }])); R(/rpc\/delivery_ok/, "POST", () => res_(200, true));
  R(/\/sign\//, "POST", () => res_(200, { signedURL: "/object/sign/deliveries/1/a.zip?token=t" })); R(/download_logs/, "POST", () => res_(201, null));
  const r = await run(client, req("POST", { action: "download" }, { id: 1 }, C));
  assert.equal(r.statusCode, 200); assert.match(r.body.url, /^https:\/\/x\.supabase\.co\/storage\/v1\/object\/sign\//); assert.equal(calls.find(c => c.path.includes("/sign/")).body.expiresIn, 60);
  assert.equal(calls.find(c => c.path.includes("download_logs")).body.user_id, CLIENT);
});
test("download: storage refusing to sign (its own policy) is 403", async () => {
  R(/rest\/v1\/deliveries/, "GET", () => res_(200, [{ id: 1, file_path: "1/a.zip" }])); R(/rpc\/delivery_ok/, "POST", () => res_(200, true)); R(/\/sign\//, "POST", () => res_(400, {}));
  assert.equal((await run(client, req("POST", { action: "download" }, { id: 1 }, C))).statusCode, 403);
});
test("admin: a client session cannot use the admin API", async () => { assert.equal((await run(admin, req("GET", { t: "clients" }, null, "fs_at=tok-client"))).statusCode, 401); assert.equal((await run(admin, req("GET", { t: "payments" }, null, C))).statusCode, 401); });
test("admin: delivery must be a real ZIP (file signature checked)", async () => {
  const body = { project_id: 1, file_path: "1/site.zip", file_name: "site.zip", size: 10 };
  R(/object\/deliveries/, "GET", () => res_(206, Buffer.from("<htm"))); assert.equal((await run(admin, req("POST", { t: "deliveries" }, body, A))).statusCode, 400);
  assert.equal((await run(admin, req("POST", { t: "deliveries" }, { ...body, file_path: "2/site.zip" }, A))).statusCode, 400); // wrong project folder
  world.routes = []; R(/object\/deliveries/, "GET", () => res_(206, Buffer.from([0x50, 0x4b, 3, 4]))); R(/rest\/v1\/deliveries/, "POST", () => res_(201, [{ id: 1 }])); R(/projects/, "GET", () => res_(200, [{ title: "T", clients: { email: "c@x.co" } }]));
  assert.equal((await run(admin, req("POST", { t: "deliveries" }, body, A))).statusCode, 201); // email not configured: still succeeds
});
test("admin: verifying a payment stamps verified_at and an email problem never blocks it", async () => {
  R(/rest\/v1\/payments\?id=eq/, "PATCH", () => res_(200, [{ id: 3 }])); R(/rest\/v1\/payments\?id=eq.3&select/, "GET", () => res_(200, [{ amount: 5, reference: "R", projects: { title: "T", clients: { email: "c@x.co" } } }]));
  const r = await run(admin, req("PATCH", { t: "payments", id: "3" }, { status: "verified", amount: 1, project_id: 99 }, A));
  const p = calls.find(c => c.method === "PATCH"); assert.equal(r.statusCode, 200); assert.ok(p.body.verified_at); assert.deepEqual(Object.keys(p.body).sort(), ["status", "verified_at"]);
});
test("admin: invalid statuses and negative prices are rejected; override is logged", async () => {
  assert.equal((await run(admin, req("PATCH", { t: "projects", id: "1" }, { status: "done-ish" }, A))).statusCode, 400);
  assert.equal((await run(admin, req("POST", { t: "projects" }, { client_id: "x", title: "T", agreed_price: -5 }, A))).statusCode, 400);
  R(/rest\/v1\/deliveries\?id=eq/, "PATCH", () => res_(200, [{}])); await run(admin, req("PATCH", { t: "deliveries", id: "1" }, { override: true }, A));
  assert.ok(calls.some(c => c.path.includes("activity_logs") && /MANUAL OVERRIDE/.test(c.body.action)));
});
