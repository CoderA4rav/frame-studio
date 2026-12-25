const L = require("./_lib"), { mail } = require("./_mail");
const METHODS = ["esewa", "khalti", "fonepay", "bank"], GENERIC = "Incorrect email or password.";
const okJson = async r => { try { return await r.json(); } catch { return null; } };

module.exports = async (req, res) => {
  if (!L.configured()) return L.json(res, 503, { error: "Server is not configured." });
  const action = req.query.action, b = L.readBody(req);
  if (req.method !== "GET" && !L.csrfOk(req)) return L.json(res, 403, { error: "Blocked." });
  try {
    if (action === "signup" && req.method === "POST") {
      if (typeof b.password !== "string" || b.password.length < 12 || b.password.length > 200) return L.json(res, 400, { error: "Use at least 12 characters." });
      await L.sb("/auth/v1/signup?redirect_to=" + encodeURIComponent((L.SITE_URL || "") + "/client/"), { method: "POST", body: { email: String(b.email || ""), password: b.password } });
      return L.json(res, 200, { ok: true }); // same answer whether or not the email exists
    }
    if (action === "login" && req.method === "POST") {
      const r = await L.sb("/auth/v1/token?grant_type=password", { method: "POST", body: { email: String(b.email || ""), password: String(b.password || "") } });
      if (!r.ok) return L.json(res, 401, { error: GENERIC });
      res.setHeader("Set-Cookie", L.sessionCookies(await r.json(), !!b.remember, "cl"));
      return L.json(res, 200, { ok: true });
    }
    if (action === "logout" && req.method === "POST") {
      const a = await L.session(req, res, "cl", false);
      if (a) await L.sb("/auth/v1/logout", { method: "POST", token: a.token });
      res.setHeader("Set-Cookie", L.clearCookies("cl"));
      return L.json(res, 200, { ok: true });
    }
    const a = await L.session(req, res, "cl", false); // identity always comes from the verified session, never from the request body
    if (!a) return L.json(res, 401, { error: "Signed out." });
    const opt = { token: a.token };

    if (action === "me" && req.method === "GET") {
      const claim = await okJson(await L.sb("/rest/v1/rpc/claim_client", { ...opt, method: "POST", body: {} }));
      if (!claim) return L.json(res, 200, { email: a.user.email, client: null });
      const [client] = await okJson(await L.sb(`/rest/v1/clients?id=eq.${claim}&select=name,email,company`, opt));
      const projects = await okJson(await L.sb("/rest/v1/projects?select=id,title,category,status,agreed_price,due_date,payments(id,amount,method,reference,status,note,created_at),deliveries(id,file_name,size,expires_at,revoked)&order=created_at.desc", opt)) || [];
      for (const p of projects) {
        p.paid = p.payments.filter(x => x.status === "verified").reduce((n, x) => n + Number(x.amount), 0);
        for (const d of p.deliveries) d.available = (await okJson(await L.sb("/rest/v1/rpc/delivery_ok", { ...opt, method: "POST", body: { did: d.id } }))) === true;
      }
      const s = await okJson(await L.sb("/rest/v1/settings?key=eq.payment_instructions&select=value"));
      return L.json(res, 200, { email: a.user.email, client, projects, instructions: s?.[0]?.value || "" });
    }
    if (action === "pay" && req.method === "POST") {
      const amount = Number(b.amount), ref = String(b.reference || "").trim();
      if (!Number.isInteger(Number(b.project_id)) || !METHODS.includes(b.method) || !(amount > 0 && amount < 1e8) || ref.length < 3 || ref.length > 80) return L.json(res, 400, { error: "Check the project, method, amount and transaction reference." });
      const row = { project_id: Number(b.project_id), amount, method: b.method, reference: ref, paid_on: /^\d{4}-\d\d-\d\d$/.test(b.paid_on || "") ? b.paid_on : null };
      const r = await L.sb("/rest/v1/payments", { ...opt, method: "POST", body: row, headers: { Prefer: "return=minimal" } });
      if (r.status === 409) return L.json(res, 409, { error: "This transaction reference was already submitted." });
      if (!r.ok) return L.json(res, 400, { error: "This payment could not be submitted for that project." }); // RLS rejects other clients' projects
      const sent = await mail(process.env.ADMIN_EMAIL, "Payment submitted", [`${a.user.email} submitted ${amount} NPR via ${b.method}.`, `Reference: ${ref}`, "Verify it against your merchant or bank record."]);
      L.log(a.token, "payment submitted", `${b.method} ${ref}; email ${sent}`);
      return L.json(res, 200, { ok: true });
    }
    if (action === "download" && req.method === "POST") {
      const id = Number(b.id);
      if (!Number.isInteger(id)) return L.json(res, 400, { error: "Bad request." });
      const [d] = (await okJson(await L.sb(`/rest/v1/deliveries?id=eq.${id}&select=id,file_path,file_name`, opt))) || []; // RLS: only your own
      if (!d) return L.json(res, 404, { error: "Not found." });
      if ((await okJson(await L.sb("/rest/v1/rpc/delivery_ok", { ...opt, method: "POST", body: { did: id } }))) !== true) return L.json(res, 403, { error: "This download is not available (unpaid, expired, revoked or limit reached)." });
      const sg = await L.sb(`/storage/v1/object/sign/deliveries/${d.file_path}`, { ...opt, method: "POST", body: { expiresIn: 60 } }); // storage RLS re-checks eligibility
      if (!sg.ok) return L.json(res, 403, { error: "This download is not available." });
      const { signedURL } = await sg.json();
      const lg = await L.sb("/rest/v1/download_logs", { ...opt, method: "POST", body: { delivery_id: id, user_id: a.user.id }, headers: { Prefer: "return=minimal" } });
      if (!lg.ok) return L.json(res, 403, { error: "Download limit reached." });
      return L.json(res, 200, { url: L.URL_ + "/storage/v1" + signedURL, name: d.file_name, expires_in: 60 });
    }
    return L.json(res, 404, { error: "Unknown action." });
  } catch { return L.json(res, 500, { error: "Something went wrong." }); }
};
