// Applies owner-managed content to the public site and counts page views.
(() => {
  if (!/^https?:$/.test(location.protocol)) return; // opened from disk: nothing to load
  const page = location.pathname.replace(/^\/|\.html$|\/$/g, "") || "index";
  fetch("/api/public").then(r => r.ok ? r.json() : null).then(d => {
    if (!d) return;
    document.querySelectorAll("[data-content]").forEach(el => { const v = d.content[el.dataset.content]; if (v) el.textContent = v; });
    const s = d.seo[page];
    if (s) {
      if (s.title) document.title = s.title;
      if (s.description) { let m = document.querySelector('meta[name="description"]'); if (!m) { m = document.createElement("meta"); m.name = "description"; document.head.append(m); } m.content = s.description; }
      if (s.noindex) { const m = document.createElement("meta"); m.name = "robots"; m.content = "noindex"; document.head.append(m); }
    }
    if (d.settings.announcement_text) {
      const b = document.createElement("div");
      b.setAttribute("role", "status");
      b.textContent = d.settings.announcement_text;
      b.style.cssText = "background:#BDE8D5;color:#20212A;text-align:center;padding:.5rem 1rem;font:600 .9rem Inter,sans-serif;position:relative;z-index:11";
      document.body.prepend(b);
    }
  }).catch(() => {});
  if (navigator.doNotTrack !== "1") fetch("/api/public?action=track", { method: "POST", headers: { "Content-Type": "application/json", "X-Requested-With": "fetch" }, body: JSON.stringify({ path: location.pathname }), keepalive: true }).catch(() => {});
})();
