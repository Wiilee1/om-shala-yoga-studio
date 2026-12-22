import writeExcelFile from "./lib/write-excel.js";
const methods = ["Gotówka", "BLIK", "Przelew", "Karta", "Inna"];
const attendance = {
  yes: "Obecność",
  no: "Nieobecność",
  unset: "Nie oznaczono",
};
const norm = (s) =>
  s
    .toLowerCase()
    .replaceAll("ł", "l")
    .normalize("NFD")
    .replace(/[\u0300-\u036f\s-]/g, "");
const kind = (b) =>
  !b.receipt
    ? "Brak wpłaty"
    : b.receipt !== b.bid
      ? "Wejście z karnetu"
      : b.kind === "pass"
        ? "Karnet 5 wejść"
        : "Jedno wejście";
const status = (b) =>
  b.cancelled
    ? "Anulowano"
    : b.cents
      ? "Zapłacono"
      : b.receipt
        ? "Z karnetu"
        : "Bez wpłaty";
const dates = (s) => s.slice(0, 10).split("-").reverse().join(".");
const when = (b) => dates(b.start) + " · " + b.start.slice(11);
const options = (items) =>
  items.map((x) => "<option>" + x + "</option>").join("");
const totals = (rows) => rows.reduce((n, r) => n + r.cents, 0);

async function exportRows(rows, month, byPayment) {
  const header = [
    "Uczestnik",
    "Telefon",
    "E-mail",
    "Termin zajęć",
    "Zajęcia",
    "Prowadzi",
    "Obecność",
    "Status",
    "Rozliczenie",
    "Kwota (zł)",
    "Metoda",
    "Data wpłaty",
    "Wpisano jako",
    "Notatka",
    "Nr zapisu",
    "Nr wpłaty",
  ];
  const date = (s, format) => ({
    value: new Date(s + "Z"),
    type: Date,
    format,
  });
  const data = [
    header.map((value) => ({
      value,
      fontWeight: "bold",
      backgroundColor: "#004541",
      color: "#FFFFFF",
      height: 26,
    })),
  ];
  for (const b of rows) {
    data.push(
      [
        b.name,
        b.phone,
        b.email,
        date(b.start, "dd.mm.yyyy hh:mm"),
        b.title,
        b.teacher,
        b.cancelled ? "—" : attendance[b.attendance],
        status(b),
        kind(b),
        { type: Number, value: b.cents / 100, format: "#,##0.00" },
        b.method || "",
        b.paid ? date(b.paid + "T00:00", "dd.mm.yyyy") : null,
        b.recordedBy || "",
        b.note || "",
        String(b.bid),
        b.receipt ? String(b.receipt) : "",
      ].map((v) => (typeof v === "string" ? { type: String, value: v } : v)),
    );
  }
  await writeExcelFile(data, {
    sheet: "Rozliczenia",
    stickyRowsCount: 1,
    autoFilter: {
      from: { row: 1, column: 1 },
      to: { row: data.length, column: header.length },
    },
    columns: [
      25, 17, 34, 24, 32, 19, 21, 19, 24, 18, 16, 19, 18, 38, 16, 16,
    ].map((width) => ({ width })),
  }).toFile(
    "Om-Shala-demo-" + (byPayment ? "wplaty-" : "zajecia-") + month + ".xlsx",
  );
}

export function paymentTools({
  api,
  state,
  esc,
  money,
  fmt,
  modal,
  dlg,
  manage,
  btn,
  warn,
}) {
  let filters;
  const reset = () => {
    filters = { month: "", byPayment: false, status: "", method: "", q: "" };
  };
  reset();
  function badge(b) {
    const label = b.cents
      ? money(b.cents) + " · " + b.method
      : b.receipt
        ? "Karnet · " + b.used + "/5"
        : "Dodaj wpłatę";
    return btn(
      esc(label),
      "payment",
      b.bid,
      "pay-badge " + (b.receipt ? "settled" : ""),
    );
  }
  async function show() {
    const root = document.querySelector("#workspace");
    filters.month ||= state().today.slice(0, 7);
    root.innerHTML = `<div class="bar pay-title"><h2>Płatności</h2><button class="primary" id="to-excel">Pobierz Excel ↓</button></div>
   <div class="pay-filters">
    <label>Okres według<select id="pay-by"><option value="class">Daty zajęć</option><option value="cash">Daty wpłaty</option></select></label>
    <label>Miesiąc<input type="month" id="pay-month" min="2000-01" max="2100-12" required></label>
    <label class="find-pay">Szukaj<input type="search" id="pay-q" placeholder="Nazwisko, telefon lub zajęcia"></label>
    <label>Status<select id="pay-status"><option value="">Wszystkie</option><option value="open">Bez wpłaty</option><option value="paid">Zapłacono</option><option value="visit">Z karnetu</option><option value="cancel">Anulowano</option></select></label>
    <label>Metoda<select id="pay-method"><option value="">Wszystkie</option>${options(methods)}</select></label>
   </div>
   <div id="pay-summary"></div><div id="pay-results"></div>`;
    const el = (id) => root.querySelector("#" + id);
    const month = el("pay-month"),
      by = el("pay-by"),
      search = el("pay-q"),
      statusFilter = el("pay-status"),
      method = el("pay-method"),
      download = el("to-excel");
    month.value = filters.month;
    by.value = filters.byPayment ? "cash" : "class";
    search.value = filters.q;
    statusFilter.value = filters.status;
    method.value = filters.method;
    let all = [],
      rows = [];
    const refresh = async () => {
      if (
        !month.value ||
        !month.validity.valid ||
        !/^\d{4}-\d{2}$/.test(month.value)
      ) {
        month.value = filters.month;
        return;
      }
      filters.month = month.value;
      filters.byPayment = by.value === "cash";
      for (const v of ["open", "visit"])
        statusFilter.querySelector('[value="' + v + '"]').disabled =
          filters.byPayment;
      all = await api("ledger", filters);
      render();
    };
    function render() {
      filters.status = statusFilter.value;
      filters.method = method.value;
      filters.q = search.value;
      const q = norm(filters.q);
      rows = all.filter((b) => {
        const key = b.cancelled
          ? "cancel"
          : b.cents
            ? "paid"
            : b.receipt
              ? "visit"
              : "open";
        return (
          (!filters.status || key === filters.status) &&
          (!filters.method || filters.method === b.method) &&
          (!q ||
            norm(
              [b.name, b.phone, b.email, b.title, b.teacher, b.note].join(" "),
            ).includes(q))
        );
      });
      download.disabled = !rows.length;
      const counts = [
        ["Suma wpłat", money(totals(rows))],
        ["Wpłaty", rows.filter((b) => b.cents).length],
        ["Z karnetu", rows.filter((b) => b.receipt && !b.cents).length],
        ["Bez wpłaty", rows.filter((b) => !b.receipt).length],
      ];
      el("pay-summary").innerHTML =
        '<div class="pay-totals">' +
        (filters.byPayment ? counts.slice(0, 2) : counts)
          .map(
            ([label, n]) =>
              "<div><small>" + label + "</small><b>" + n + "</b></div>",
          )
          .join("") +
        '</div><p class="pay-caption">' +
        (filters.byPayment
          ? "Wpłaty otrzymane w wybranym miesiącu."
          : "Zapisy na wybrany miesiąc. Wpłata za karnet liczy się tylko raz.") +
        " Excel obejmuje widoczne wyniki (" +
        rows.length +
        ").</p>";
      el("pay-results").innerHTML = rows.length
        ? `<div class="payment-table"><div class="pay-row pay-head"><span>Uczestnik</span><span>Termin i zajęcia</span><span>Rozliczenie</span><span>Wpłata</span><span></span></div>` +
          rows
            .map((b) => {
              const detail = b.cents
                ? money(b.cents)
                : b.receipt
                  ? "Z karnetu"
                  : "Bez wpłaty";
              return `<div class="pay-row" data-booking="${b.bid}">
        <div><b>${esc(b.name)}</b><small>${esc(b.phone)}</small></div>
        <div class="class-info"><b>${when(b)}</b><small>${esc(b.title)} · ${esc(b.teacher)}</small></div>
        <div class="pay-status"><span class="pay-pill ${b.cancelled ? "cancelled" : b.receipt ? "settled" : ""}">${detail}</span><small>${b.cancelled ? "Anulowano zapis" : b.receipt ? kind(b) + (b.kind === "pass" ? " · " + b.used + "/5" : "") : attendance[b.attendance]}</small></div>
        <div class="pay-method">${b.paid ? esc(b.method) + "<small>" + dates(b.paid) + "</small>" : "—"}</div>
        ${btn(b.receipt ? "Szczegóły" : "Dodaj wpłatę", "payment", b.bid)}
      </div>`;
            })
            .join("") +
          "</div>"
        : '<div class="pay-empty">Brak wyników. Zmień miesiąc lub filtry.</div>';
    }
    search.oninput = method.onchange = statusFilter.onchange = render;
    month.onchange = refresh;
    by.onchange = () => {
      statusFilter.value = "";
      return refresh();
    };
    download.onclick = async () => {
      download.disabled = true;
      try {
        await exportRows(rows, filters.month, filters.byPayment);
      } catch (e) {
        console.error(e);
        warn("Nie udało się utworzyć pliku Excel.");
      } finally {
        download.disabled = !rows.length;
      }
    };
    await refresh();
  }
  async function edit(bid, fromClass) {
    const b = await api("receipt", { bid });
    const visit = b.receipt && b.receipt !== bid;
    const available = b.passes.filter((p) => p.used < 5 || p.bid === b.receipt);
    const use = available.length && !b.cancelled;
    modal(`<h2>${b.receipt ? "Rozliczenie" : "Dodaj wpłatę"}</h2><b>${esc(b.name)}</b><p>${esc(b.title)} · ${esc(b.teacher)}<br>${when(b)}</p>
    ${b.cancelled ? "<aside>Zapis anulowany. Wpłata pozostaje w zestawieniu do czasu ręcznej korekty.</aside>" : ""}
    <form id="receipt-form">
    <label>Rodzaj rozliczenia<select name="kind">
    ${use ? '<option value="visit">Wejście z karnetu</option>' : ""}
    <option value="single">Jedno wejście</option>
    ${b.eligible ? '<option value="pass">Karnet miesięczny · 5 wejść</option>' : ""}
    </select></label>
    <div id="pass-choice"><label>Wybierz karnet<select name="receipt">${available.map((p) => '<option value="' + p.bid + '">' + dates(p.paid) + " · " + money(p.cents) + " · wykorzystano " + p.used + "/5</option>").join("")}</select></label><small>To wejście nie zwiększy sumy wpłat.</small></div>
    <div id="cash-fields">
    <label>Kwota w zł<input name="amount" inputmode="decimal" type="text" required maxlength="9" placeholder="0,00"></label>
    <label>Metoda płatności<select name="method" required><option value="">Wybierz metodę</option>${options(methods)}</select></label>
    <label>Data wpłaty<input name="paid" type="date" required max="${state().today}" value="${b.paid || state().today}"></label>
    <label>Notatka (opcjonalnie)<input name="note" maxlength="180" placeholder="Np. zaliczka lub numer przelewu" value="${esc(b.note || "")}"></label>
    </div>
    ${b.receipt ? "<small>Wpłatę zapisano jako " + esc(b.recordedBy) + " · nr " + b.receipt + "</small>" : ""}
    <button class="primary">Zapisz wpłatę</button>
    ${b.receipt ? '<button class="bad" type="button" id="remove-receipt">' + (visit ? "Odłącz wejście" : "Usuń błędny wpis") + "</button>" : ""}
    ${fromClass ? '<button type="button" id="back-people">Wróć do uczestników</button>' : ""}
    </form>`);
    const f = dlg.querySelector("#receipt-form"),
      fields = f.elements;
    fields.kind.value = visit ? "visit" : b.kind || (use ? "visit" : "single");
    if (visit) fields.receipt.value = b.receipt;
    fields.method.value = b.method || "";
    const update = () => {
      const chosen = fields.kind.value;
      const linked = chosen === "visit";
      f.querySelector("#pass-choice").hidden = !linked;
      f.querySelector("#cash-fields").hidden = linked;
      for (const input of f.querySelectorAll(
        "#cash-fields input,#cash-fields select",
      ))
        input.disabled = linked;
      fields.amount.value =
        chosen === b.kind && b.cents
          ? (b.cents / 100).toFixed(2).replace(".", ",")
          : chosen === "pass"
            ? "278,00"
            : b.eligible
              ? "71,00"
              : "";
      f.querySelector("button.primary").textContent = linked
        ? "Rozlicz z karnetu"
        : "Zapisz wpłatę";
    };
    update();
    fields.kind.onchange = update;
    const finish = async () => {
      if (fromClass) return manage(fromClass);
      dlg.close();
      await show();
    };
    if (fromClass)
      f.querySelector("#back-people").onclick = () => manage(fromClass);
    if (b.receipt)
      f.querySelector("#remove-receipt").onclick = async () => {
        if (
          !confirm(
            visit
              ? "Odłączyć to wejście od karnetu?"
              : "Usunąć wpis z zestawienia? Ta czynność nie zwraca pieniędzy.",
          )
        )
          return;
        await api("saveReceipt", { bid, kind: "clear" });
        await finish();
      };
    f.onsubmit = async (e) => {
      e.preventDefault();
      const p = Object.fromEntries(new FormData(f));
      if (
        p.kind !== "visit" &&
        !/^\d{1,6}([.,]\d{1,2})?$/.test(p.amount.trim())
      )
        return warn("Podaj kwotę z dokładnością do grosza.");
      const cents = Math.round(Number(p.amount?.replace(",", ".")) * 100);
      if (p.kind !== "visit" && cents < 1)
        return warn("Kwota musi być większa od zera.");
      await api("saveReceipt", {
        ...p,
        bid,
        cents,
        receipt: Number(p.receipt),
      });
      await finish();
    };
  }
  return { show, edit, badge, reset };
}
