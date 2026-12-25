const forms = Object.fromEntries([...document.forms].map(f => [f.id, f]));
const show = id => Object.values(forms).forEach(f => f.hidden = f.id !== id);
const post = (action, body) => fetch("/api/auth?action=" + action, { method: "POST", headers: { "Content-Type": "application/json", "X-Requested-With": "fetch" }, body: JSON.stringify(body) });

document.querySelectorAll("[data-show]").forEach(b => b.addEventListener("click", () => show(b.dataset.show)));
document.querySelectorAll("[data-toggle]").forEach(b => b.addEventListener("click", () => {
  const input = b.previousElementSibling, hide = input.type === "text";
  input.type = hide ? "password" : "text";
  b.textContent = hide ? "Show" : "Hide";
}));

function handle(form, run) {
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const btn = form.querySelector(".btn"), out = form.querySelector(".msg"), label = btn.textContent;
    btn.disabled = true; btn.textContent = "Please wait…"; out.textContent = ""; out.className = "msg";
    try { await run(Object.fromEntries(new FormData(form)), out); }
    catch (err) { out.className = "msg err"; out.textContent = err.message || "Could not reach the server. Try again."; }
    finally { btn.disabled = false; btn.textContent = label; }
  });
}
async function ok(r) { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || "Request failed."); return d; }

handle(forms.login, async d => { await ok(await post("login", { ...d, remember: !!d.remember })); location.href = "dashboard/"; });
handle(forms.forgot, async (d, out) => { await ok(await post("forgot", d)); out.textContent = "If that email belongs to the admin account, a reset link is on its way."; });
handle(forms.reset, async (d, out) => {
  await ok(await post("reset", { token: recoveryToken, password: d.password }));
  out.textContent = "Password changed. You can sign in now.";
  setTimeout(() => show("login"), 1500);
});

// A recovery email lands here with the token in the URL fragment.
let recoveryToken = "";
const hash = new URLSearchParams(location.hash.slice(1));
if (hash.get("type") === "recovery" && hash.get("access_token")) {
  recoveryToken = hash.get("access_token");
  history.replaceState(null, "", location.pathname);
  show("reset");
} else {
  fetch("/api/auth?action=session").then(r => { if (r.ok) location.href = "dashboard/"; });
}
