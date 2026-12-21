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
const [invite,secret]=location.hash.slice(1).split('!')
const [host,key]=invite.split('.')
const access=/^[a-z0-9-]{3,110}\.[a-f0-9]{48}$/.test(invite)
const testPhone='000'+String(crypto.getRandomValues(new Uint32Array(1))[0]%1000000).padStart(6,'0')
async function api(action,p={}){
 let response,data
 try{
 response=await fetch('https://'+host+'.trycloudflare.com/'+action,{method:'POST',credentials:'omit',redirect:'error',headers:{'Content-Type':'application/json','X-Om-Test':key},body:JSON.stringify(p),signal:AbortSignal.timeout(14000)})
 data=await response.json()
 }catch{throw Error('Brak połączenia z serwerem próby. Sprawdź zaproszenie i odśwież stronę.')}
 if(!response.ok)throw Error(data.error||'Sesja wygasła.')
 if(action==='book'){
 const cancel=new URL(data.url).hash.split('!')[1]
 if(!/^[a-zA-Z0-9_-]{32}$/.test(cancel))throw Error('Sprawdź rezerwację w panelu testowym.')
 data.url=location.origin+location.pathname+'#'+invite+'!'+cancel
 }
 return data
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

const fields=()=>input('Fikcyjne dane uczestnika','name','text','Test online','readonly')+input('Numer testowy','phone','tel',testPhone,'readonly')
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
const demo = () =>
  state.demo
    ? '<aside>Próba online · Zapis nie rezerwuje miejsca w studiu. SMS i e-mail są symulowane. <a href="https://zarezerwuj.pl/om-shala-joga">Prawdziwe zapisy ↗</a></aside>'
    : "";
let monthView = false,
  panelDate;
const monday = (d) =>
  shift(d, -((new Date(d + "T12:00Z").getUTCDay() + 6) % 7));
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
    '</div></div><small class="hint">Przesuń kalendarz w bok, aby zobaczyć kolejne dni.</small><div class="scroll"><div class="cal ' +
    (monthView ? "month" : "") +
    '"><div class="grid">' +
    head +
    "</div>" +
    body.map((r) => '<div class="grid">' + r + "</div>").join("") +
    "</div></div>" +
    (!rows.length ? "<p>Brak zajęć w tym okresie.</p>" : "");
  const target = $(".cal .now") || $(".cal .slot")?.parentElement;
  if (target && $(".scroll").scrollWidth > $(".scroll").clientWidth)
    $(".scroll").scrollLeft = target.offsetLeft - 12;
}
function render() {
  main.innerHTML =
    demo() +
    '<h1>Grafik zajęć</h1><p>Om Shala Joga · Chopina 13/11, Jawor · Wybierz zajęcia, aby się zapisać.</p><div id="calendar"></div>';
  calendar();
}
async function load() {
  state = await api("schedule"); if( !panelDate && state.rows.length) panelDate=state.rows[0].start.slice(0,10);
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
      fields() +

      "<small>Dane wygenerowane do próby. Kod SMS zobaczysz na ekranie.</small>" +
      submit("Pokaż kod testowy") +
      "</form>",
  );
  const f = $("#reserve");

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
    
    const p = { id, manual, ...formData(f) };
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
          "",
          'required inputmode="numeric" autocomplete="one-time-code"',
        ) +
        submit("Potwierdzam rezerwację") +
        "</form>",
    );
    $("section form").onsubmit = async (e) => {
      e.preventDefault();
      const { url } = await api("book", { ...p, ...formData(e.target) });
      modal(
        '<h2>Zapis testowy przyjęty</h2><p>Zachowaj prywatny link do sprawdzania i anulowania terminów. Każdy, kto go zna, może odwołać zapis.</p><a href="' +
          esc(url) +
          '">' +
          esc(url) +
          "</a>",
      );
      await load();
    };
  };
  await preview();
}
async function mine() {
  const list = await api("mine", { secret });
  main.innerHTML =
    "<h1>Twoje rezerwacje</h1>" +
    (list.length
      ? list
          .map((c) => item(btn("Anuluj", "cancel", c.bid) + info(c)))
          .join("") +
        (list.length > 1
          ? btn("Anuluj wszystkie terminy", "cancel", 0, "bad")
          : "")
      : "<p>Brak aktywnych terminów dla tego linku.</p>");
}
document.onclick = async (e) => {
  const b = e.target.closest("[data-action]");
  if (!b) return;
  const { action: a, id: key } = b.dataset,
    id = Number(key);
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
    return load();
  }
  if (a === "choose") return choose(id);
  if (
    a === "cancel" &&
    confirm(
      id
        ? "Anulować ten termin?"
        : "Anulować wszystkie przyszłe terminy z tego zapisu?",
    )
  ) {
    await api("cancel", { secret, bid: id });
    return mine();
  }

}
window.onhashchange=()=>location.reload()
if(access){
 main.innerHTML='<h2>Łączę z grafikiem testowym…</h2>'
 if(secret)mine();else load()
}
