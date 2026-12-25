const L = require("./_lib");
const EMAIL = /^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/;
const text = (v, max) => String(v ?? "").replace(/\0/g, "").trim().slice(0, max);

module.exports = async (req, res) => {
  if (!L.configured()) return L.json(res, 503, { error: "Not configured." });
  try {
    if (req.method === "GET") { // public site content: settings, text blocks and SEO overrides
      const get = async t => (await L.sb(`/rest/v1/${t}?select=*`)).json();
      const [s, c, o] = await Promise.all([get("settings"), get("content_blocks"), get("seo")]);
      res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=300");
      res.setHeader("Content-Type", "application/json");
      return res.end(JSON.stringify({
        settings: Object.fromEntries(s.map(r => [r.key, r.value])),
        content: Object.fromEntries(c.map(r => [r.key, r.value])),
        seo: Object.fromEntries(o.map(r => [r.path, r])),
      }));
    }
    if (req.method !== "POST" || !L.csrfOk(req)) return L.json(res, 405, { error: "Not allowed." });
    const b = L.readBody(req), min = { Prefer: "return=minimal" };
    if (req.query.action === "track") {
      const path = text(b.path, 200);
      if (!path.startsWith("/")) return L.json(res, 400, { error: "Bad path." });
      await L.sb("/rest/v1/page_views", { method: "POST", body: { path }, headers: min });
      return L.json(res, 200, { ok: true });
    }
    if (req.query.action === "submit") {
      if (b._gotcha) return L.json(res, 200, { ok: true }); // bots fill the hidden field
      const row = { kind: text(b.kind, 20), name: text(b.name, 120), email: text(b.email, 200), subject: text(b.subject, 200), message: text(b.message, 5000) };
      if (!["contact", "feedback", "request"].includes(row.kind) || !row.name || !row.message || !EMAIL.test(row.email)) return L.json(res, 400, { error: "Please complete the required fields with a valid email." });
      const payload = {};
      for (const [k, v] of Object.entries(b.payload || {}).slice(0, 25)) payload[text(k, 60)] = text(v, 3000);
      const r = await L.sb("/rest/v1/submissions", { method: "POST", body: { ...row, payload }, headers: min });
      return r.ok ? L.json(res, 200, { ok: true }) : L.json(res, 502, { error: "Could not save your message." });
    }
    return L.json(res, 404, { error: "Unknown action." });
  } catch { return L.json(res, 500, { error: "Something went wrong." }); }
};
