const schedule = document.getElementById("studio-schedule");
const navigation = document.getElementById("studio-schedule-nav");
const previous = document.getElementById("studio-schedule-prev");
const next = document.getElementById("studio-schedule-next");
const range = document.getElementById("studio-schedule-range");
const days = document.getElementById("studio-schedule-days");
const note = document.getElementById("studio-schedule-note");
const bookingUrl = document.querySelector(".studio-schedule-footer a").href;
const weekday = new Intl.DateTimeFormat("pl-PL", {weekday: "long", timeZone: "UTC"});
const dayFormat = new Intl.DateTimeFormat("pl-PL", {
  weekday: "long", day: "numeric", month: "long", timeZone: "UTC"
});
const rangeFormat = new Intl.DateTimeFormat("pl-PL", {
  day: "numeric", month: "long", year: "numeric", timeZone: "UTC"
});
const dayMs = 86400000;
const weekMs = 7 * dayMs;
const firstHour = 8;
const lastHour = 21;
const hourCount = lastHour - firstHour + 1;
const quarterCount = hourCount * 4;

// The feed uses Warsaw wall time. Compare calendar dates independently of the visitor's time zone.
const warsawDate = new Intl.DateTimeFormat("sv-SE", {timeZone: "Europe/Warsaw"});
const today = Date.parse(warsawDate.format(new Date()) + "T00:00:00Z");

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

function renderClock() {
  const clock = make("div", "", "studio-schedule-clock");
  clock.setAttribute("aria-hidden", "true");
  clock.append(make("span", "schedule", "material-symbols-outlined"));
  for (let hour = firstHour; hour <= lastHour; hour++) {
    clock.append(make("span", String(hour).padStart(2, "0") + ":00"));
  }
  return clock;
}

function renderClass(day, entry) {

  const start = entry.start.slice(11, 16);
  const [hour, minute] = start.split(":").map(Number);
  const startMinutes = hour * 60 + minute;
  const endDate = new Date(day + (startMinutes + entry.minutes) * 60000);
  const localNow = new Date().toLocaleString("sv-SE", {timeZone: "Europe/Warsaw"}).replace(" ", "T");
  const ended = endDate.toISOString().slice(0, 19) <= localNow;
  const end = endDate.toISOString().slice(11, 16);
  const link = make(ended ? "div" : "a", "", "studio-schedule-class");
  if (ended) link.classList.add("is-ended");
  else link.href = Number.isSafeInteger(entry.id)
    ? "https://om-shala-grafik.kamilland123.workers.dev/zapisy/?termin=" + entry.id
    : bookingUrl;
  link.dataset.teacher = entry.teacher;
  const time = start + "–" + end;
  if (!ended) link.setAttribute("aria-label", `Zapisz się · ${entry.title}, ${entry.teacher}, ${dayFormat.format(day)}, ${time}`);
  const occupancy = Number.isInteger(entry.reserved) && Number.isInteger(entry.cap)
    ? entry.reserved + "/" + entry.cap
    : "";
  link.append(
    make("span", time, "studio-schedule-time"),
    make("strong", entry.title),
    make("small", [entry.teacher, occupancy].filter(Boolean).join(" · "))
  );

  // The first row contains the day heading. Reserve separate rows for classes outside the clock.
  const quarter = Math.floor((startMinutes - firstHour * 60) / 15);
  if (quarter < 0) link.style.gridRow = "2";
  else if (quarter >= quarterCount) link.style.gridRow = String(quarterCount + 3);
  else {
    const span = Math.min(quarterCount - quarter, Math.ceil(entry.minutes / 15));
    link.style.gridRow = (quarter + 3) + " / span " + span;
  }
  return link;
}

function updateCurrentTime() {
  const column = days.querySelector('[aria-current="date"]');
  if (!column) return;
  const now = new Date();
  const clock = now.toLocaleTimeString("en-GB", {timeZone: "Europe/Warsaw", hour: "2-digit", minute: "2-digit"});
  const [hour, minute] = clock.split(":").map(Number);
  const elapsed = (hour - firstHour) * 60 + minute;
  let marker = column.querySelector(".studio-schedule-now");
  if (Date.parse(warsawDate.format(now) + "T00:00:00Z") !== today ||
      elapsed < 0 || elapsed >= quarterCount * 15) {
    marker?.remove();
    return;
  }
  if (!marker) {
    marker = make("span", "", "studio-schedule-now");
    marker.setAttribute("aria-hidden", "true");
    column.append(marker);
  }
  marker.style.gridRow = String(Math.floor(elapsed / 15) + 3);
  marker.style.setProperty("--minute-offset", (elapsed % 15) * 100 / 15 + "%");
}

function renderDay(day, entries) {
  const card = make("section", "", "studio-schedule-day");
  const heading = make("h4");
  heading.setAttribute("aria-label", dayFormat.format(day));
  const date = new Date(day);
  const number = make("time", String(date.getUTCDate()));
  number.dateTime = date.toISOString().slice(0, 10);
  heading.append(make("span", weekday.format(day)), number);
  if (day === today) card.setAttribute("aria-current", "date");
  if (day < today) card.classList.add("is-past");
  card.append(heading);
  if (!entries.length && day >= today) {
    card.append(make("p", "Brak terminów", "studio-schedule-empty"));
  }
  for (const entry of entries) card.append(renderClass(day, entry));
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

  const currentMonday = today - ((new Date(today).getUTCDay() + 6) % 7) * dayMs;
  const upcoming = weeks.findIndex(([monday]) => monday >= currentMonday);
  let current = upcoming < 0 ? weeks.length - 1 : upcoming;
  function showWeek() {
    const [monday, entries] = weeks[current];
    range.textContent = rangeFormat.formatRange(monday, monday + weekMs - dayMs)
      .replace(/ (\d{4})/g, "\u00a0$1");
    days.style.setProperty("--quarters", quarterCount);
    days.replaceChildren(renderClock(), ...Array.from({ length: 7 }, (_, index) => {
      const day = monday + index * dayMs;
      return renderDay(day, entries.get(day) ?? []);
    }));
    updateCurrentTime();
    previous.disabled = current === 0;
    next.disabled = current === weeks.length - 1;
  }
  previous.addEventListener("click", () => {
    if (current > 0) {
      current--;
      showWeek();
    }
  });
  next.addEventListener("click", () => {
    if (current < weeks.length - 1) {
      current++;
      showWeek();
    }
  });
  showWeek();
  setInterval(updateCurrentTime, 30000);
  note.textContent = "Obłożenie pokazuje liczbę zapisanych osób i limit miejsc w nowym systemie.";
  schedule.hidden = false;
  navigation.hidden = false;
}

loadSchedule().catch(() => {
  // The direct booking link stays available if the schedule cannot load.
});
