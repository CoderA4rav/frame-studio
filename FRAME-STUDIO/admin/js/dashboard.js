const $ = s => document.querySelector(s);
// Everything user-supplied is inserted as text, never as HTML.
const h = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") e.className = v; else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v === true ? "" : v);
  }
  e.append(...kids.flat().filter(x => x != null)); return e;
};
const date = s => new Date(s).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
function toast(text, err) { const t = h("div", { class: "toast" + (err ? " err" : ""), role: "status" }, text); document.body.append(t); setTimeout(() => t.remove(), 3500); }
async function api(t, { method = "GET", query = "", body } = {}) {
  const r = await fetch(`/api/admin?t=${t}${query}`, { method, headers: { "Content-Type": "application/json", "X-Requested-With": "fetch" }, body: body && JSON.stringify(body) });
  if (r.status === 401) { location.href = "../"; throw new Error("Signed out."); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "Request failed.");
  return d;
}
const table = (cols, rows, row) => rows.length
  ? h("div", { class: "tw" }, h("table", {}, h("thead", {}, h("tr", {}, cols.map(c => h("th", {}, c)))), h("tbody", {}, rows.map(row))))
  : h("p", { class: "empty" }, "Nothing here yet.");
const guard = fn => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message, true); } };
const PAGES = ["index", "services", "projects", "pricing", "process", "about", "contact", "request", "faq", "demos/restaurant", "demos/school", "demos/business", "demos/portfolio", "demos/shop", "demos/cinema"];

function crud(t, fields, cols, intro, cell) {
  return async view => {
    const rows = await api(t);
    const form = h("form", { class: "panelform", onsubmit: guard(async e => {
      e.preventDefault();
      const body = Object.fromEntries(fields.map(f => [f.n, f.check ? form.elements[f.n].checked : form.elements[f.n].value]));
      await api(t, { method: "POST", body }); toast("Saved"); route();
    }) }, fields.map(f => h("label", {}, f.l, f.area ? h("textarea", { name: f.n, rows: 3, required: f.req, maxlength: 5000 }) : f.pages ? h("select", { name: f.n }, PAGES.map(p => h("option", {}, p))) : h("input", { name: f.n, type: f.check ? "checkbox" : "text", required: f.req, maxlength: 300 }))), h("button", { class: "btn" }, "Save"));
    view.append(h("p", { class: "note" }, intro), form, h("h2", {}, "Saved"), table([...cols, ""], rows, r => h("tr", {}, cols.map(c => h("td", { class: "wrap" }, cell ? cell(r, c) : String(r[c] ?? ""))),
      h("td", { class: "act" },
        h("button", { class: "btn ghost sm", onclick: () => { fields.forEach(f => { const el = form.elements[f.n]; f.check ? el.checked = !!r[f.n] : el.value = r[f.n] ?? ""; }); form.scrollIntoView(); } }, "Edit"), " ",
        h("button", { class: "btn danger sm", onclick: guard(async () => { if (confirm("Delete this entry?")) { await api(t, { method: "DELETE", query: "&id=" + r.id }); route(); } }) }, "Delete")))));
  };
}
const inbox = (kinds, intro) => async view => {
  const rows = (await api("submissions")).filter(r => kinds.includes(r.kind));
  view.append(h("p", { class: "note" }, intro), table(["Received", "Type", "From", "Subject", "Status", ""], rows, r => h("tr", {},
    h("td", {}, date(r.created_at)), h("td", {}, r.kind), h("td", { class: "wrap" }, `${r.name} <${r.email}>`), h("td", { class: "wrap" }, r.subject || r.message.slice(0, 60)),
    h("td", {}, h("select", { "aria-label": "Status", onchange: guard(async e => { await api("submissions", { method: "PATCH", query: "&id=" + r.id, body: { status: e.target.value } }); toast("Status updated"); badge(); }) }, ["new", "read", "archived"].map(s => h("option", { selected: s === r.status }, s)))),
    h("td", { class: "act" }, h("button", { class: "btn ghost sm", onclick: () => open(r) }, "Open"), " ",
      h("button", { class: "btn danger sm", onclick: guard(async () => { if (confirm("Delete permanently?")) { await api("submissions", { method: "DELETE", query: "&id=" + r.id }); route(); } }) }, "Delete")))));
  function open(r) {
    const d = $("#dlg"), items = [["Received", date(r.created_at)], ["Name", r.name], ["Email", r.email], ["Subject", r.subject], ["Message", r.message], ...Object.entries(r.payload || {})];
    d.replaceChildren(h("h2", {}, "Message"), h("dl", {}, items.flatMap(([k, v]) => [h("dt", {}, k.replace(/_/g, " ")), h("dd", {}, String(v || "-"))])),
      h("p", {}, h("a", { class: "btn sm", href: "mailto:" + r.email + "?subject=" + encodeURIComponent("Re: " + (r.subject || "your message")) }, "Reply by email"), " ", h("button", { class: "btn ghost sm", onclick: () => d.close() }, "Close")));
    d.showModal();
    if (r.status === "new") api("submissions", { method: "PATCH", query: "&id=" + r.id, body: { status: "read" } }).then(badge);
  }
};
const days = n => Array.from({ length: n }, (_, i) => { const d = new Date(Date.now() - (n - 1 - i) * 864e5); return d.toISOString().slice(0, 10); });

const PANELS = {
  overview: ["Overview", async view => {
    const [subs, views] = await Promise.all([api("submissions", { query: "&limit=1000" }), api("page_views", { query: "&limit=5000&since=" + new Date(Date.now() - 14 * 864e5).toISOString() })]);
    const n = k => subs.filter(s => s.kind === k && s.status === "new").length;
    view.append(h("div", { class: "stats" }, [["New messages", n("contact") + n("request")], ["New feedback", n("feedback")], ["Total submissions", subs.length], ["Page views, 14 days", views.length]].map(([l, v]) => h("div", { class: "stat" }, h("b", {}, v), l))),
      h("h2", {}, "Latest submissions"), table(["Received", "Type", "From", "Status"], subs.slice(0, 6), r => h("tr", {}, h("td", {}, date(r.created_at)), h("td", {}, r.kind), h("td", {}, r.name), h("td", {}, r.status))));
  }],
  content: ["Content", crud("content_blocks", [{ n: "key", l: "Block key", req: true }, { n: "value", l: "Text", area: true }], ["key", "value"], "Edit text on the public site. Blocks work where a page has a matching data-content key: home.hero.title, home.hero.text and home.cta.title are ready on the homepage. Add data-content=\"your.key\" to any element to make more text editable.")],
  seo: ["Pages & SEO", crud("seo", [{ n: "path", l: "Page", pages: true }, { n: "title", l: "Browser and search title" }, { n: "description", l: "Search description", area: true }, { n: "noindex", l: "Hide from search engines", check: true }], ["path", "title", "description", "noindex"], "Override the title, description and search visibility of each public page. Saving a page again replaces its entry; changes show on the site within about a minute.", (r, c) => c === "noindex" ? (r.noindex ? "Hidden" : "Visible") : String(r[c] ?? ""))],
  media: ["Media", async view => {
    const rows = await api("media");
    const input = h("input", { type: "file", accept: "image/jpeg,image/png,image/webp,image/gif,image/avif", "aria-label": "Choose image" });
    const up = h("button", { class: "btn", onclick: guard(async () => {
      const f = input.files[0]; if (!f) return toast("Choose an image first.", true);
      if (f.size > 3 * 1024 * 1024) return toast("Images must be under 3 MB.", true);
      up.disabled = true;
      try { const data = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.split(",")[1]); r.onerror = no; r.readAsDataURL(f); });
        await api("media", { method: "POST", body: { name: f.name, type: f.type, data } }); toast("Uploaded"); route(); } finally { up.disabled = false; }
    }) }, "Upload");
    view.append(h("p", { class: "note" }, "Upload JPG, PNG, WebP, GIF or AVIF images up to 3 MB. Copy a link to use the image on your site."), h("div", { class: "panelform" }, input, up), h("h2", {}, "Library"),
      rows.length ? h("div", { class: "media" }, rows.map(r => h("figure", {}, h("img", { src: r.url, alt: r.name, loading: "lazy" }), h("figcaption", {}, r.name,
        h("button", { class: "btn ghost sm", onclick: guard(async () => { await navigator.clipboard.writeText(r.url); toast("Link copied"); }) }, "Copy link"),
        h("button", { class: "btn danger sm", onclick: guard(async () => { if (confirm("Delete this image?")) { await api("media", { method: "DELETE", query: "&id=" + r.id }); route(); } }) }, "Delete"))))) : h("p", { class: "empty" }, "No images yet."));
  }],
  feedback: ["Feedback", inbox(["feedback"], "Feedback sent through the contact page.")],
  messages: ["Messages", inbox(["contact", "request"], "Contact messages and website project requests.")],
  settings: ["Settings", crud("settings", [{ n: "key", l: "Setting key", req: true }, { n: "value", l: "Value", area: true }], ["key", "value"], "Available settings: announcement_text (banner on every public page) and payment_instructions (shown to clients in the portal: bank details, eSewa/Khalti/Fonepay IDs). Settings are public, so never store secrets here.")],
  analytics: ["Analytics", async view => {
    const rows = await api("page_views", { query: "&limit=5000&since=" + new Date(Date.now() - 14 * 864e5).toISOString() });
    const per = days(14).map(d => [d, rows.filter(r => r.created_at.slice(0, 10) === d).length]), max = Math.max(1, ...per.map(p => p[1]));
    const top = Object.entries(rows.reduce((a, r) => (a[r.path] = (a[r.path] || 0) + 1, a), {})).sort((a, b) => b[1] - a[1]).slice(0, 10);
    const bars = h("div", { class: "bars", role: "img", "aria-label": "Page views per day, last 14 days" }, per.map(([d, n]) => { const b = h("div", { title: `${d}: ${n}` }, h("span", {}, d.slice(8))); b.style.height = (n / max * 100) + "%"; return b; }));
    view.append(h("p", { class: "note" }, `${rows.length} page views in the last 14 days (UTC dates). No cookies or personal data are stored; visitors with Do Not Track are not counted.`), bars, h("h2", {}, "Top pages"), table(["Page", "Views"], top, ([p, n]) => h("tr", {}, h("td", {}, p), h("td", {}, n))));
  }],
  activity: ["Activity", async view => view.append(table(["When", "Action", "Detail"], await api("activity_logs", { query: "&limit=200" }), r => h("tr", {}, h("td", {}, date(r.created_at)), h("td", {}, r.action), h("td", { class: "wrap" }, r.detail || ""))))],
  account: ["Account & security", async view => {
    const f = h("form", { class: "panelform", onsubmit: guard(async e => {
      e.preventDefault();
      const d = Object.fromEntries(new FormData(f));
      const r = await fetch("/api/auth?action=password", { method: "POST", headers: { "Content-Type": "application/json", "X-Requested-With": "fetch" }, body: JSON.stringify({ current: d.current, password: d.password }) });
      const j = await r.json(); if (!r.ok) throw new Error(j.error); f.reset(); toast("Password changed");
    }) }, h("label", {}, "Current password", h("input", { type: "password", name: "current", autocomplete: "current-password", required: true })), h("label", {}, "New password (12+ characters)", h("input", { type: "password", name: "password", minlength: 12, autocomplete: "new-password", required: true })), h("button", { class: "btn" }, "Change password"));
    view.append(h("p", { class: "note" }, "Sessions are stored in secure, HTTP-only cookies. Logging out ends the session on the server."), f);
  }],
};

// ---- V4: clients, projects, payments, deliveries ----
const money = n => "NPR " + Number(n || 0).toLocaleString("en-IN");
const patch = (t, id, body) => api(t, { method: "PATCH", query: "&id=" + id, body });
const sel = (name, rows, v, l) => h("select", { name, required: true }, h("option", { value: "" }, "Choose…"), rows.map(r => h("option", { value: r[v] }, l(r))));
const plain = (name, list) => h("select", { name, required: true }, list.map(x => h("option", { value: x }, x)));
function addForm(t, fields, btn) {
  const f = h("form", { class: "panelform", onsubmit: guard(async e => {
    e.preventDefault(); const body = {};
    fields.forEach(([n, , k]) => { const v = f.elements[n].value; if (v !== "") body[n] = k === "number" ? Number(v) : v; });
    await api(t, { method: "POST", body }); toast("Saved"); route();
  }) }, fields.map(([n, l, k]) => h("label", {}, l, k instanceof Node ? k : h("input", { name: n, type: k || "text", required: !l.includes("(optional)"), step: k === "number" ? "0.01" : null, min: k === "number" ? "0" : null, maxlength: 200 }))), h("button", { class: "btn" }, btn));
  return f;
}
const stat = (l, v) => h("div", { class: "stat" }, h("b", {}, v), l);
const sum = (rows, f) => rows.reduce((n, r) => n + Number(f(r)), 0);
const verified = pays => pays.filter(x => x.status === "verified");

async function uploadZip(projectId, file, max) {
  if (!file || !/\.zip$/i.test(file.name)) throw new Error("Choose a .zip file.");
  if (file.size > 50 * 1024 * 1024) throw new Error("ZIP files are limited to 50 MB on the free storage plan.");
  const b = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  if (!(b[0] === 0x50 && b[1] === 0x4b && b[2] === 3 && b[3] === 4)) throw new Error("That file is not a valid ZIP archive.");
  const { url, key, token } = await api("uploadtoken");
  const path = `${projectId}/${Date.now()}-${file.name.toLowerCase().replace(/\.zip$/, "").replace(/[^a-z0-9]+/g, "-").slice(0, 40)}.zip`;
  const r = await fetch(`${url}/storage/v1/object/deliveries/${path}`, { method: "POST", headers: { apikey: key, Authorization: "Bearer " + token, "Content-Type": "application/zip", "x-upsert": "false" }, body: file });
  if (!r.ok) throw new Error("Upload to private storage failed.");
  await api("deliveries", { method: "POST", body: { project_id: Number(projectId), file_path: path, file_name: file.name, size: file.size, max_downloads: Number(max) || 5 } });
}

Object.assign(PANELS, {
  overview: ["Overview", async view => {
    const [cs, ps, pays, ds, subs, views] = await Promise.all(["clients", "projects", "payments", "deliveries", "submissions", "page_views"].map(t => api(t, { query: "&limit=1000" })));
    const live = ps.filter(p => p.status !== "cancelled"), v = verified(pays), quoted = sum(live, p => p.agreed_price);
    const locked = ds.filter(d => !d.revoked && !d.override && sum(v.filter(x => x.project_id === d.project_id), x => x.amount) < Number(ps.find(p => p.id === d.project_id)?.agreed_price || 0)).length;
    view.append(h("div", { class: "stats" },
      stat("Clients", cs.filter(c => c.status === "active").length), stat("New inquiries", subs.filter(s => s.status === "new").length),
      stat("Active projects", ps.filter(p => ["approved", "in_progress", "review"].includes(p.status)).length), stat("Completed projects", ps.filter(p => p.status === "completed").length),
      stat("Payments to verify", pays.filter(x => ["submitted", "under_verification"].includes(x.status)).length), stat("Verified revenue", money(sum(v, x => x.amount))),
      stat("Outstanding balance", money(Math.max(0, quoted - sum(v, x => x.amount)))), stat("Deliveries locked (unpaid)", locked), stat("Page views loaded", views.length)),
      h("p", { class: "note" }, "Revenue counts verified payments only; submitted and rejected payments are excluded. Outstanding = agreed prices of non-cancelled projects minus verified payments."),
      h("h2", {}, "Latest payments"), table(["Received", "Method", "Reference", "Amount", "Status"], pays.slice(0, 6), r => h("tr", {}, h("td", {}, date(r.created_at)), h("td", {}, r.method), h("td", {}, r.reference), h("td", {}, money(r.amount)), h("td", {}, r.status))));
  }],
  clients: ["Clients", async view => {
    const [cs, ps, pays] = await Promise.all([api("clients"), api("projects"), api("payments")]);
    const mine = c => ps.filter(p => p.client_id === c.id && p.status !== "cancelled");
    view.append(h("p", { class: "note" }, "Add a client here first. They can then register at /client/ with the same email and see only their own projects."), addForm("clients", [["name", "Full name"], ["email", "Email", "email"], ["phone", "Phone (optional)"], ["company", "Company (optional)"]], "Add client"), h("h2", {}, "All clients"),
      table(["Client", "Email", "Projects", "Quoted", "Paid (verified)", "Outstanding", "Status", ""], cs, c => {
        const m = mine(c), q = sum(m, p => p.agreed_price), paid = sum(verified(pays).filter(x => m.some(p => p.id === x.project_id)), x => x.amount);
        return h("tr", {}, h("td", {}, c.name + (c.company ? " · " + c.company : "")), h("td", { class: "wrap" }, c.email), h("td", {}, m.length), h("td", {}, money(q)), h("td", {}, money(paid)), h("td", {}, money(q - paid)), h("td", {}, c.status),
          h("td", { class: "act" }, h("button", { class: "btn ghost sm", onclick: guard(async () => { await patch("clients", c.id, { status: c.status === "active" ? "archived" : "active" }); route(); }) }, c.status === "active" ? "Archive" : "Restore")));
      }));
  }],
  projects: ["Projects", async view => {
    const [cs, ps, pays] = await Promise.all([api("clients"), api("projects"), api("payments")]);
    const name = id => cs.find(c => c.id === id)?.name || "?", STATUSES = ["new", "reviewing", "quoted", "approved", "in_progress", "review", "completed", "cancelled"];
    view.append(addForm("projects", [["client_id", "Client", sel("client_id", cs.filter(c => c.status === "active"), "id", c => c.name)], ["title", "Project title"], ["category", "Category (optional)"], ["agreed_price", "Agreed price (NPR)", "number"], ["due_date", "Expected completion (optional)", "date"], ["description", "Description (optional)"]], "Create project"), h("h2", {}, "All projects"),
      table(["Project", "Client", "Price", "Paid (verified)", "Balance", "Due", "Status"], ps, p => {
        const paid = sum(verified(pays).filter(x => x.project_id === p.id), x => x.amount);
        return h("tr", {}, h("td", {}, "#" + p.id + " " + p.title), h("td", {}, name(p.client_id)), h("td", {}, money(p.agreed_price)), h("td", {}, money(paid)), h("td", {}, money(Number(p.agreed_price) - paid)), h("td", {}, p.due_date || "-"),
          h("td", {}, h("select", { "aria-label": "Project status", onchange: guard(async e => { await patch("projects", p.id, { status: e.target.value }); toast("Status updated"); }) }, STATUSES.map(s => h("option", { selected: s === p.status }, s)))));
      }));
  }],
  payments: ["Payments", async view => {
    const [ps, pays] = await Promise.all([api("projects"), api("payments")]);
    const title = id => { const p = ps.find(x => x.id === id); return p ? "#" + p.id + " " + p.title : id; };
    const act = (r, status, label) => h("button", { class: "btn ghost sm", onclick: guard(async () => {
      const note = prompt(label + " — add a note (optional). Check the real eSewa/Khalti/Fonepay/bank record first.", "");
      if (note === null) return; await patch("payments", r.id, { status, note: note || undefined }); toast("Payment " + status); route();
    }) }, label);
    view.append(h("p", { class: "note" }, "Never verify from a screenshot alone: compare the reference and amount with your actual merchant or bank record. Only verified payments count as revenue and unlock downloads."),
      h("h2", {}, "Record a payment you received"), addForm("payments", [["project_id", "Project", sel("project_id", ps, "id", p => "#" + p.id + " " + p.title)], ["amount", "Amount (NPR)", "number"], ["method", "Method", plain("method", ["bank", "esewa", "khalti", "fonepay"])], ["reference", "Transaction reference"], ["paid_on", "Payment date (optional)", "date"], ["status", "Status", plain("status", ["verified", "submitted", "under_verification"])]], "Record payment"),
      h("h2", {}, "All payments"), table(["Received", "Project", "Method", "Reference", "Amount", "Status", "Note", ""], pays, r => h("tr", {}, h("td", {}, date(r.created_at)), h("td", {}, title(r.project_id)), h("td", {}, r.method), h("td", { class: "wrap" }, r.reference), h("td", {}, money(r.amount)), h("td", {}, r.status), h("td", { class: "wrap" }, r.note || ""),
        h("td", { class: "act" }, r.status === "verified" ? h("button", { class: "btn danger sm", onclick: guard(async () => { if (confirm("Mark as refunded? It will stop counting as revenue.")) { await patch("payments", r.id, { status: "refunded" }); route(); } }) }, "Refund") : [act(r, "verified", "Verify"), " ", act(r, "under_verification", "Reviewing"), " ", act(r, "rejected", "Reject")]))));
  }],
  deliveries: ["Deliveries", async view => {
    const [ps, ds, logs, pays] = await Promise.all([api("projects"), api("deliveries"), api("download_logs", { query: "&limit=1000" }), api("payments")]);
    const proj = id => ps.find(p => p.id === id), file = h("input", { type: "file", accept: ".zip,application/zip", required: true }), max = h("input", { type: "number", min: 1, max: 100, value: 5 }), pick = sel("project_id", ps, "id", p => "#" + p.id + " " + p.title), go = h("button", { class: "btn" }, "Upload package");
    const up = h("form", { class: "panelform", onsubmit: guard(async e => { e.preventDefault(); go.disabled = true; go.textContent = "Uploading…"; try { await uploadZip(pick.value, file.files[0], max.value); toast("Package uploaded"); route(); } finally { go.disabled = false; go.textContent = "Upload package"; } }) }, h("label", {}, "Project", pick), h("label", {}, "Website package (.zip, up to 50 MB)", file), h("label", {}, "Download limit", max), go);
    const state = d => { const p = proj(d.project_id), paid = sum(verified(pays).filter(x => x.project_id === d.project_id), x => x.amount); return d.revoked ? "Revoked" : d.expires_at && new Date(d.expires_at) < new Date() ? "Expired" : d.override ? "Unlocked (manual override)" : paid >= Number(p?.agreed_price || 0) ? "Unlocked (paid)" : "Locked: " + money(Number(p?.agreed_price || 0) - paid) + " unpaid"; };
    view.append(h("p", { class: "note" }, "Packages are stored in a private bucket. Clients can download only after verified payments cover the agreed price, or after you override. Every override is logged."), up, h("h2", {}, "Packages"),
      table(["Project", "File", "Access", "Downloads", ""], ds, d => h("tr", {}, h("td", {}, "#" + d.project_id + " " + (proj(d.project_id)?.title || "")), h("td", { class: "wrap" }, d.file_name), h("td", {}, state(d)), h("td", {}, logs.filter(l => l.delivery_id === d.id).length + " / " + d.max_downloads),
        h("td", { class: "act" }, h("button", { class: "btn ghost sm", onclick: guard(async () => { await patch("deliveries", d.id, { revoked: !d.revoked }); route(); }) }, d.revoked ? "Restore" : "Revoke"), " ",
          d.override ? h("button", { class: "btn ghost sm", onclick: guard(async () => { await patch("deliveries", d.id, { override: false }); route(); }) }, "End override") : h("button", { class: "btn danger sm", onclick: guard(async () => { if (confirm("Unlock this package without full verified payment? This is logged.")) { await patch("deliveries", d.id, { override: true }); route(); } }) }, "Override")))));
  }],
});
const ORDER = ["overview", "clients", "projects", "payments", "deliveries", "messages", "feedback", "content", "seo", "media", "analytics", "activity", "settings", "account"];
for (const k of Object.keys(PANELS)) if (!ORDER.includes(k)) ORDER.push(k);
const sorted = Object.fromEntries(ORDER.filter(k => PANELS[k]).map(k => [k, PANELS[k]]));
for (const k of Object.keys(PANELS)) delete PANELS[k]; Object.assign(PANELS, sorted);
PANELS.messages[0] = "Inquiries"; PANELS.seo[0] = "Pages & SEO";
let emailShown = "";
async function route() {
  const key = PANELS[location.hash.slice(1)] ? location.hash.slice(1) : "overview", view = $("#view");
  document.querySelectorAll("#nav a").forEach(a => a.toggleAttribute("aria-current", a.hash === "#" + key));
  $("#side").classList.remove("open"); $("#search").value = ""; view.replaceChildren(h("h1", {}, PANELS[key][0]));
  try { await PANELS[key][1](view); } catch (e) { toast(e.message, true); }
  view.focus({ preventScroll: true });
}
async function badge() {
  try { const n = (await api("submissions")).filter(s => s.status === "new").length; $("#badge").hidden = !n; $("#badge").textContent = n; } catch {}
}
$("#nav").append(...Object.entries(PANELS).map(([k, [l]]) => h("a", { href: "#" + k }, l)));
$("#menu").addEventListener("click", () => $("#side").classList.toggle("open"));
$("#bell").addEventListener("click", () => { location.hash = "messages"; });
$("#search").addEventListener("input", e => { const q = e.target.value.toLowerCase(); document.querySelectorAll("#view tbody tr, #view .media figure").forEach(r => r.hidden = !r.textContent.toLowerCase().includes(q)); });
$("#logout").addEventListener("click", async () => { await fetch("/api/auth?action=logout", { method: "POST", headers: { "X-Requested-With": "fetch", "Content-Type": "application/json" }, body: "{}" }); location.href = "../"; });
addEventListener("hashchange", route);
fetch("/api/auth?action=session").then(async r => { if (!r.ok) { location.href = "../"; return; } $("#who").textContent = (await r.json()).email; route(); badge(); });
