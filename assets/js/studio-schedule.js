const schedule = document.getElementById("studio-schedule");
const fallback = document.getElementById("fallback-schedule");
const previous = document.getElementById("studio-schedule-prev");
const next = document.getElementById("studio-schedule-next");
const range = document.getElementById("studio-schedule-range");
const days = document.getElementById("studio-schedule-days");
const bookingUrl = "https://zarezerwuj.pl/om-shala-joga/";
const dayFormat = new Intl.DateTimeFormat("pl-PL", {
  weekday: "long", day: "numeric", month: "long", timeZone: "UTC"
});
const rangeFormat = new Intl.DateTimeFormat("pl-PL", {
  day: "numeric", month: "long", year: "numeric", timeZone: "UTC"
});
const dayMs = 86400000;
const weekMs = 7 * dayMs;

function make(tag, label, cssClass) {
  const element = document.createElement(tag);
  if (label) element.textContent = label;
  if (cssClass) element.className = cssClass;
  return element;
}

function scheduleWeeks(rows) {
  const weeks = new Map();
  for (const row of rows) {
    if (!row || typeof row.title !== "string" || typeof row.teacher !== "string" ||
        typeof row.start !== "string" || !/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(row.start) ||
        !Number.isInteger(row.minutes) || row.minutes < 1) continue;

    const day = Date.parse(row.start.slice(0, 10) + "T00:00:00Z");
    if (!Number.isFinite(day)) continue;
    const monday = day - ((new Date(day).getUTCDay() + 6) % 7) * dayMs;
    if (!weeks.has(monday)) weeks.set(monday, new Map());
    const week = weeks.get(monday);
    if (!week.has(day)) week.set(day, []);
    week.get(day).push(row);
  }
  return [...weeks.entries()];
}

const hours = Array.from({ length: 14 }, (_, index) =>
  String(index + 8).padStart(2, "0") + ":00"
);

function renderDay(day, entries) {
  const card = make("section", "", "studio-schedule-day");
  card.append(make("h4", dayFormat.format(day)));
  if (!entries.length) card.append(make("p", "Bez zajęć", "studio-schedule-empty"));
  const slots = new Map();
  for (const entry of entries) {
    const link = make("a", "", "studio-schedule-class");
    link.href = bookingUrl;
    link.setAttribute("aria-label", `Zapisz się na ${entry.title}, ${dayFormat.format(day)}, ${entry.start.slice(11, 16)}`);
    link.append(make("span", entry.start.slice(11, 16), "studio-schedule-time"));
    const details = make("span", "", "studio-schedule-details");
    details.append(make("strong", entry.title), make("small", `${entry.teacher} · ${entry.minutes} min`));
    const arrow = make("span", "›", "studio-schedule-arrow");
    arrow.setAttribute("aria-hidden", "true");
    link.append(details, arrow);
    const hour = Number(entry.start.slice(11, 13));
    const row = Math.max(0, Math.min(hours.length - 1, hour - 8)) + 2;
    if (!slots.has(row)) {
      const slot = make("div", "", "studio-schedule-hour");
      slot.style.setProperty("--time-row", row);
      slots.set(row, slot);
      card.append(slot);
    }
    slots.get(row).append(link);
  }
  return card;
}

async function loadSchedule() {
  const response = await fetch("https://om-shala-grafik.kamilland123.workers.dev/public/terminy", {
    credentials: "omit"
  });
  if (!response.ok) return;
  const { rows } = await response.json();
  if (!Array.isArray(rows)) return;
  const weeks = scheduleWeeks(rows);
  if (!weeks.length) return;

  let current = 0;
  function showWeek() {
    const [monday, entries] = weeks[current];
    range.textContent = rangeFormat.formatRange(monday, monday + weekMs - dayMs);
    const clock = make("div", "", "studio-schedule-clock");
    clock.append(make("span", "Godzina"));
    for (const hour of hours) clock.append(make("span", hour));
    days.style.setProperty("--schedule-rows", hours.length + 1);
    days.replaceChildren(clock, ...Array.from({ length: 7 }, (_, index) => {
      const day = monday + index * dayMs;
      return renderDay(day, entries.get(day) ?? []);
    }));
    previous.disabled = current === 0;
    next.disabled = current === weeks.length - 1;
  }
  previous.addEventListener("click", () => {
    if (current > 0) { current--; showWeek(); }
  });
  next.addEventListener("click", () => {
    if (current < weeks.length - 1) { current++; showWeek(); }
  });
  showWeek();
  document.getElementById("studio-schedule-caption").textContent = "Najbliższe zajęcia";
  document.getElementById("studio-schedule-legend").hidden = true;
  schedule.hidden = false;
  fallback.hidden = true;
}

loadSchedule().catch(() => {
  // Gdy terminy są niedostępne, pozostaje tygodniowy plan i link do zapisów.
});
