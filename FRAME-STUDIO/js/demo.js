const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const menu = $("#dmenu"), nav = $("#dnav");
menu.addEventListener("click", () => menu.setAttribute("aria-expanded", nav.classList.toggle("open")));
nav.addEventListener("click", e => { if (e.target.closest("a")) { nav.classList.remove("open"); menu.setAttribute("aria-expanded", false); } });

if ("IntersectionObserver" in window) {
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add("in2"); io.unobserve(e.target); } }), { threshold: 0.08 });
  $$(".rv").forEach(el => io.observe(el));
} else $$(".rv").forEach(el => el.classList.add("in2"));

function filter(tab) { // tab buttons filter [data-cat] items in the same section; "All" shows everything
  const box = tab.closest(".tabs").parentElement;
  $$("[data-tab]", box).forEach(t => t.setAttribute("aria-pressed", t === tab));
  $$("[data-cat]", box).forEach(i => i.hidden = tab.dataset.tab !== "All" && i.dataset.cat !== tab.dataset.tab);
  box.dispatchEvent(new Event("refilter", { bubbles: true }));
}
$$(".tabs").forEach(t => t.addEventListener("click", e => { const b = e.target.closest("[data-tab]"); if (b) filter(b); }));

const today = new Date().toISOString().slice(0, 10);
$$("input[type=date]").forEach(d => d.min = today);
$$("form[data-form]").forEach(f => f.addEventListener("submit", e => {
  e.preventDefault();
  const out = $(".status", f);
  if (!f.checkValidity()) { f.reportValidity(); out.className = "status err"; out.textContent = "Please complete every field correctly."; return; }
  out.className = "status";
  out.textContent = f.dataset.ok.replace(/\{(\w+)\}/g, (m, k) => f.elements[k]?.value || "");
}));

$$(".compare input").forEach(r => r.addEventListener("input", () => r.parentElement.style.setProperty("--pos", r.value + "%")));
$$("[data-scroll]").forEach(b => b.addEventListener("click", () => { const rail = $(".rail", b.parentElement); rail.scrollBy({ left: b.dataset.scroll * rail.clientWidth * 0.8, behavior: "smooth" }); }));

const dlg = $("#dlg");
const FILMS = [["Nightfall", "Thriller", "A night-shift translator hears a message meant for someone else."], ["The Last Ferry", "Drama", "Strangers share the final crossing of the night."], ["Salt & Static", "Thriller", "A radio operator hears a voice that should not exist."], ["Paper Moons", "Fantasy", "A child folds a world that begins to fold back."], ["Hollow Road", "Mystery", "A detour leads to a town missing from every map."], ["Quiet Engines", "Sci-fi", "A ship's last engineer listens for a sound she cannot place."]];
$$("[data-film]").forEach(b => b.addEventListener("click", () => {
  const [t, g, d] = FILMS[b.dataset.film], mk = (tag, txt) => Object.assign(document.createElement(tag), { textContent: txt });
  const dl = document.createElement("dl");
  [["Genre", g], ["Director", "To be announced"], ["Cast", "To be announced"], ["Release", "Date to be announced"]].forEach(([k, v]) => dl.append(mk("dt", k), mk("dd", v)));
  const close = Object.assign(mk("button", "Close"), { className: "btn ghost sm" }); close.onclick = () => dlg.close();
  dlg.replaceChildren(mk("h2", t), mk("p", d), dl, mk("p", "Concept title: this film does not exist."), close); dlg.showModal();
}));

const cartEl = $("#cart");
if (cartEl) {
  const cart = {}, rs = n => "Rs " + n.toLocaleString("en-IN"), P = {};
  $$(".prod").forEach(p => P[p.dataset.id] = { name: p.dataset.name, price: +p.dataset.price, desc: p.dataset.desc, img: $("img", p).src });
  function draw() {
    const ids = Object.keys(cart), list = $("#items");
    list.replaceChildren(...ids.map(id => {
      const li = document.createElement("li"), q = document.createElement("div"); q.className = "q";
      const minus = Object.assign(document.createElement("button"), { textContent: "−", ariaLabel: "Fewer " + P[id].name }), plus = Object.assign(document.createElement("button"), { textContent: "+", ariaLabel: "More " + P[id].name });
      minus.onclick = () => { if (--cart[id] <= 0) delete cart[id]; draw(); }; plus.onclick = () => { cart[id]++; draw(); };
      q.append(minus, Object.assign(document.createElement("span"), { textContent: cart[id] }), plus);
      li.append(Object.assign(document.createElement("span"), { textContent: P[id].name }), Object.assign(document.createElement("b"), { textContent: rs(P[id].price * cart[id]) }), q);
      return li;
    }));
    if (!ids.length) list.append(Object.assign(document.createElement("li"), { textContent: "Your basket is empty." }));
    $("#count").textContent = ids.reduce((n, i) => n + cart[i], 0);
    $("#total").textContent = rs(ids.reduce((n, i) => n + P[i].price * cart[i], 0));
  }
  const add = id => { cart[id] = (cart[id] || 0) + 1; draw(); cartEl.hidden = false; };
  $$(".prod").forEach(p => {
    $("[data-add]", p).onclick = () => add(p.dataset.id);
    const h = $("[data-wish]", p); h.onclick = () => { const on = h.getAttribute("aria-pressed") !== "true"; h.setAttribute("aria-pressed", on); h.textContent = on ? "♥" : "♡"; };
    $("[data-view]", p).onclick = () => {
      const d = P[p.dataset.id], mk = (t, x) => Object.assign(document.createElement(t), { textContent: x });
      const im = Object.assign(document.createElement("img"), { src: d.img, alt: d.name }), a = Object.assign(mk("button", "Add to basket"), { className: "btn" }), c = Object.assign(mk("button", "Close"), { className: "btn ghost" });
      a.onclick = () => { add(p.dataset.id); dlg.close(); }; c.onclick = () => dlg.close();
      dlg.replaceChildren(im, mk("h2", d.name), mk("p", d.desc), mk("p", rs(d.price)), a, c); dlg.showModal();
    };
  });
  const shop = $("#shop .in"), search = $("#q");
  function apply() { // combine search text with the category tab
    const q = search.value.trim().toLowerCase(), cat = $("[data-tab][aria-pressed=true]", shop).dataset.tab; let n = 0;
    $$(".prod", shop).forEach(p => { const show = (cat === "All" || p.dataset.cat === cat) && (p.dataset.name + " " + p.dataset.desc).toLowerCase().includes(q); p.hidden = !show; n += show; });
    $(".none", shop).hidden = n > 0;
  }
  search.addEventListener("input", apply); shop.addEventListener("refilter", apply);
  $$("[data-pick]").forEach(a => a.addEventListener("click", () => filter($(`[data-tab="${a.dataset.pick}"]`))));
  $("#opencart").onclick = () => { cartEl.hidden = !cartEl.hidden; }; $("#closecart").onclick = () => { cartEl.hidden = true; };
  $("#checkout").onclick = () => {
    const mk = (t, x) => Object.assign(document.createElement(t), { textContent: x }), c = Object.assign(mk("button", "Close"), { className: "btn" }); c.onclick = () => dlg.close();
    dlg.replaceChildren(mk("h2", "Demo checkout"), mk("p", Object.keys(cart).length ? "This is a demonstration. No payment is taken and no order is placed." : "Add a product first."), c); dlg.showModal();
  };
  cartEl.hidden = true; draw();
}
