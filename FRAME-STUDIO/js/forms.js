// Forms save to the site's own database through /api/public. Formspree is optional, for email alerts.
// To also get Formspree emails, paste your endpoint here, e.g. "https://formspree.io/f/abcdwxyz"
const FORMSPREE_ENDPOINT = "https://formspree.io/f/YOUR_FORM_ID";
const formspreeOn = /^https:\/\/formspree\.io\/f\/(?!YOUR_FORM_ID)\w+$/.test(FORMSPREE_ENDPOINT);

document.querySelectorAll("form[data-form]").forEach(form => {
  let lastSent = "";
  const trap = Object.assign(document.createElement("input"), { name: "_gotcha", tabIndex: -1, autocomplete: "off", ariaHidden: "true" });
  trap.style.cssText = "position:absolute;left:-9999px";
  form.append(trap);

  form.addEventListener("submit", async event => {
    event.preventDefault();
    const button = form.querySelector("button"), out = form.querySelector(".status");
    const show = (text, error) => { out.textContent = text; out.className = error ? "status error" : "status"; };
    if (button.disabled) return;
    const blank = [...form.querySelectorAll("[required]")].find(el => !el.value.trim());
    if (blank) { blank.focus(); return show("Please fill in every required field.", true); }

    const data = Object.fromEntries(new FormData(form));
    const snapshot = JSON.stringify(data);
    if (snapshot === lastSent) return show("You have already sent this.");
    const type = form.dataset.form, reference = "FS-" + Date.now().toString(36).toUpperCase();
    const { name, email, _gotcha, ...rest } = data;
    if (type === "request") rest.reference_number = reference;
    const record = { kind: type, name, email, _gotcha, payload: rest,
      subject: type === "request" ? (rest.website_type || "Website") + " website request" : type === "feedback" ? "Feedback" + (rest.rating ? ": " + rest.rating : "") : rest.subject || "",
      message: rest.message || rest.description || "" };

    const label = button.textContent;
    button.disabled = true; button.textContent = "Sending…"; show("");
    const saved = await fetch("/api/public?action=submit", { method: "POST", headers: { "Content-Type": "application/json", "X-Requested-With": "fetch" }, body: JSON.stringify(record) }).then(r => r.ok, () => false);
    const emailed = formspreeOn ? await fetch(FORMSPREE_ENDPOINT, { method: "POST", headers: { Accept: "application/json" }, body: (() => { const f = new FormData(form); f.append("_subject", "New FRAME STUDIO Website Inquiry"); f.append("form_type", type); if (type === "request") f.append("reference_number", reference); return f; })() }).then(r => r.ok, () => false) : false;
    button.disabled = false; button.textContent = label;
    if (saved || emailed) {
      lastSent = snapshot; form.reset();
      show("Thank you. Your submission was received." + (type === "request" ? " Reference: " + reference : ""));
    } else {
      show("We could not confirm your submission. Please try again or email statesus884@gmail.com.", true);
    }
  });
});
