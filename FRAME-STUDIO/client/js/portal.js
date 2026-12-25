const $ = s => document.querySelector(s);
const h = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) { if (k === "class") e.className = v; else if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else if (v != null && v !== false) e.setAttribute(k, v === true ? "" : v); }
  e.append(...kids.flat().filter(x => x != null)); return e;
};
const money = n => "NPR " + Number(n || 0).toLocaleString("en-IN");
const call = async (action, { method = "GET", body } = {}) => {
  const r = await fetch("../api/client?action=" + action, { method, headers: { "Content-Type": "application/json", "X-Requested-With": "fetch" }, body: body && JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.error || "Request failed."), { status: r.status });
  return d;
};
const forms = { login: $("#login"), signup: $("#signup") };
document.querySelectorAll("[data-show]").forEach(b => b.addEventListener("click", () => Object.values(forms).forEach(f => f.hidden = f.id !== b.dataset.show)));
function handle(form, run) {
  form.addEventListener("submit", async e => {
    e.preventDefault(); const btn = form.querySelector(".btn"), out = form.querySelector(".msg"), label = btn.textContent;
    btn.disabled = true; btn.textContent = "Please wait…"; out.className = "msg"; out.textContent = "";
    try { await run(Object.fromEntries(new FormData(form)), out); } catch (err) { out.className = "msg err"; out.textContent = err.message; } finally { btn.disabled = false; btn.textContent = label; }
  });
}
handle(forms.login, async d => { await call("login", { method: "POST", body: { ...d, remember: !!d.remember } }); load(); });
handle(forms.signup, async (d, out) => { await call("signup", { method: "POST", body: d }); out.textContent = "Check your email to confirm your address, then sign in."; });
$("#out").addEventListener("click", async () => { await call("logout", { method: "POST", body: {} }).catch(() => {}); location.reload(); });

async function load() {
  let data;
  try { data = await call("me"); } catch { return; }
  $("#auth").hidden = true; $("#out").hidden = false; const app = $("#app"); app.hidden = false;
  if (!data.client) { app.replaceChildren(h("div", { class: "card", style: "width:auto" }, h("h1", {}, "Almost there"), h("p", {}, `We could not find a client record for ${data.email}. Please contact FRAME STUDIO and ask them to add this email address.`))); return; }
  const toast = (t, err) => { const x = h("div", { class: "toast" + (err ? " err" : ""), role: "status" }, t); document.body.append(x); setTimeout(() => x.remove(), 4000); };
  app.replaceChildren(...[h("h1", {}, "Hello, " + data.client.name), h("p", { class: "note" }, "You can only see your own projects, payments and files."),
    data.projects.length ? data.projects.map(p => {
      const bal = Math.max(0, Number(p.agreed_price) - p.paid);
      const form = h("form", { class: "panelform", onsubmit: async e => {
        e.preventDefault(); const f = Object.fromEntries(new FormData(form)); const btn = form.querySelector("button"); btn.disabled = true;
        try { await call("pay", { method: "POST", body: { project_id: p.id, method: f.method, reference: f.reference, amount: Number(f.amount), paid_on: f.paid_on } }); toast("Payment submitted. It will count once FRAME STUDIO verifies it."); load(); }
        catch (err) { toast(err.message, true); btn.disabled = false; }
      } }, h("label", {}, "Method", h("select", { name: "method" }, [["esewa", "eSewa"], ["khalti", "Khalti"], ["fonepay", "Fonepay"], ["bank", "Bank transfer"]].map(([v, l]) => h("option", { value: v }, l)))),
        h("label", {}, "Transaction reference", h("input", { name: "reference", required: true, minlength: 3, maxlength: 80 })), h("label", {}, "Amount (NPR)", h("input", { name: "amount", type: "number", min: "1", step: "0.01", required: true })), h("label", {}, "Payment date", h("input", { name: "paid_on", type: "date" })), h("button", { class: "btn" }, "Submit payment"));
      return h("section", { class: "card", style: "width:auto;margin-bottom:1.5rem" }, h("h2", { style: "margin-top:0" }, p.title), h("p", {}, `Status: ${p.status.replace("_", " ")} · Agreed: ${money(p.agreed_price)} · Verified paid: ${money(p.paid)} · Balance: ${money(bal)}`),
        p.payments.length ? h("div", { class: "tw" }, h("table", {}, h("thead", {}, h("tr", {}, ["Date", "Method", "Reference", "Amount", "Status", "Note"].map(x => h("th", {}, x)))), h("tbody", {}, p.payments.map(x => h("tr", {}, h("td", {}, x.created_at.slice(0, 10)), h("td", {}, x.method), h("td", { class: "wrap" }, x.reference), h("td", {}, money(x.amount)), h("td", {}, x.status.replace("_", " ")), h("td", { class: "wrap" }, x.note || "")))))) : h("p", { class: "empty" }, "No payments yet."),
        bal > 0 ? [h("h3", {}, "Pay and submit your reference"), data.instructions ? h("p", { style: "white-space:pre-wrap" }, data.instructions) : null, h("p", { class: "note" }, "Pay using your own eSewa, Khalti, Fonepay or bank app, then enter the transaction reference. Submitting is a claim: it counts only after verification."), form] : h("p", { class: "msg" }, "Fully paid. Thank you."),
        h("h3", {}, "Your website files"), p.deliveries.length ? p.deliveries.map(d => h("p", {}, d.file_name + " ", d.available ? h("button", { class: "btn sm", onclick: async e => {
          e.target.disabled = true;
          try { const r = await call("download", { method: "POST", body: { id: d.id } }); location.href = r.url; } catch (err) { toast(err.message, true); } finally { e.target.disabled = false; }
        } }, "Download") : h("span", { class: "note" }, "Locked: available after your payment is verified."))) : h("p", { class: "note" }, "Your files will appear here when your website is delivered."));
    }) : h("p", { class: "empty" }, "No projects yet.")].flat());
}
load();
