import { openDemo, resetDemo } from "./store.js";
import { paymentTools } from "./payments.js";
let api,
  profile = "studio";
const $ = (s) => document.querySelector(s),
  main = $("main"),
  dlg = $("dialog"),
  box = $("section"),
  alertBox = $("[role=alert]");
const esc = (v) =>
  String(v)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
let timer,
  state,
  staffMode = false;
function warn(message) {
  clearTimeout(timer);
  (dlg.open ? dlg : document.body).append(alertBox);
  alertBox.textContent = message;
  alertBox.hidden = false;
  timer = setTimeout(() => (alertBox.hidden = true), 5500);
}
window.onunhandledrejection = (e) => warn(e.reason.message);
function modal(html) {
  alertBox.hidden = true;
  box.innerHTML = html;
  if (!dlg.open) dlg.showModal();
  dlg.scrollTop = 0;
}
$("#x").onclick = () => dlg.close();
const btn = (text, action, id = "", cls = "", disabled = false) =>
  `<button type="button" class="${cls}" data-action="${action}" data-id="${id}" ${disabled ? "disabled" : ""}>${text}</button>`;
const input = (title, name, type = "text", value = "", attrs = "required") =>
  `<label>${title}<input type="${type}" name="${name}" value="${esc(value)}" ${attrs}></label>`;
const submit = (text) => `<button class="primary">${text}</button>`;
const fields = () =>
  '<div class="name-fields">' +
  input(
    "Imię",
    "firstName",
    "text",
    "",
    "required maxlength=40 autocomplete=off",
  ) +
  input(
    "Nazwisko",
    "lastName",
    "text",
    "",
    "required maxlength=60 autocomplete=off",
  ) +
  "</div>" +
  input(
    "Numer telefonu (+48)",
    "phone",
    "tel",
    "",
    "required autocomplete=off placeholder='000 000 000'",
  ) +
  input(
    "E-mail",
    "email",
    "email",
    "",
    "required maxlength=150 autocomplete=off placeholder='imie@example.org'",
  );
const contactsKey = "omshala.demo.savedContacts.v1";
const sample = {
  firstName: "Test",
  lastName: "lokalny",
  phone: "000000000",
  email: "demo0@example.org",
};
function fillContact(f, person) {
  for (const k of Object.keys(sample)) f.elements[k].value = person?.[k] || "";
}
function savedPicker(f) {
  const people = JSON.parse(localStorage.getItem(contactsKey) || "[]");
  const select = f.elements.saved,
    remove = $("#forget");
  function display() {
    select.replaceChildren(
      new Option("Wpisz nowe dane", "new"),
      ...people.map(
        (p, i) =>
          new Option(
            p.firstName + " " + p.lastName + " · " + p.phone.slice(-3),
            String(i),
          ),
      ),
      new Option("Dane przykładowe", "sample"),
    );
    select.value = people.length ? "0" : "sample";
    select.onchange();
  }
  select.onchange = () => {
    const p = people[select.value];
    fillContact(f, p || (select.value === "sample" ? sample : null));
    remove.hidden = !p;
    f.elements.remember.checked = !!p;
  };
  remove.onclick = () => {
    if (
      !confirm(
        "Usunąć te dane z listy na tym urządzeniu? Istniejące zapisy pozostaną w grafiku.",
      )
    )
      return;
    people.splice(Number(select.value), 1);
    localStorage.setItem(contactsKey, JSON.stringify(people));
    display();
  };
  display();
}
function rememberPerson(p) {
  if (!p.remember) return;
  const phone = p.phone.replace(/[ -]/g, "").replace(/^(\+?48)(?=\d{9}$)/, "");
  const people = JSON.parse(localStorage.getItem(contactsKey) || "[]").filter(
    (x) => x.phone !== phone,
  );
  people.unshift({
    phone,
    firstName: p.firstName.trim(),
    lastName: p.lastName.trim(),
    email: p.email.trim(),
  });
  localStorage.setItem(contactsKey, JSON.stringify(people));
}
const formData = (f) => {
  const p = Object.fromEntries(new FormData(f));
  for (const k of ["minutes", "cap"]) if (k in p) p[k] = Number(p[k]);
  return p;
};
const fmt = (s, options = { day: "numeric", month: "long", weekday: "long" }) =>
  new Date(s.slice(0, 10) + "T12:00").toLocaleDateString("pl-PL", options);
function shift(s, n) {
  const d = new Date(s + "T12:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const info = (c) =>
  fmt(c.start) +
  " · " +
  c.start.slice(11, 16) +
  " · " +
  esc(c.title) +
  " · " +
  esc(c.teacher);
const free = (c) =>
  c.off
    ? "Brak zajęć"
    : c.free
      ? "Wolne maty: " + c.free + "/" + c.cap
      : "Brak miejsc";
const item = (html) => '<div class="item">' + html + "</div>";

let monthView = false,
  panelDate;
const monday = (d) =>
  shift(d, -((new Date(d + "T12:00Z").getUTCDay() + 6) % 7));
const compact = matchMedia("(max-width:760px)");
compact.onchange = () => {
  if (state?.user && $("#workspace") && !$("#workspace form")) panel();
  else if (state && $("#calendar")) calendar();
};
function calendar() {
  const panel = !!state.user;
  const anchor = panelDate || state.today;
  const start = monthView ? anchor.slice(0, 7) + "-01" : anchor;
  const first = monday(start);
  const days = Array.from({ length: monthView ? 42 : 7 }, (_, i) =>
    shift(first, i),
  );
  while (monthView && days.at(-7).slice(0, 7) > anchor.slice(0, 7))
    days.splice(-7);
  const rows = state.rows.filter(
    (c) => c.start >= first && c.start < shift(days.at(-1), 1),
  );
  const short = { day: "numeric", month: "short" };
  const heading = monthView
    ? fmt(start, { month: "long", year: "numeric" })
    : fmt(first, short) +
      " – " +
      fmt(days[6], short) +
      " " +
      days[6].slice(0, 4);
  const hours = [...new Set(rows.map((c) => c.start.slice(11, 13)))].sort();
  const events = (d, h = "") =>
    rows
      .filter((c) => c.start.startsWith(d + "T" + h))
      .map((c) => {
        const end = new Date(c.start);
        end.setMinutes(end.getMinutes() + c.minutes);
        const time = c.start.slice(11);
        const status = c.off
          ? "Odwołane"
          : panel
            ? c.cap - c.free + "/" + c.cap + " zapisów"
            : c.free
              ? "Wolne: " + c.free + "/" + c.cap
              : "Komplet";
        const text =
          "<b>" +
          time +
          (monthView ? "" : " – " + end.toTimeString().slice(0, 5)) +
          "</b>" +
          (monthView ? "" : "<span>" + esc(c.title) + "</span>") +
          "<span>" +
          esc(c.teacher) +
          "</span><small>" +
          status +
          "</small>";
        return btn(
          text,
          panel ? "manage" : "choose",
          c.id,
          "slot " +
            (c.off
              ? "off"
              : !c.free
                ? "full"
                : c.teacher === "Kaja"
                  ? "mint"
                  : c.teacher === "Rafał"
                    ? "sand"
                    : "blue"),
          c.off || (!panel && !c.free),
        );
      })
      .join("");
  const cells = (d, h) =>
    '<div class="cell ' +
    (d === state.today ? "now " : "") +
    (monthView && d.slice(0, 7) !== start.slice(0, 7) ? "outside" : "") +
    '">' +
    (monthView ? "<strong>" + Number(d.slice(8)) + "</strong>" : "") +
    events(d, h) +
    "</div>";
  const head = days
    .slice(0, 7)
    .map(
      (d) =>
        '<div role="columnheader" class="' +
        (d === state.today && !monthView ? "now" : "") +
        '">' +
        fmt(d, { weekday: "short" }) +
        (monthView ? "" : " <b>" + Number(d.slice(8)) + "</b>") +
        "</div>",
    )
    .join("");
  const body = monthView
    ? Array.from({ length: days.length / 7 }, (_, i) =>
        days
          .slice(i * 7, i * 7 + 7)
          .map((d) => cells(d, ""))
          .join(""),
      )
    : compact.matches
      ? [days.map((d) => cells(d)).join("")]
      : hours.map((h) => days.map((d) => cells(d, h)).join(""));
  $("#calendar").innerHTML =
    '<div class="bar"><div class="line">' +
    btn(
      "‹",
      "prev",
      "",
      "",
      !panel &&
        first <= state.today &&
        (!monthView || start.slice(0, 7) <= state.today.slice(0, 7)),
    ) +
    "<h2>" +
    heading +
    "</h2>" +
    btn("›", "next") +
    '</div><div class="line">' +
    btn("Dziś", "today") +
    btn("Tydzień", "week", "", monthView ? "" : "active") +
    btn("Miesiąc", "month", "", monthView ? "active" : "") +
    '</div></div><small class="hint">Przesuń w bok, aby zobaczyć kolejne dni.</small><div class="scroll"><div class="cal ' +
    (monthView ? "month" : "") +
    '"><div class="grid">' +
    head +
    "</div>" +
    body.map((r) => '<div class="grid">' + r + "</div>").join("") +
    "</div></div>" +
    (!rows.length ? "<p>Brak zajęć w tym okresie.</p>" : "");

  const firstUpcoming =
    rows.find(
      (c) =>
        c.start.startsWith(panelDate) &&
        !c.off &&
        +new Date(c.start) > Date.now(),
    ) || rows.find((c) => !c.off && +new Date(c.start) > Date.now());
  const firstSlot =
    firstUpcoming &&
    document.querySelector('.cal .slot[data-id="' + firstUpcoming.id + '"]');
  const targetCell =
    (firstSlot || $(".cal .slot"))?.parentElement || $(".cal .now");
  if (targetCell && $(".scroll").scrollWidth > $(".scroll").clientWidth)
    $(".scroll").scrollLeft = targetCell.offsetLeft;
  if (panel)
    $("#calendar")
      .querySelector(".bar")
      .insertAdjacentHTML(
        "afterend",
        staffMode
          ? '<p class="tip">Wybierz zajęcia, aby je edytować, sprawdzić obecność lub wpłaty.</p>'
          : '<p class="tip">Wybierz swoje zajęcia, aby sprawdzić listę obecności i wpłaty.</p>',
      );
}
function render() {
  main.innerHTML =
    '<div class="bar"><h1>Grafik zajęć</h1>' +
    btn("Moje zapisy", "mine") +
    '</div><p>Wybierz zajęcia w kalendarzu, żeby zarezerwować miejsce.</p><div id="calendar"></div>';
  calendar();
}
function settings() {
  const p = state.prefs;
  const flags = {
    confirmation: "Potwierdzenie po zapisie",
    reminder: "Przypomnienie przed zajęciami",
    changes: "Zmiana prowadzącego",
    cancellation: "Anulowanie zapisu lub zajęć",
  };
  const toggle = (k) =>
    '<label class="line"><input type="checkbox" name="' +
    k +
    '" ' +
    (p[k] ? "checked" : "") +
    ">" +
    flags[k] +
    "</label>";
  modal(
    "<h2>Powiadomienia SMS</h2>" +
      (state.demo ? "<aside>Tryb testowy · Bez wysyłki i opłat</aside>" : "") +
      "<form>" +
      toggle("confirmation") +
      toggle("reminder") +
      '<label>Wyślij przed zajęciami<select name="hours">' +
      [2, 4, 6, 12, 24, 48]
        .map(
          (n) =>
            '<option value="' +
            n +
            '" ' +
            (p.hours === n ? "selected" : "") +
            ">" +
            n +
            " godz.</option>",
        )
        .join("") +
      "</select></label>" +
      toggle("changes") +
      toggle("cancellation") +
      "<small>Ustawienia dotyczą całego studia. W demo kod potwierdzenia pojawia się na ekranie. Wiadomości można sprawdzić w centrum komunikacji.</small>" +
      submit("Zapisz ustawienia") +
      "</form>",
  );
  const f = $("section form");
  f.reminder.onchange = () => (f.hours.disabled = !f.reminder.checked);
  f.reminder.onchange();
  f.onsubmit = async (e) => {
    e.preventDefault();
    const data = { hours: Number(f.hours.value) };
    for (const k in flags) data[k] = f.elements[k].checked;
    state.prefs = await api("settings", data);
    dlg.close();
    await panel();
  };
}
function lookup(f) {
  const q = f.elements.lookup,
    out = $("#matches"),
    details = $("#clientData"),
    newClient = $("#newClient");
  let serial = 0;
  function edit(c) {
    ++serial;
    out.replaceChildren();
    details.hidden = false;
    fillContact(f, c);
    q.value = "";
    newClient.hidden = true;
    $("#picked").textContent = c ? "Wybrany klient" : "Nowy klient";
    if (!c) f.elements.firstName.focus();
  }
  newClient.onclick = () => edit();
  q.oninput = async () => {
    const v = ++serial;
    out.textContent = "Szukam…";
    details.hidden = true;
    newClient.hidden = false;
    fillContact(f, null);
    const results = await api("search", { q: q.value });
    if (v !== serial || !f.isConnected || !results) return;
    out.replaceChildren();
    if (!results.length)
      out.textContent = "Brak wyników. Możesz dodać nowego klienta.";
    for (const c of results) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = c.name + " · " + c.phone;
      b.onclick = () => edit(c);
      out.append(b);
    }
  };
  q.onkeydown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      out.firstElementChild?.click();
    }
  };
  q.focus();
  q.oninput();
}
function initialDate(data) {
  const next = data.rows.find(
    (row) => !row.off && +new Date(row.start) > Date.now(),
  );
  return next ? next.start.slice(0, 10) : data.today;
}
async function load() {
  state = await api("schedule");
  panelDate ??= initialDate(state);
  render();
}
async function choose(id, manual = false) {
  const c = state.rows.find((c) => c.id === id),
    date = c.start.slice(0, 10);
  modal(
    "<h2>" +
      esc(c.title) +
      "</h2><p>" +
      info(c) +
      '</p><form id="reserve">' +
      '<label>Rodzaj zapisu<select name="mode"><option value="once">Jeden termin</option><option value="weekly">Co tydzień</option></select></label><div id="end"></div>' +
      '<div id="dates"></div>' +
      (manual
        ? input(
            "Znajdź klienta",
            "lookup",
            "search",
            "",
            "autocomplete=off placeholder='Imię, nazwisko, telefon lub e-mail'",
          ) +
          '<div id="matches" aria-live="polite"></div><button id="newClient" type="button">+ Nowy klient</button><div id="clientData" hidden><b id="picked"></b>'
        : '<div class="saved-picker"><label>Dane uczestnika<select name="saved"></select></label><button type="button" id="forget" hidden>Usuń z listy</button></div>') +
      fields() +
      (manual
        ? "</div>"
        : '<label class="line"><input type="checkbox" name="remember">Zapamiętaj na tym urządzeniu</label><small>Lista jest dostępna dla osób korzystających z tej przeglądarki. Użyj fikcyjnych danych. Kod pojawi się na ekranie.</small>') +
      submit(manual ? "Dodaj uczestnika" : "Pokaż kod testowy") +
      "</form>",
  );
  const f = $("#reserve");
  if (manual) lookup(f);
  else savedPicker(f);
  let version = 0;
  async function preview() {
    const v = ++version;
    f.querySelector("button.primary").disabled = true;
    $("#dates").textContent = "Sprawdzam dostępność…";
    const rows = await api("quote", { id, end: formData(f).end });
    if (v !== version || !f.isConnected) return;
    $("#dates").innerHTML = rows
      .map((r) =>
        item(
          '<span class="' +
            (!r.free ? "bad" : "") +
            '">' +
            fmt(r.start) +
            " · " +
            r.start.slice(11) +
            " · " +
            esc(r.teacher || "") +
            " · " +
            free(r) +
            "</span>",
        ),
      )
      .join("");
    f.querySelector("button.primary").disabled = rows.some((r) => !r.free);
  }
  f.mode.onchange = () => {
    $("#end").innerHTML =
      f.mode.value === "weekly"
        ? input(
            "Do dnia włącznie",
            "end",
            "date",
            shift(date, 21),
            'required min="' +
              shift(date, 7) +
              '" max="' +
              shift(date, 364) +
              '"',
          )
        : "";
    if (f.elements.end) f.elements.end.onchange = preview;
    return preview();
  };
  f.onsubmit = async (e) => {
    e.preventDefault();
    if (f.querySelector("button.primary").disabled) return;
    if (manual && $("#clientData").hidden) return;
    const p = { id, manual, ...formData(f) };
    if (manual) {
      await api("book", p);
      await panel();
      return manage(id);
    }
    const result = await api("code", p);
    modal(
      "<h2>Potwierdź zapis</h2>" +
        $("#dates").innerHTML +
        (result.code
          ? "<aside>Testowy kod SMS <b>" + result.code + "</b></aside>"
          : "<p>Kod wysłany SMS-em jest ważny 5 minut.</p>") +
        "<form>" +
        input(
          "Kod SMS",
          "code",
          "text",

          result.code,
          'required inputmode="numeric" autocomplete="off"',
        ) +
        submit("Potwierdzam rezerwację") +
        "</form>",
    );
    $("section form").onsubmit = async (e) => {
      e.preventDefault();
      await api("book", { ...p, ...formData(e.target) });
      modal(
        "<h2>Miejsce zarezerwowane</h2><p>Testowy zapis jest widoczny także w panelu studia w tej przeglądarce.</p>" +
          btn("Moje zapisy", "mine") +
          btn("Wróć do grafiku", "back", "", "primary"),
      );
      try {
        rememberPerson(p);
      } catch {
        warn(
          "Zapis potwierdzony, ale nie udało się zapamiętać danych w przeglądarce.",
        );
      }
      await load();
    };
  };
  await preview();
}
async function mine() {
  const list = await api("mine");
  main.innerHTML =
    btn("‹ Wróć do grafiku", "back") +
    "<h1>Moje zapisy</h1>" +
    (list.length
      ? list
          .map((c) => item(btn("Anuluj", "cancel", c.bid) + info(c)))
          .join("") +
        (list.length > 1
          ? btn("Anuluj wszystkie terminy", "cancel", 0, "bad")
          : "")
      : "<p>Nie masz jeszcze nadchodzących rezerwacji.</p>");
}
function teacherField(t) {
  const list = [
    ...new Set(
      [
        ...state.staff.map((x) => x.teacher),
        ...state.rows.map((x) => x.teacher),
        t,
      ].filter(Boolean),
    ),
  ];
  return (
    '<label>Prowadzi<select name="teacher" required>' +
    list
      .map(
        (name) =>
          "<option " +
          (name === t ? "selected" : "") +
          ">" +
          esc(name) +
          "</option>",
      )
      .join("") +
    "</select></label>"
  );
}
const capacity = (n) =>
  input("Limit miejsc", "cap", "number", n, 'required min="1" max="100"');

let tab = "calendar",
  period,
  sub = "write",
  target = "";
const money = (n) =>
  (n / 100).toLocaleString("pl-PL", { style: "currency", currency: "PLN" });
const pct = (n, d) => (d ? Math.round((n * 100) / d) + "%" : "—");
const tile = (name, value, note = "") =>
  `<div class="tile"><small>${name}</small><b>${value}</b><small>${note}</small></div>`;
const monthName = (m) => fmt(m + "-01", { month: "long", year: "numeric" });
function home() {
  const r = state.report,
    active = state.rows.filter((c) => !c.off && c.start >= state.today);
  const first = active[0]?.start.slice(0, 10),
    classes = active.filter((c) => c.start.startsWith(first));
  return `<div class="overview"><div><h3>${first === state.today ? "Dzisiaj" : first ? "Najbliższe zajęcia" : "Dzisiaj"}</h3><small>${fmt(first || state.today)}</small>
 ${classes.map((c) => btn("<b>" + c.start.slice(11) + "</b><span>" + esc(c.title) + " · " + esc(c.teacher) + "</span><b>" + (c.cap - c.free) + "/" + c.cap + "</b>", "manage", c.id, "todayRow")).join("") || "<p>Brak zaplanowanych zajęć.</p>"}</div>
 <div><div class="line"><h3>${monthName(state.today.slice(0, 7))}</h3>${btn("Pełny raport →", "nav", "report")}</div><div class="tiles">
 ${tile("Rezerwacje", r.booked, r.scheduled + " zajęć w grafiku") + tile("Obłożenie", pct(r.taken, r.capacity), r.ended + " zakończonych zajęć") + tile("Obecności", r.present, r.missing + " do oznaczenia") + (staffMode ? tile("SMS · szacunek", money(r.usage.cost), r.usage.parts + " części · " + r.errors + " problemów") : tile("Uczestnicy", r.participants, "Różne osoby w miesiącu"))}</div></div></div>`;
}
async function monthly() {
  period ??= state.today.slice(0, 7);
  const m = period,
    r = await api("report", { month: m });
  if (tab !== "report" || m !== period || !r) return;
  $("#workspace").innerHTML =
    `<div class="bar"><h2>Podsumowanie miesiąca</h2>${input("Miesiąc", "period", "month", m)}</div>
 <div class="tiles">${tile("Zajęcia w grafiku", r.scheduled, r.ended + " zakończonych · " + r.off + " odwołanych") + tile("Rezerwacje", r.booked, r.cancelled + " anulowanych zapisów") + tile("Obłożenie", pct(r.taken, r.capacity), r.taken + " z " + r.capacity + " mat") + tile("Uczestnicy", r.participants, "Różne osoby w miesiącu") + tile("Obecni", r.present, "Nieobecni: " + r.absent) + tile("Frekwencja", pct(r.present, r.present + r.absent), r.missing + " do oznaczenia") + (staffMode ? tile("SMS · szacunek", money(r.usage.cost), r.usage.messages + " wiadomości · " + r.usage.parts + " części") + tile("Problemy z wysyłką", r.errors, "Błędy, blokady lub niepewny wynik") + tile("Nowi klienci", r.clients, "Pierwsza rezerwacja w tym miesiącu") : "")}</div>
 <article class="breakdown"><h3>Obłożenie według prowadzących</h3>${
   Object.entries(r.groups)
     .map(
       ([name, g]) =>
         `<div class="bar"><b>${esc(name)}</b><span>${g.n} zajęć · ${g.taken}/${g.cap} mat</span><meter min="0" max="${g.cap}" value="${g.taken}"></meter><b>${pct(g.taken, g.cap)}</b></div>`,
     )
     .join("") || "<p>Brak zakończonych zajęć w tym miesiącu.</p>"
 }</article>
 <small>Rezerwacje i anulowania według daty zajęć. Obłożenie dotyczy zakończonych zajęć. Frekwencja uwzględnia tylko oznaczone osoby. ${staffMode ? "Koszt SMS wynika z ustawionej stawki i liczby części. W demo opłata wynosi 0 zł." : ""}</small>
 <h3>Listy obecności</h3>${
   state.rows
     .filter(
       (c) =>
         !c.off &&
         c.start.startsWith(m) &&
         c.start.slice(0, 10) <= state.today &&
         c.free < c.cap,
     )
     .map((c) =>
       btn(
         info(c) + " · " + (c.cap - c.free) + " os.",
         "manage",
         c.id,
         "todayRow",
       ),
     )
     .join("") || "<p>Brak zapisów do sprawdzenia.</p>"
 }`;
  $("[name=period]").onchange = (e) => {
    if (e.target.value) {
      period = e.target.value;
      return monthly();
    }
  };
}
async function panel() {
  const data = await api("panel");
  if (!data) return;
  state = data;
  staffMode = !data.user.teacher;
  panelDate ??= initialDate(data);

  main.innerHTML =
    '<div class="bar"><h2>' +
    (staffMode
      ? "Panel studia"
      : esc(data.user.teacher) +
        (profile === "kaja"
          ? " <small>Instruktorka jogi</small>"
          : " <small>Instruktor jogi</small>")) +
    '</h2><div class="line">' +
    (staffMode ? btn("+ Dodaj zajęcia", "create", "", "primary") : "") +
    "</div></div>" +
    ('<div class="line tabs">' +
      [
        ["calendar", "Grafik"],
        ["payments", "Płatności"],
        ["home", "Pulpit"],
        ["report", compact.matches ? "Raport" : "Podsumowanie miesiąca"],
        ["comm", compact.matches ? "Wiadomości" : "Centrum komunikacji"],
      ]
        .filter(([key]) => staffMode || key !== "comm")
        .map(([key, title]) =>
          btn(title, "nav", key, tab === key ? "active" : ""),
        )
        .join("") +
      (staffMode
        ? btn("Klienci", "history") +
          btn(compact.matches ? "SMS" : "Powiadomienia SMS", "settings")
        : "") +
      "</div>") +
    '<div id="workspace"></div>';

  if (tab === "payments") return billing.show();
  if (tab === "report") return monthly();
  if (tab === "comm") return center();
  $("#workspace").innerHTML =
    (tab === "home" ? home() : "") + '<div id="calendar"></div>';
  calendar();
}
const option = (v, name) =>
  '<option value="' + esc(v) + '">' + esc(name) + "</option>";
const channels =
  '<label>Kanał<select name="channel"><option value="sms">SMS</option><option value="email">E-mail</option></select></label>';
const contentField =
  '<label>Treść<textarea name="body" rows="4" maxlength="1000" required></textarea></label><small>Dla grupy możesz użyć pól {zajecia}, {data}, {godzina} i {prowadzacy}. SMS-y wysyłamy bez polskich znaków.</small>';
const labels = {
  demo: "Symulacja",
  pending: "W kolejce",
  sending: "Wysyłanie",
  sent: "Przyjęto przez operatora",
  failed: "Błąd",
  unknown: "Nieznany wynik",
  expired: "Kod wygasł",
  blocked: "Limit SMS",
};
async function center() {
  const data = await api("inbox");
  if (!data || tab !== "comm") return;

  const opts = data.contacts
    .map((c) =>
      option(
        c.person,
        (c.person.startsWith("s:") ? "Prowadzi · " : "") +
          c.name +
          " · " +
          c.phone,
      ),
    )
    .join("");
  const groups = state.rows
    .filter((c) => !c.off && c.free < c.cap)
    .sort((a, b) => a.start.localeCompare(b.start))
    .map((c) =>
      option(
        "g:" + c.id,
        c.start.slice(0, 4) +
          " · " +
          fmt(c.start) +
          " · " +
          c.start.slice(11) +
          " · " +
          c.title +
          " · " +
          c.teacher +
          " (" +
          (c.cap - c.free) +
          ")",
      ),
    )
    .join("");
  const templates = data.templates
    .map((t) => option(t.id, t.name + " · " + t.channel.toUpperCase()))
    .join("");
  $("#workspace").innerHTML =
    `<div class="bar"><h2>Centrum komunikacji</h2><small>SMS w tym miesiącu · ${money(data.usage.cost)} ${data.settings.budget ? "z " + money(data.settings.budget) : "· bez limitu"} ${state.demo ? "(symulacja)" : ""}</small></div><div class="line">${[
      ["write", "Nowa wiadomość"],
      ["contacts", "Kontakty"],
      ["templates", "Szablony"],
      ["log", "Historia wysyłek"],
      ["budget", "Budżet SMS"],
    ]
      .map(([k, t]) => btn(t, "sub", k, sub === k ? "active" : ""))
      .join(
        "",
      )}${btn("Automatyczne SMS-y", "settings")}</div><article class="compose"></article>`;
  const root = $(".compose");
  if (data.ownerSimulation)
    root.insertAdjacentHTML(
      "beforebegin",
      "<p>Właścicielka · Symulacja e-maili o zapisach i anulowaniach ze wszystkich grup. Wiadomości znajdziesz w historii.</p>",
    );
  if (sub === "log") {
    root.innerHTML =
      "<small>Ostatnie 100 wiadomości z 7 dni · czas polski</small>" +
      (data.log
        .map((m) =>
          item(
            "<small>" +
              esc(m.created) +
              " · " +
              m.channel.toUpperCase() +
              " · " +
              esc(m.phone) +
              " · " +
              esc(labels[m.state] || m.state) +
              (m.parts ? " · " + m.parts + " cz. · " + money(m.cost) : "") +
              "</small>" +
              esc(m.body),
          ),
        )
        .join("") || "<p>Brak wiadomości.</p>");
    return;
  }
  const layout = (html, action) => {
    root.innerHTML = "<form>" + html + "</form>";
    const f = root.querySelector("form");
    f.onsubmit = async (e) => {
      e.preventDefault();
      await action(formData(f));
    };
    return f;
  };
  const saved = async () => {
    await center();
    $(".compose").insertAdjacentHTML(
      "afterbegin",
      '<b role="status">Zapisano zmiany.</b>',
    );
  };
  if (sub === "budget") {
    layout(
      input(
        "Szacowana cena brutto za część SMS (grosze)",
        "rate",
        "number",
        data.settings.rate,
        'required min="1" max="10000"',
      ) +
        input(
          "Miesięczny limit w zł (0 wyłącza limit)",
          "budget",
          "number",
          data.settings.budget / 100,
          'required min="0" step="0.01"',
        ) +
        "<small>Limit dotyczy też automatycznych wiadomości i kodów. Po jego wyczerpaniu samodzielny zapis może być niemożliwy. Zmiana stawki obejmuje kolejne SMS-y.</small>" +
        submit("Zapisz budżet"),
      async (p) => {
        await api("budget", {
          rate: +p.rate,
          budget: Math.round(p.budget * 100),
        });
        await saved();
      },
    );
    return;
  }
  if (sub === "contacts") {
    const f = layout(
      '<label>Osoba<select name="person">' +
        opts +
        "</select></label>" +
        input("Telefon", "phone", "tel", "", "") +
        input("E-mail", "email", "email", "", "") +
        '<div id="alerts" hidden><label>Powiadom prowadzącego o każdym zapisie i wypisaniu<select name="alert"><option value="">Wyłączone</option><option value="sms">SMS</option><option value="email">E-mail</option></select></label><small>Jedna wiadomość na termin i uczestnika, także przy zmianach serii.</small></div>' +
        "<small>Numer klienta identyfikuje jego rezerwacje. Możesz uzupełnić e-mail oraz dane kontaktowe prowadzących.</small>" +
        submit("Zapisz kontakt"),
      async (p) => {
        await api("address", p);
        target = p.person;
        await saved();
      },
    );
    f.person.onchange = () => {
      const c = data.contacts.find((x) => x.person === f.person.value);
      if (!c) return;
      f.phone.readOnly = c.person.startsWith("c:");
      $("#alerts").hidden = f.phone.readOnly;
      f.elements.alert.value = c.alert || "";
      f.phone.value = c.phone;
      f.email.value = c.email;
    };
    if (target && opts.includes('value="' + esc(target) + '"'))
      f.person.value = target;
    f.person.onchange();
    return;
  }
  const editing = sub === "templates";
  const f = layout(
    (editing
      ? ""
      : '<label>Odbiorca<select name="person" required><option value="">Wybierz zajęcia lub osobę</option><optgroup label="Uczestnicy zajęć">' +
        groups +
        '</optgroup><optgroup label="Klienci i prowadzący">' +
        opts +
        "</optgroup></select></label>") +
      '<label>Szablon<select name="template"><option value="">' +
      (editing ? "Nowy szablon" : "Bez szablonu") +
      "</option>" +
      templates +
      "</select></label>" +
      (editing ? input("Nazwa", "name") : "") +
      channels +
      contentField +
      submit(editing ? "Zapisz szablon" : "Sprawdź przed wysłaniem"),
    async (p) => {
      if (editing) {
        await api("template", { ...p, id: +p.template });
        return saved();
      }
      if (p.channel === "email" && !data.emailEnabled)
        throw Error("E-mail wymaga konfiguracji operatora.");
      const payload = {
        ...p,
        id: p.person.startsWith("g:") ? Number(p.person.slice(2)) : 0,
        nonce: crypto.randomUUID(),
      };
      const v = await api("preview", payload);
      modal(
        "<h2>Podgląd wiadomości</h2><p>" +
          esc(f.person.selectedOptions[0].textContent) +
          '</p><div class="sample">' +
          esc(v.body) +
          "</div><p>" +
          v.count +
          " odbiorców · pominięto " +
          v.skipped +
          " (brak danych lub duplikat)</p>" +
          (v.parts
            ? "<p>" +
              v.parts +
              " cz. SMS na osobę · szacunek " +
              money(v.cost) +
              "</p>"
            : "") +
          (v.over ? "<aside>Przekroczony limit SMS.</aside>" : "") +
          (!v.count
            ? "<aside>Uzupełnij dane w zakładce Kontakty.</aside>"
            : "") +
          '<button id="dispatch" class="primary" ' +
          (v.over || !v.count ? "disabled" : "") +
          ">" +
          (state.demo ? "Symuluj wysyłkę" : "Wyślij teraz") +
          "</button>",
      );
      $("#dispatch").onclick = async (e) => {
        e.target.disabled = true;
        await api("dispatch", { ...payload, stamp: v.stamp });
        dlg.close();
        sub = "log";
        await center();
      };
    },
  );
  if (!editing && target) f.person.value = target;
  f.elements.template.onchange = () => {
    const t = data.templates.find((t) => t.id === +f.elements.template.value);
    f.body.value = t?.body || "";
    f.channel.value = t?.channel || "sms";
    if (editing) f.elements.name.value = t?.name || "";
  };
}
function editor(id) {
  const c = state.rows.find((c) => c.id === id);
  modal(
    "<h2>" +
      (c ? "Edytuj zajęcia" : "Nowe zajęcia") +
      "</h2><form>" +
      input("Nazwa", "title", "text", c?.title ?? "Hatha Joga") +
      input(
        "Data",
        "date",
        "date",
        c?.start.slice(0, 10) ??
          (panelDate > state.today ? panelDate : state.today),
        'required min="' + state.today + '"',
      ) +
      input("Godzina", "time", "time", c?.start.slice(11) ?? "17:00") +
      input(
        "Czas (min)",
        "minutes",
        "number",
        c?.minutes ?? 90,
        'required min="1" max="240"',
      ) +
      (c
        ? ""
        : input(
            "Co tydzień do (puste dla jednego terminu)",
            "end",
            "date",
            "",
            "",
          )) +
      teacherField(c?.teacher || "Kaja") +
      capacity(c?.cap || 6) +
      (c
        ? '<label class="line"><input type="checkbox" name="rest">Także kolejne zajęcia tej serii</label>'
        : "") +
      submit("Zapisz") +
      (c ? btn("Odwołaj zajęcia", "close", id, "bad") : "") +
      "</form>",
  );
  $("section form").onsubmit = async (e) => {
    e.preventDefault();
    const p = formData(e.target);
    await api(c ? "edit" : "create", { ...p, id });

    panelDate = p.date;
    tab = "calendar";
    dlg.close();
    await panel();
  };
}
let current;
async function manage(id) {
  current = id;
  const c = state.rows.find((c) => c.id === id),
    list = await api("people", { id });
  if (!list) return;
  const upcoming = +new Date(c.start) > Date.now(),
    canMark = true;
  modal(
    "<h2>Uczestnicy</h2><p>" +
      info(c) +
      '</p><div class="line">' +
      (!upcoming
        ? "<small>Zajęcia już się rozpoczęły. Możesz uzupełnić obecność.</small>"
        : "") +
      (staffMode && upcoming ? btn("Edytuj zajęcia", "edit", id) : "") +
      (upcoming
        ? btn("+ Dopisz osobę", "manual", id, "primary", !c.free)
        : "") +
      (staffMode && list.length ? btn("Napisz do grupy", "group", id) : "") +
      '</div><h3>Lista obecności</h3><small id="marked"></small>' +
      (!canMark ? "<small>Oznaczanie dostępne od dnia zajęć.</small>" : "") +
      (list
        .map((b) =>
          item(
            (upcoming ? btn("Wypisz", "remove", b.bid) : "") +
              esc(b.name) +
              "<small>" +
              esc(b.phone) +
              (b.email ? " · " + esc(b.email) : "") +
              "</small>" +
              billing.badge(b) +
              (canMark
                ? '<label>Obecność<select data-bid="' +
                  b.bid +
                  '">' +
                  [
                    ["unset", "Nieoznaczona"],
                    ["yes", "Obecność"],
                    ["no", "Nieobecność"],
                  ]
                    .map(
                      ([key, title]) =>
                        '<option value="' +
                        key +
                        '" ' +
                        (b.attendance === key ? "selected" : "") +
                        ">" +
                        title +
                        "</option>",
                    )
                    .join("") +
                  "</select></label>"
                : ""),
          ),
        )
        .join("") || "<p>Brak zapisów.</p>"),
  );
  const count = () =>
    ($("#marked").textContent =
      list.filter((x) => x.attendance === "yes").length +
      " obecnych · " +
      list.filter((x) => x.attendance === "no").length +
      " nieobecnych · " +
      list.length +
      " zapisów");
  count();
  box.querySelectorAll("[data-bid]").forEach(
    (el) =>
      (el.onchange = async () => {
        const b = list.find((x) => x.bid === +el.dataset.bid);
        el.disabled = true;
        try {
          await api("mark", { id, bid: b.bid, value: el.value });
          b.attendance = el.value;
          if (el.isConnected) count();
          await panel();
        } finally {
          el.value = b.attendance;
          el.disabled = false;
        }
      }),
  );
}
async function historyView() {
  const rows = await api("history");
  modal(
    "<h2>Klienci</h2>" +
      input("Szukaj po nazwisku, telefonie lub e-mailu", "search", "search") +
      '<div id="clients"></div>',
  );
  const filter = () => {
    const groups = new Map();
    const normalize = (s) =>
      s
        .toLowerCase()
        .replaceAll("ł", "l")
        .normalize("NFD")
        .replace(/[\u0300-\u036f\s-]/g, "")
        .replace(/^\+48/, "");
    for (const b of rows) {
      const key = b.name + " · " + b.phone + (b.email ? " · " + b.email : "");
      if (!normalize(key).includes(normalize($("[name=search]").value)))
        continue;
      groups.set(
        key,
        (groups.get(key) || "") +
          item(
            info(b) +
              " · " +
              b.start.slice(0, 4) +
              (b.cancelled ? " · anulowano" : ""),
          ),
      );
    }
    $("#clients").innerHTML =
      Array.from(
        groups,
        ([k, v]) =>
          "<details><summary>" + esc(k) + "</summary>" + v + "</details>",
      ).join("") || "Brak wyników.";
  };
  $("[name=search]").oninput = filter;
  filter();
}
const billing = paymentTools({
  api: (a, p) => api(a, p),
  state: () => state,
  esc,
  money,
  fmt,
  modal,
  dlg,
  manage,
  btn,
  warn,
});
document.onclick = async (e) => {
  const b = e.target.closest("[data-action]");
  if (!b) return;
  const { action: a, id: key } = b.dataset,
    id = Number(key);

  if (a === "payment") return billing.edit(id, dlg.open ? current : null);
  if (a === "mine" || a === "back") {
    dlg.close();
    return switchView(a === "mine" ? "zapisy" : "klient");
  }
  if (a === "nav") {
    tab = key;
    target = "";
    sub = "write";
    return panel();
  }
  if (a === "sub") {
    sub = key;
    return center();
  }
  if (a === "group") {
    dlg.close();
    tab = "comm";
    sub = "write";
    target = "g:" + id;
    return panel();
  }
  if (a === "settings") return settings();
  if (["prev", "next", "today", "month", "week"].includes(a)) {
    const d = panelDate || state.today;
    if (a === "today") panelDate = state.today;
    if (a === "month" || a === "week") monthView = a === "month";
    if (a === "next" || a === "prev") {
      const n = a === "next" ? 1 : -1;
      panelDate = monthView
        ? shift(d.slice(0, 7) + "-01", n === 1 ? 32 : -1).slice(0, 7) + "-01"
        : shift(d, n * 7);
      if (!state.user && panelDate < state.today) panelDate = state.today;
    }
    return state.user ? panel() : load();
  }
  if (a === "choose" || a === "manual") return choose(id, a === "manual");
  if (
    a === "cancel" &&
    confirm(
      id
        ? "Anulować ten termin?"
        : "Anulować wszystkie swoje przyszłe rezerwacje demo?",
    )
  ) {
    await api("cancel", { bid: id });
    return mine();
  }
  if (a === "create" || a === "edit") return editor(id);
  if (a === "manage") return manage(id);
  if (a === "messages") {
    const list = await api("messages");
    return modal(
      "<h2>Testowe SMS-y</h2>" +
        (list
          .map((m) =>
            item("<small>" + esc(m.created) + " UTC</small>" + esc(m.body)),
          )
          .join("") || "Brak wiadomości."),
    );
  }
  if (a === "history") return historyView();
  if (a === "close") {
    const rest = !!formData($("section form")).rest;
    if (
      confirm(
        rest
          ? "Odwołać ten i kolejne terminy serii?"
          : "Odwołać zajęcia i wszystkie zapisy na ten termin?",
      )
    ) {
      await api("close", { id, rest });
      dlg.close();
      await panel();
    }
  }
  if (a === "remove" && confirm("Wypisać uczestnika?")) {
    await api("remove", { id: current, bid: id });
    await panel();
    await manage(current);
  }
};

async function switchView(view) {
  profile = view === "zapisy" ? "klient" : view;
  billing.reset();
  period = null;
  for (const b of document.querySelectorAll("[data-profile]"))
    b.setAttribute("aria-pressed", String(b.dataset.profile === profile));
  history.replaceState(null, "", "#" + view);
  tab = "calendar";
  sub = "write";
  target = "";
  if (profile === "kaja") tab = "payments";
  if (profile === "rafal") tab = "home";
  if (profile !== "klient") return panel();
  staffMode = false;
  if (view === "zapisy") return mine();
  if (!state || panelDate < state.today) panelDate = null;
  return load();
}
$("#reset-demo").onclick = () => {
  if (
    confirm(
      "Przywrócić przykładowy grafik i usunąć zmiany demo z tej przeglądarki?",
    )
  ) {
    localStorage.removeItem(contactsKey);
    resetDemo();
  }
};
async function start() {
  try {
    const call = await openDemo();
    api = (action, p) => call(action, p, profile);
    for (const button of document.querySelectorAll("[data-profile]")) {
      button.disabled = false;
      button.onclick = () => switchView(button.dataset.profile);
    }
    const route = () =>
      switchView(
        ["klient", "zapisy", "kaja", "rafal"].includes(location.hash.slice(1))
          ? location.hash.slice(1)
          : "studio",
      );
    window.addEventListener("hashchange", () => {
      dlg.close();
      route();
    });
    await route();
  } catch (e) {
    main.innerHTML =
      "<p>Nie udało się otworzyć demonstracji. Sprawdź dostęp do pamięci przeglądarki i odśwież stronę.</p>";
    console.error(e);
  }
}
start();
