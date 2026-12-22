(() => {
  const head = document.querySelector(".om-head");
  const menu = head.querySelector(".om-nav");
  const toggle = head.querySelector(".om-toggle");
  const studio = menu.querySelector("details");
  const show = (open) => {
    menu.classList.toggle("open", open);
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "Zamknij menu" : "Otwórz menu");
    toggle.textContent = open ? "×" : "☰";
  };
  toggle.onclick = () => show(!menu.classList.contains("open"));
  document.addEventListener("click", (event) => {
    if (!studio.contains(event.target) || event.target.closest("a"))
      studio.open = false;
    if (!head.contains(event.target) || event.target.closest("a")) show(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (studio.open) {
      studio.open = false;
      studio.querySelector("summary").focus();
    }
    if (menu.classList.contains("open")) {
      show(false);
      toggle.focus();
    }
  });
})();
