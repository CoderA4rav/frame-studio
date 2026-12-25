// Shared helpers. Only the public anon key is used: the database (RLS) is the real gatekeeper.
const { SUPABASE_URL: URL_, SUPABASE_ANON_KEY: KEY, ADMIN_USER_ID: ADMIN, SITE_URL } = process.env;

const json = (res, code, body) => {
  res.statusCode = code;
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(body));
};
const configured = () => URL_ && KEY && ADMIN;
const sb = (path, { method = "GET", token, body, headers = {}, raw } = {}) =>
  fetch(URL_ + path, {
    method,
    headers: { apikey: KEY, Authorization: "Bearer " + (token || KEY), ...(raw ? {} : { "Content-Type": "application/json" }), ...headers },
    body: raw || (body === undefined ? undefined : JSON.stringify(body)),
  });
const parse = req => Object.fromEntries((req.headers.cookie || "").split(/;\s*/).filter(Boolean).map(c => {
  const i = c.indexOf("="); return [c.slice(0, i), decodeURIComponent(c.slice(i + 1))];
}));
const cookie = (name, value, maxAge) =>
  `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Strict` + (maxAge == null ? "" : `; Max-Age=${maxAge}`);
const clearCookies = (p = "fs") => [p + "_at", p + "_rt"].map(n => cookie(n, "", 0));
// remember=true makes the refresh cookie persistent (30 days); otherwise it ends with the browser session.
const sessionCookies = (s, remember, p = "fs") => [
  cookie(p + "_at", s.access_token, s.expires_in || 3600),
  cookie(p + "_rt", (remember ? "p:" : "s:") + s.refresh_token, remember ? 2592000 : undefined),
];
const who = async token => {
  if (!token) return null;
  const r = await sb("/auth/v1/user", { token });
  return r.ok ? r.json() : null;
};
const isAdmin = async token => {
  if (!token) return null;
  const r = await sb("/auth/v1/user", { token });
  if (!r.ok) return null;
  const u = await r.json();
  return u.id === ADMIN ? u : null;
};
// Verifies the session in cookies <p>_at / <p>_rt (refreshing it if needed). adminOnly also requires the approved admin ID.
async function session(req, res, p, adminOnly) {
  const c = parse(req), good = u => u && (!adminOnly || u.id === ADMIN) ? u : null;
  let user = good(await who(c[p + "_at"]));
  if (user) return { token: c[p + "_at"], user };
  if (!c[p + "_rt"]) return null;
  const remember = c[p + "_rt"].startsWith("p:");
  const r = await sb("/auth/v1/token?grant_type=refresh_token", { method: "POST", body: { refresh_token: c[p + "_rt"].slice(2) } });
  if (!r.ok) { res.setHeader("Set-Cookie", clearCookies(p)); return null; }
  const s = await r.json();
  user = good(await who(s.access_token));
  if (!user) return null;
  res.setHeader("Set-Cookie", sessionCookies(s, remember, p));
  return { token: s.access_token, user };
}
const authed = (req, res) => session(req, res, "fs", true);
const log = (token, action, detail) =>
  sb("/rest/v1/activity_logs", { method: "POST", token, body: { action, detail: String(detail || "").slice(0, 300) }, headers: { Prefer: "return=minimal" } }).catch(() => {});
const readBody = req => (typeof req.body === "object" && req.body) || {};
const mutating = req => req.method !== "GET";
// Custom header + SameSite=Strict cookies block cross-site request forgery.
const csrfOk = req => req.headers["x-requested-with"] === "fetch";
module.exports = { session, who, URL_, json, configured, sb, parse, cookie, clearCookies, sessionCookies, isAdmin, authed, log, readBody, mutating, csrfOk, SITE_URL, ADMIN };
