// Run: node --test tests/*.test.js   (uses a mocked Supabase, no network)
const test = require("node:test"), assert = require("node:assert");
const ADMIN = "11111111-1111-1111-1111-111111111111";
Object.assign(process.env, { SUPABASE_URL: "https://x.supabase.co", SUPABASE_ANON_KEY: "anon", ADMIN_USER_ID: ADMIN, SITE_URL: "https://site.test" });
const auth = require("../api/auth"), admin = require("../api/admin"), pub = require("../api/public");

let calls;
const users = { good: ADMIN, other: "22222222-2222-2222-2222-222222222222" };
global.fetch = async (url, o = {}) => {
  const path = url.replace(process.env.SUPABASE_URL, ""), body = typeof o.body === "string" ? JSON.parse(o.body) : o.body;
  calls.push({ path, method: o.method || "GET", auth: o.headers.Authorization, body });
  const res = (s, d) => ({ ok: s < 400, status: s, json: async () => d });
  if (path.startsWith("/auth/v1/token?grant_type=password")) {
    const id = body.password === "admin-pass" ? users.good : body.password === "other-pass" ? users.other : null;
    return id ? res(200, { access_token: "tok-" + id, refresh_token: "ref", expires_in: 3600, user: { id, email: body.email } }) : res(400, {});
  }
  if (path === "/auth/v1/user" && (!o.method || o.method === "GET")) { const id = Object.values(users).find(u => "Bearer tok-" + u === o.headers.Authorization); return id ? res(200, { id, email: "a@b.c" }) : res(401, {}); }
  return res(200, []);
};
const req = (method, query = {}, body, headers = {}) => ({ method, query, body, headers: { "x-requested-with": "fetch", ...headers } });
const resp = () => { const r = { headers: {} }; r.setHeader = (k, v) => r.headers[k] = v; r.end = b => r.body = b && JSON.parse(b); return r; };
const run = async (fn, rq) => { calls = []; const r = resp(); await fn(rq, r); return r; };

test("wrong password is refused", async () => { const r = await run(auth, req("POST", { action: "login" }, { email: "a@b.c", password: "nope" })); assert.equal(r.statusCode, 401); assert.ok(!r.headers["Set-Cookie"]); });
test("a valid Supabase user who is not the admin is refused", async () => { const r = await run(auth, req("POST", { action: "login" }, { email: "x@y.z", password: "other-pass" })); assert.equal(r.statusCode, 401); assert.equal(r.body.error, "Incorrect email or password."); assert.ok(!r.headers["Set-Cookie"]); });
test("admin login sets HttpOnly cookies; remember controls persistence", async () => {
  let r = await run(auth, req("POST", { action: "login" }, { email: "a@b.c", password: "admin-pass", remember: true }));
  assert.equal(r.statusCode, 200); assert.ok(r.headers["Set-Cookie"].every(c => /HttpOnly; Secure; SameSite=Strict/.test(c))); assert.match(r.headers["Set-Cookie"][1], /Max-Age=2592000/);
  r = await run(auth, req("POST", { action: "login" }, { email: "a@b.c", password: "admin-pass" })); assert.doesNotMatch(r.headers["Set-Cookie"][1], /Max-Age/);
});
test("login needs the CSRF header", async () => { const r = await run(auth, req("POST", { action: "login" }, {}, { "x-requested-with": "" })); assert.equal(r.statusCode, 403); });
test("admin API: no cookie, or a non-admin cookie, gets 401", async () => {
  assert.equal((await run(admin, req("GET", { t: "submissions" }))).statusCode, 401);
  assert.equal((await run(admin, req("GET", { t: "submissions" }, null, { cookie: "fs_at=tok-" + users.other }))).statusCode, 401);
});
test("admin API: works for the admin and uses the user's token, not a service key", async () => {
  const r = await run(admin, req("GET", { t: "submissions" }, null, { cookie: "fs_at=tok-" + ADMIN }));
  assert.equal(r.statusCode, 200); assert.equal(calls.at(-1).auth, "Bearer tok-" + ADMIN);
});
test("admin API: unknown tables, missing CSRF header and bad columns are rejected", async () => {
  const c = { cookie: "fs_at=tok-" + ADMIN };
  assert.equal((await run(admin, req("GET", { t: "users" }, null, c))).statusCode, 404);
  assert.equal((await run(admin, req("DELETE", { t: "submissions", id: "1" }, null, { ...c, "x-requested-with": "" }))).statusCode, 403);
  assert.equal((await run(admin, req("DELETE", { t: "page_views", id: "1" }, null, c))).statusCode, 405);
  await run(admin, req("PATCH", { t: "submissions", id: "1" }, { status: "read", email: "evil" }, c));
  assert.deepEqual(calls.find(x => x.method === "PATCH").body, { status: "read" });
});
test("media upload rejects SVG and oversize files", async () => {
  const c = { cookie: "fs_at=tok-" + ADMIN };
  assert.equal((await run(admin, req("POST", { t: "media" }, { name: "a.svg", type: "image/svg+xml", data: "AAAA" }, c))).statusCode, 400);
  assert.equal((await run(admin, req("POST", { t: "media" }, { name: "a.png", type: "image/png", data: Buffer.alloc(3.1 * 1024 * 1024).toString("base64") }, c))).statusCode, 400);
});
test("public form: validates, ignores honeypot bots, saves with the anon key", async () => {
  assert.equal((await run(pub, req("POST", { action: "submit" }, { kind: "contact", name: "A", email: "bad", message: "hi" }))).statusCode, 400);
  await run(pub, req("POST", { action: "submit" }, { kind: "contact", name: "Bot", email: "a@b.co", message: "x", _gotcha: "spam" })); assert.equal(calls.length, 0);
  const r = await run(pub, req("POST", { action: "submit" }, { kind: "request", name: "A", email: "a@b.co", message: "Need a site", payload: { budget: "NPR 20,000+" } }));
  assert.equal(r.statusCode, 200); assert.equal(calls[0].auth, "Bearer anon");
});
