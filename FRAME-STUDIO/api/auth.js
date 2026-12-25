const L = require("./_lib");
const BAD = "Incorrect email or password.";
const strong = p => typeof p === "string" && p.length >= 12 && p.length <= 200;

module.exports = async (req, res) => {
  if (!L.configured()) return L.json(res, 503, { error: "Server is not configured. Set the environment variables." });
  const action = req.query.action;
  if (req.method !== "GET" && !L.csrfOk(req)) return L.json(res, 403, { error: "Blocked." });
  const b = L.readBody(req);
  try {
    if (action === "session" && req.method === "GET") {
      const a = await L.authed(req, res);
      return a ? L.json(res, 200, { email: a.user.email }) : L.json(res, 401, { error: "Signed out." });
    }
    if (req.method !== "POST") return L.json(res, 405, { error: "Method not allowed." });

    if (action === "login") {
      const r = await L.sb("/auth/v1/token?grant_type=password", { method: "POST", body: { email: String(b.email || ""), password: String(b.password || "") } });
      if (!r.ok) return L.json(res, 401, { error: BAD });
      const s = await r.json();
      if (s.user?.id !== L.ADMIN) return L.json(res, 401, { error: BAD }); // same message: no account hints
      res.setHeader("Set-Cookie", L.sessionCookies(s, !!b.remember));
      L.log(s.access_token, "login", s.user.email);
      return L.json(res, 200, { email: s.user.email });
    }
    if (action === "logout") {
      const a = await L.authed(req, res);
      if (a) await L.sb("/auth/v1/logout", { method: "POST", token: a.token });
      res.setHeader("Set-Cookie", L.clearCookies());
      return L.json(res, 200, { ok: true });
    }
    if (action === "forgot") { // always the same answer, so nobody can test which emails exist
      await L.sb("/auth/v1/recover", { method: "POST", body: { email: String(b.email || ""), redirect_to: (L.SITE_URL || "") + "/admin/" } }).catch(() => {});
      return L.json(res, 200, { ok: true });
    }
    if (action === "reset") { // token comes from the emailed recovery link
      if (!strong(b.password)) return L.json(res, 400, { error: "Use at least 12 characters." });
      if (!(await L.isAdmin(String(b.token || "")))) return L.json(res, 401, { error: "This reset link is invalid or expired." });
      const r = await L.sb("/auth/v1/user", { method: "PUT", token: b.token, body: { password: b.password } });
      return r.ok ? L.json(res, 200, { ok: true }) : L.json(res, 400, { error: "Could not change the password." });
    }
    if (action === "password") {
      const a = await L.authed(req, res);
      if (!a) return L.json(res, 401, { error: "Signed out." });
      if (!strong(b.password)) return L.json(res, 400, { error: "Use at least 12 characters." });
      const check = await L.sb("/auth/v1/token?grant_type=password", { method: "POST", body: { email: a.user.email, password: String(b.current || "") } });
      if (!check.ok) return L.json(res, 400, { error: "Current password is incorrect." });
      const r = await L.sb("/auth/v1/user", { method: "PUT", token: a.token, body: { password: b.password } });
      if (!r.ok) return L.json(res, 400, { error: "Could not change the password." });
      L.log(a.token, "password changed", a.user.email);
      return L.json(res, 200, { ok: true });
    }
    return L.json(res, 404, { error: "Unknown action." });
  } catch { return L.json(res, 500, { error: "Something went wrong." }); }
};
