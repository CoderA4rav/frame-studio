// Transactional email through Resend. A failed or unconfigured email never blocks the operation that triggered it.
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
async function mail(to, subject, lines) {
  const key = process.env.RESEND_API_KEY, from = process.env.EMAIL_FROM;
  if (!key || !from || !to) return "not_configured";
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto"><h2 style="letter-spacing:3px">FRAME STUDIO</h2>${lines.map(l => `<p>${esc(l)}</p>`).join("")}</div>`;
  try {
    const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify({ from, to, subject, html }) });
    return r.ok ? "sent" : "failed";
  } catch { return "failed"; }
}
module.exports = { mail };
