const copy = document.getElementById("copy");
if (copy) copy.addEventListener("click", async () => {
  try { await navigator.clipboard.writeText(copy.dataset.email); copy.textContent = "Email copied"; }
  catch { copy.textContent = copy.dataset.email; }
});
const filters = document.querySelectorAll("[data-filter]");
filters.forEach(button => button.addEventListener("click", () => {
  filters.forEach(b => b.setAttribute("aria-pressed", b === button));
  document.querySelectorAll("[data-category]").forEach(card => {
    card.hidden = button.dataset.filter !== "All" && card.dataset.category !== button.dataset.filter;
  });
}));
if ("IntersectionObserver" in window && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
  const observer = new IntersectionObserver(entries => entries.forEach(entry => {
    if (entry.isIntersecting) { entry.target.classList.add("seen"); observer.unobserve(entry.target); }
  }));
  document.querySelectorAll(".band h2, .featured article, .plans, .why, .timeline, .pc").forEach(el => { el.classList.add("reveal"); observer.observe(el); });
}
