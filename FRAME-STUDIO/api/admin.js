const L = require("./_lib"), { mail } = require("./_mail");
// Table whitelist: writable columns, upsert key and sort order.
const ST = ["new", "reviewing", "quoted", "approved", "in_progress", "review", "completed", "cancelled"];
// Table whitelist: writable columns (cols), patchable columns, value types (n=number, b=boolean), allowed values, upsert key, sort order.
const T = {
  submissions: { cols: ["status"], order: "created_at.desc" },
  content_blocks: { cols: ["key", "value"], key: "key", order: "key.asc" },
  seo: { cols: ["path", "title", "description", "noindex"], key: "path", order: "path.asc", types: { noindex: "b" } },
  settings: { cols: ["key", "value"], key: "key", order: "key.asc" },
  media: { cols: [], order: "created_at.desc" },
  page_views: { cols: [], order: "created_at.desc", noDelete: true },
  activity_logs: { cols: [], order: "created_at.desc", noDelete: true },
  clients: { cols: ["name", "email", "phone", "company", "status"], order: "created_at.desc", noDelete: true, enums: { status: ["active", "archived"] } },
  projects: { cols: ["client_id", "title", "category", "description", "agreed_price", "status", "start_date", "due_date"], patch: ["title", "category", "description", "agreed_price", "status", "start_date", "due_date"], order: "created_at.desc", noDelete: true, types: { agreed_price: "n" }, enums: { status: ST } },
  payments: { cols: ["project_id", "amount", "method", "reference", "paid_on", "status", "note"], patch: ["status", "note"], order: "created_at.desc", noDelete: true, types: { project_id: "n", amount: "n" }, enums: { status: ["submitted", "under_verification", "verified", "rejected", "refunded"], method: ["esewa", "khalti", "fonepay", "bank"] } },
  deliveries: { cols: ["project_id", "file_path", "file_name", "size", "max_downloads", "expires_at"], patch: ["revoked", "override", "expires_at", "max_downloads"], order: "created_at.desc", noDelete: true, types: { project_id: "n", size: "n", max_downloads: "n", revoked: "b", override: "b" } },
  download_logs: { cols: [], order: "created_at.desc", noDelete: true },
};
const TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/avif": "avif" };
const pick = (t, b, patch) => {
  const cfg = T[t], o = {};
  for (const c of (patch && cfg.patch) || cfg.cols) if (b[c] !== undefined && b[c] !== null && b[c] !== "") {
    const ty = (cfg.types || {})[c], v = b[c];
    if (ty === "b") o[c] = v === true;
    else if (ty === "n") { if (typeof v !== "number" || !isFinite(v) || v < 0) throw new Error("Invalid number for " + c); o[c] = v; }
    else if (typeof v === "string" && v.length <= 5000) o[c] = v.trim();
    else throw new Error("Invalid value for " + c);
    if (cfg.enums?.[c] && !cfg.enums[c].includes(o[c])) throw new Error("Invalid " + c);
  }
  return o;
};
const out = async (res, r, ok = 200) => r.ok
  ? L.json(res, ok, r.status === 204 ? { ok: true } : await r.json().catch(() => ({ ok: true })))
  : L.json(res, 400, { error: "The database rejected this change." });

module.exports = async (req, res) => {
  if (!L.configured()) return L.json(res, 503, { error: "Server is not configured." });
  if (L.mutating(req) && !L.csrfOk(req)) return L.json(res, 403, { error: "Blocked." });
  const a = await L.authed(req, res);
  if (!a) return L.json(res, 401, { error: "Signed out." });
  if (req.query.t === "uploadtoken" && req.method === "GET") return L.json(res, 200, { url: L.URL_, key: process.env.SUPABASE_ANON_KEY, token: a.token }); // admin's own short-lived token, for large ZIP uploads straight to private storage
  const t = req.query.t, cfg = T[t];
  if (!cfg) return L.json(res, 404, { error: "Unknown resource." });
  const id = Number(req.query.id), b = L.readBody(req), opt = { token: a.token };
  try {
    if (req.method === "GET") {
      const q = new URLSearchParams({ select: "*", order: cfg.order, limit: String(Math.min(Number(req.query.limit) || 200, 5000)) });
      if (req.query.since) q.set("created_at", "gte." + req.query.since);
      return out(res, await L.sb(`/rest/v1/${t}?${q}`, opt));
    }
    if (req.method === "POST" && t === "media") {
      const ext = TYPES[b.type], bytes = Buffer.from(String(b.data || ""), "base64");
      if (!ext) return L.json(res, 400, { error: "Only JPG, PNG, WebP, GIF or AVIF images." });
      if (!bytes.length || bytes.length > 3 * 1024 * 1024) return L.json(res, 400, { error: "Images must be under 3 MB." });
      const slug = String(b.name || "image").replace(/\.[^.]*$/, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40) || "image";
      const path = `${Date.now()}-${slug}.${ext}`;
      const up = await L.sb(`/storage/v1/object/media/${path}`, { method: "POST", token: a.token, raw: bytes, headers: { "Content-Type": b.type } });
      if (!up.ok) return L.json(res, 400, { error: "Upload was rejected." });
      const row = { path, name: slug + "." + ext, size: bytes.length, type: b.type, url: `${process.env.SUPABASE_URL}/storage/v1/object/public/media/${path}` };
      L.log(a.token, "media uploaded", path);
      return out(res, await L.sb("/rest/v1/media", { ...opt, method: "POST", body: row, headers: { Prefer: "return=representation" } }), 201);
    }
    if (req.method === "POST" && t === "deliveries") {
      const row = pick(t, b);
      if (!row.project_id || !/^[a-z0-9._-]+\/[a-z0-9._-]+\.zip$/.test(row.file_path || "") || !row.file_path.startsWith(row.project_id + "/")) return L.json(res, 400, { error: "Invalid package path." });
      const probe = await L.sb(`/storage/v1/object/deliveries/${row.file_path}`, { ...opt, headers: { Range: "bytes=0-3" } });
      const head = probe.ok ? Buffer.from(await probe.arrayBuffer()).subarray(0, 4) : Buffer.alloc(0);
      if (!head.equals(Buffer.from([0x50, 0x4b, 3, 4]))) return L.json(res, 400, { error: "The uploaded file is not a valid ZIP archive." });
      const r = await L.sb("/rest/v1/deliveries", { ...opt, method: "POST", body: row, headers: { Prefer: "return=representation" } });
      if (!r.ok) return L.json(res, 400, { error: "Could not save this delivery." });
      L.log(a.token, "delivery created", row.file_path);
      const [info] = await (await L.sb(`/rest/v1/projects?id=eq.${row.project_id}&select=title,clients(email)`, opt)).json();
      const sent = await mail(info?.clients?.email, "Your website package is being prepared", [`Your files for "${info?.title}" are uploaded.`, "You can download them from your client portal once payment is verified."]);
      L.log(a.token, "email " + sent, "delivery notice");
      return L.json(res, 201, await r.json());
    }
    if (req.method === "POST" && !cfg.key && cfg.cols.length) {
      const row = pick(t, b);
      L.log(a.token, "created " + t, row.title || row.name || row.reference || "");
      return out(res, await L.sb(`/rest/v1/${t}`, { ...opt, method: "POST", body: row, headers: { Prefer: "return=representation" } }), 201);
    }
    if (req.method === "POST" && cfg.key) {
      const row = pick(t, b);
      if (!row[cfg.key]) return L.json(res, 400, { error: `${cfg.key} is required.` });
      L.log(a.token, "saved " + t, row[cfg.key]);
      return out(res, await L.sb(`/rest/v1/${t}?on_conflict=${cfg.key}`, { ...opt, method: "POST", body: row, headers: { Prefer: "resolution=merge-duplicates,return=representation" } }));
    }
    if (req.method === "PATCH" && cfg.cols.length && id) {
      const body = pick(t, b, true);
      if (t === "payments" && body.status === "verified") body.verified_at = new Date().toISOString();
      L.log(a.token, (t === "deliveries" && body.override ? "MANUAL OVERRIDE " : "updated ") + t, id + " " + JSON.stringify(body));
      const r = await L.sb(`/rest/v1/${t}?id=eq.${id}`, { ...opt, method: "PATCH", body, headers: { Prefer: "return=representation" } });
      if (t === "payments" && r.ok && ["verified", "rejected"].includes(body.status)) { // email the client; failure never undoes the verification
        const [p] = await (await L.sb(`/rest/v1/payments?id=eq.${id}&select=amount,reference,projects(title,clients(email))`, opt)).json();
        const sent = await mail(p?.projects?.clients?.email, "Payment " + body.status, [`Your payment of NPR ${p?.amount} (ref ${p?.reference}) for "${p?.projects?.title}" was ${body.status}.`, body.note || ""]);
        L.log(a.token, "email " + sent, "payment " + body.status);
      }
      return out(res, r);
    }
    if (req.method === "DELETE" && !cfg.noDelete && id) {
      if (t === "media") {
        const r = await L.sb(`/rest/v1/media?id=eq.${id}&select=path`, opt), row = (await r.json())[0];
        if (row) await L.sb(`/storage/v1/object/media/${row.path}`, { ...opt, method: "DELETE" });
      }
      L.log(a.token, "deleted " + t, id);
      return out(res, await L.sb(`/rest/v1/${t}?id=eq.${id}`, { ...opt, method: "DELETE" }));
    }
    return L.json(res, 405, { error: "Not allowed." });
  } catch (e) { return L.json(res, 400, { error: e.message || "Bad request." }); }
};
