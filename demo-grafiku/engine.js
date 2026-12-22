// Shared scheduling rules. The caller supplies the authenticated identity and
// runs each operation in one SQLite transaction. Payment and message data stay private.
const warsaw = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Warsaw",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});
export function localTime(date = new Date()) {
  return warsaw.format(date).replace(" ", "T");
}
export function selection(rows) {
  return JSON.stringify(
    rows.map(({ id, start, minutes, teacher, title }) => [
      id,
      start,
      minutes,
      teacher,
      title,
    ]),
  );
}
export function initialize({
  db,
  query,
  one,
  run,
  tx,
  seed,
  origin,
  ownerEmail,
}) {
  const live = false,
    pilot = false,
    emailEnabled = false;
  const token = () => crypto.randomUUID().replaceAll("-", "");
  function notifyOwner(event, rows) {
    if (!ownerEmail || live) return;
    const details = rows
      .map((c) => {
        const slot = get(c.id);
        return (
          label(slot) +
          " · zajęte maty " +
          (slot.cap - slot.free) +
          "/" +
          slot.cap
        );
      })
      .join("\n");
    sms(ownerEmail, "[TEST] Om Shala · " + event + "\n" + details, "email");
  }
  db.exec(`
CREATE TABLE IF NOT EXISTS staff(login TEXT PRIMARY KEY,hash TEXT,teacher TEXT);
CREATE TABLE IF NOT EXISTS classes(id INTEGER PRIMARY KEY,series TEXT,title TEXT,start TEXT,minutes INTEGER,teacher TEXT,cap INTEGER,off INTEGER DEFAULT 0);
CREATE UNIQUE INDEX IF NOT EXISTS slot ON classes(start) WHERE off=0;
CREATE TABLE IF NOT EXISTS clients(phone TEXT PRIMARY KEY,name TEXT);
CREATE TABLE IF NOT EXISTS bookings(id INTEGER PRIMARY KEY,cid INTEGER REFERENCES classes,phone TEXT REFERENCES clients,secret TEXT,cancelled INTEGER DEFAULT 0,reminded INTEGER DEFAULT 0);
CREATE UNIQUE INDEX IF NOT EXISTS reserved ON bookings(cid,phone) WHERE cancelled=0;
CREATE TABLE IF NOT EXISTS preferences(id INTEGER PRIMARY KEY,confirmation INTEGER,reminder INTEGER,hours INTEGER,changes INTEGER,cancellation INTEGER);
INSERT OR IGNORE INTO preferences VALUES(1,1,1,24,1,1);
CREATE TABLE IF NOT EXISTS sms(id INTEGER PRIMARY KEY,phone TEXT,body TEXT,state TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP);`);
  function check(ok, msg = "Sprawdź dane formularza.") {
    if (!ok) throw new Error(msg, { cause: 400 });
  }
  function str(v, max = 48) {
    check(
      typeof v === "string" &&
        v.trim() &&
        v.length <= max &&
        !/[\x00-\x1f]/.test(v),
    );
    return v.trim();
  }
  function num(v, max) {
    check(Number.isInteger(v) && v >= 1 && v <= max);
    return v;
  }
  const pad = (n) => String(n).padStart(2, "0"),
    day = (d) =>
      [d.getUTCFullYear(), pad(d.getUTCMonth() + 1), pad(d.getUTCDate())].join(
        "-",
      );
  // Class start times are stored as Warsaw wall time, independent of server timezone.
  const now = () => +new Date(localTime() + "Z");
  const instant = (s) => +new Date(s + "Z");
  function add(s, n) {
    const d = new Date(s + "T12:00Z");
    d.setUTCDate(d.getUTCDate() + n);
    return day(d);
  }
  const today = () => localTime().slice(0, 10),
    label = (c) =>
      c.start.replace("T", " ") + " · " + c.title + " · " + c.teacher;
  function dates(start, end) {
    check(
      /^\d{4}-\d\d-\d\d$/.test(start) &&
        add(start, 0) === start &&
        end >= start &&
        end <= add(start, 364) &&
        add(end, 0) === end,
    );
    const list = [];
    for (let d = start; d <= end; d = add(d, 7)) list.push(d);
    return list;
  }
  function create(p) {
    const series = token(),
      title = str(p.title),
      teacher = str(p.teacher),
      cap = num(p.cap ?? 6, 100),
      minutes = num(p.minutes, 240);
    check(/^\d\d:\d\d$/.test(p.time));
    for (const date of dates(p.date, p.end || p.date)) {
      const start = date + "T" + p.time,
        t = new Date(start + "Z");
      check(
        +t > now() &&
          day(t) === date &&
          pad(t.getUTCHours()) + ":" + pad(t.getUTCMinutes()) === p.time,
        "Wybierz przyszły termin.",
      );
      const end = +t + minutes * 60000;
      check(
        !query(
          "SELECT start,minutes FROM classes WHERE off=0 AND start>=? AND start<?",
          add(date, -1),
          add(date, 2),
        ).some(
          (c) =>
            instant(c.start) < end && instant(c.start) + c.minutes * 60000 > +t,
        ),
        "Sala jest zajęta w dniu " + date + ". Nie dodano żadnego terminu.",
      );
      run(
        "INSERT INTO classes(series,title,start,minutes,teacher,cap) VALUES(?,?,?,?,?,?)",
        series,
        title,
        start,
        minutes,
        teacher,
        cap,
      );
    }
  }
  if (!one("SELECT login FROM staff"))
    tx(() => {
      const list = [
        ["studio", null],
        ["kaja", "Kaja"],
        ["rafal", "Rafał"],
      ];

      for (const [login, t] of list)
        run("INSERT INTO staff VALUES(?,?,?)", login, "", t);
      if (seed)
        for (const [dow, ...times] of [
          [2, "17:00", "19:00"],
          [3, "08:30", "10:30", "18:15"],
          [4, "06:00", "08:30", "17:00", "19:00"],
          [5, "18:00"],
        ]) {
          for (const time of times) {
            let date = add(
              today(),
              (dow - new Date(today() + "T12:00Z").getUTCDay() + 7) % 7,
            );
            if (instant(date + "T" + time) <= now()) date = add(date, 7);
            const r = time.startsWith("18");
            create({
              date,
              time,
              end: add(date, 77),
              minutes: 90,
              title: r ? "Joga z Rafałem" : "Hatha Joga",
              teacher: r ? "Rafał" : "Kaja",
            });
          }
        }
    });
  run("INSERT OR IGNORE INTO staff VALUES('estera','','Estera')");
  const select =
    "SELECT c.*,cap-(SELECT count(*) FROM bookings b WHERE cid=c.id AND cancelled=0) free FROM classes c ";
  function get(id) {
    const c = one(select + "WHERE c.id=?", num(id, 1e9));
    check(c, "Brak zajęć.");
    return c;
  }
  const future = (c) => !c.off && c.start > localTime();
  function quote(p) {
    const c = get(p.id);
    check(future(c), "Termin jest już niedostępny.");
    return dates(c.start.slice(0, 10), p.end || c.start.slice(0, 10)).map(
      (date) => {
        const start = date + c.start.slice(10);
        const row = one(select + "WHERE series=? AND start=?", c.series, start);
        return row && !row.off ? row : { start, free: 0, off: 1 };
      },
    );
  }
  const preferences = () => one("SELECT * FROM preferences WHERE id=1");
  const plain = (s) =>
    s
      .toLowerCase()
      .replaceAll("ł", "l")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
  // Migracja istniejącej bazy. Zachowujemy liczniki po usunięciu treści wiadomości.
  function ascii(body) {
    return body
      .replaceAll("•", "-")
      .replaceAll("·", "-")
      .replaceAll("Ł", "L")
      .replaceAll("ł", "l")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
  }
  function segments(text) {
    const unicode = /[^a-zA-Z0-9 !"#$%&'()*+,./:;<=>?@_\n\r^{}\\[\]~|€-]/.test(
      text,
    );
    const widths = Array.from(text, (c) =>
      unicode ? c.length : /[\^{}\\[\]~|€]/.test(c) ? 2 : 1,
    );
    if (widths.reduce((a, b) => a + b, 0) <= (unicode ? 70 : 160)) return 1;
    let count = 1,
      size = 0;
    for (const w of widths) {
      if (size + w > (unicode ? 67 : 153)) {
        count++;
        size = 0;
      }
      size += w;
    }
    return count;
  }
  const config = () => one("SELECT rate,budget FROM delivery WHERE id=1");
  const localStamp = (s) =>
    localTime(new Date(s + "Z"))
      .slice(0, 16)
      .replace("T", " ");
  tx(() => {
    db.exec(`CREATE TABLE IF NOT EXISTS delivery(id INTEGER PRIMARY KEY, rate INTEGER,budget INTEGER);
 INSERT OR IGNORE INTO delivery VALUES(1,9.23,0);
 CREATE TABLE IF NOT EXISTS alerts(person TEXT PRIMARY KEY,channel TEXT);
 CREATE TABLE IF NOT EXISTS addresses(person TEXT PRIMARY KEY,email TEXT,phone TEXT);
 CREATE TABLE IF NOT EXISTS templates(id INTEGER PRIMARY KEY,name TEXT,channel TEXT,body TEXT);
 CREATE TABLE IF NOT EXISTS campaigns(stamp TEXT PRIMARY KEY,created INTEGER);
 CREATE TABLE IF NOT EXISTS arrivals(client TEXT PRIMARY KEY,month TEXT);`);
    if (
      !one(
        "SELECT 1 FROM pragma_table_info('bookings') WHERE name='attendance'",
      )
    ) {
      db.exec(`ALTER TABLE bookings ADD COLUMN attendance TEXT NOT NULL DEFAULT 'unset';
 ALTER TABLE sms ADD COLUMN channel TEXT DEFAULT 'sms';
 ALTER TABLE sms ADD COLUMN parts INTEGER DEFAULT 0;
 ALTER TABLE sms ADD COLUMN cost INTEGER DEFAULT 0;
 ALTER TABLE sms ADD COLUMN period TEXT;
 CREATE INDEX sms_period ON sms(period);
 CREATE INDEX booking_class ON bookings(cid);
 CREATE INDEX class_dates ON classes(start);`);
      for (const m of query("SELECT * FROM sms")) {
        const parts = segments(m.body);
        run(
          "UPDATE sms SET parts=?,cost=?,period=? WHERE id=?",
          parts,
          parts * 21,
          localStamp(m.created).slice(0, 7),
          m.id,
        );
      }
      run(
        "INSERT INTO templates(name,channel,body) VALUES(?,?,?)",
        "Informacja dla grupy",
        "sms",
        "Om Shala: {zajecia}, {data} o {godzina}. Prowadzi {prowadzacy}. Do zobaczenia!",
      );
      run(
        "INSERT INTO templates(name,channel,body) VALUES(?,?,?)",
        "Przypomnienie o zajęciach",
        "email",
        "Dzień dobry! Przypominamy o zajęciach {zajecia} w dniu {data} o {godzina}. Prowadzi {prowadzacy}. Do zobaczenia w Om Shala!",
      );
    }
  });

  db.exec(`CREATE TABLE IF NOT EXISTS accounts(email TEXT PRIMARY KEY,phone TEXT UNIQUE REFERENCES clients(phone));
  CREATE INDEX IF NOT EXISTS client_bookings ON bookings(phone,cancelled);
  CREATE INDEX IF NOT EXISTS contact_email ON addresses(email);
  CREATE INDEX IF NOT EXISTS schedule_window ON classes(off,start);`);
  if (seed)
    tx(() => {
      [
        "Test lokalny",
        "Anna Brzoza",
        "Jan Klon",
        "Marta Sosna",
        "Julia Buk",
        "Piotr Dąb",
        "Ewa Lipa",
      ].forEach((name, i) => {
        const phone = String(i).padStart(9, "0");
        run("INSERT INTO clients VALUES(?,?)", phone, name);
        run("INSERT INTO arrivals VALUES(?,?)", phone, today().slice(0, 7));
      });
      for (let i = -6; i <= 7; i++) {
        const date = add(today(), i);
        if (!one("SELECT id FROM classes WHERE start LIKE ?", date + "%"))
          run(
            "INSERT INTO classes(series,title,start,minutes,teacher,cap) VALUES(?,?,?,?,?,?)",
            token(),
            "Joga łagodna",
            date + "T17:00",
            75,
            "Kaja",
            10,
          );
      }
      for (const c of query("SELECT * FROM classes ORDER BY start")) {
        for (let j = 0; j < 2 + (c.id % 4); j++)
          run(
            "INSERT INTO bookings(cid,phone,secret,attendance) VALUES(?,?,?,?)",
            c.id,
            String(
              c.start < today() && j === 0 ? 0 : 1 + ((c.id + j) % 6),
            ).padStart(9, "0"),
            token(),
            c.start < today() ? (j === 3 ? "no" : "yes") : "unset",
          );
      }
    });
  db.run(
    "CREATE TABLE IF NOT EXISTS client_names(phone TEXT PRIMARY KEY REFERENCES clients(phone),firstName TEXT,lastName TEXT)",
  );
  // Existing demos used a single full name. Split only when no structured name exists.
  for (const person of query(
    "SELECT clients.phone,name FROM clients LEFT JOIN client_names USING(phone) WHERE firstName IS NULL",
  )) {
    const [first, ...rest] = person.name.trim().split(/\s+/);
    run(
      "INSERT INTO client_names VALUES(?,?,?)",
      person.phone,
      first,
      rest.join(" "),
    );
    if (seed && /^00000000[0-6]$/.test(person.phone))
      run(
        "INSERT OR IGNORE INTO addresses VALUES(?,?,?)",
        "c:" + person.phone,
        "demo" + person.phone.slice(-1) + "@example.org",
        person.phone,
      );
  }
  // One receipt per purchase. A pass redemption links to that receipt without adding revenue.
  db.exec(`CREATE TABLE IF NOT EXISTS receipts (
    bid INTEGER PRIMARY KEY REFERENCES bookings(id),
    kind TEXT NOT NULL, cents INTEGER NOT NULL, method TEXT NOT NULL,
    paid TEXT NOT NULL, note TEXT NOT NULL, recordedBy TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS pass_visits (
    bid INTEGER PRIMARY KEY REFERENCES bookings(id),
    receipt INTEGER NOT NULL REFERENCES receipts(bid)
  );
  CREATE INDEX IF NOT EXISTS pass_receipt ON pass_visits(receipt);`);
  const ledger = `SELECT b.id bid,b.cid,b.cancelled,b.phone,b.attendance,u.name,coalesce(a.email,'') email,
    c.start,c.teacher,c.title,r.bid receipt,r.kind,r.method,r.paid,r.note,r.recordedBy,
    CASE WHEN r.bid=b.id THEN r.cents ELSE 0 END cents,
    CASE WHEN r.kind='pass' THEN
      (SELECT count(*) FROM bookings x LEFT JOIN pass_visits v ON v.bid=x.id
       WHERE x.cancelled=0 AND (x.id=r.bid OR v.receipt=r.bid))
    END used
    FROM bookings b JOIN clients u ON b.phone=u.phone JOIN classes c ON c.id=b.cid
    LEFT JOIN addresses a ON a.person='c:'||b.phone
    LEFT JOIN pass_visits pv ON pv.bid=b.id
    LEFT JOIN receipts r ON r.bid=coalesce(pv.receipt,b.id) `;
  if (seed)
    tx(() => {
      const samples = query(
        ledger +
          "WHERE c.teacher='Kaja' AND c.start < ? AND c.start >= ? ORDER BY c.start DESC,b.id LIMIT 9",
        add(today(), 1),
        today().slice(0, 7),
      );
      samples.forEach((b, i) => {
        if (i % 3 !== 0)
          run(
            "INSERT INTO receipts VALUES(?,?,?,?,?,?,?)",
            b.bid,
            "single",
            7100,
            ["Gotówka", "BLIK", "Przelew"][i % 3],
            b.start.slice(0, 10),
            "",
            "Kaja",
          );
      });
    });
  function payments(action, p, user) {
    const scope = user.teacher ? " AND c.teacher=?" : "";
    const params = user.teacher ? [user.teacher] : [];
    if (action === "ledger") {
      check(/^\d{4}-(0[1-9]|1[012])$/.test(p.month));
      const date = p.byPayment ? "r.paid" : "c.start";
      return query(
        ledger +
          `WHERE ${date} LIKE ? AND (b.cancelled=0 OR r.bid=b.id)` +
          scope +
          (p.byPayment
            ? " AND r.bid=b.id ORDER BY r.paid DESC, c.start DESC"
            : " ORDER BY CASE WHEN c.start LIKE ? THEN 0 WHEN c.start<? THEN 1 ELSE 2 END, abs(julianday(c.start)-julianday(?)),u.name"),
        p.month + "%",
        ...params,
        ...(p.byPayment ? [] : [today() + "%", today(), today()]),
      );
    }
    const b = one(ledger + "WHERE b.id=?" + scope, num(p.bid, 1e9), ...params);
    check(b && (!b.cancelled || b.cents), "Nie znaleziono zapisu na zajęcia.");
    const eligible = b.teacher === "Kaja" && !/nidr/i.test(b.title);
    const passes = eligible
      ? query(
          ledger +
            `WHERE b.phone=? AND c.teacher=? AND c.start LIKE ? AND r.kind='pass' AND r.bid=b.id AND b.id<>? ORDER BY r.paid DESC`,
          b.phone,
          b.teacher,
          b.start.slice(0, 7) + "%",
          b.bid,
        )
      : [];
    if (action === "receipt") return { ...b, eligible, passes };
    check(action === "saveReceipt");
    const hasVisits = one("SELECT bid FROM pass_visits WHERE receipt=?", b.bid);
    check(
      !hasVisits || p.kind === "pass",
      "Najpierw odłącz pozostałe wejścia z tego karnetu.",
    );
    run("DELETE FROM pass_visits WHERE bid=?", b.bid);
    if (p.kind === "clear" || p.kind === "visit") {
      run("DELETE FROM receipts WHERE bid=?", b.bid);
      if (p.kind === "visit") {
        const pass = passes.find((x) => x.bid === p.receipt);
        check(
          !b.cancelled && pass && (pass.used < 5 || pass.bid === b.receipt),
          "Brak dostępnych wejść na tym karnecie.",
        );
        run("INSERT INTO pass_visits VALUES(?,?)", b.bid, pass.bid);
      }
      return {};
    }
    check(
      p.kind === "single" || (p.kind === "pass" && eligible),
      "Sprawdź rodzaj płatności.",
    );
    check(["Gotówka", "BLIK", "Przelew", "Karta", "Inna"].includes(p.method));
    check(
      /^\d{4}-\d{2}-\d{2}$/.test(p.paid) &&
        add(p.paid, 0) === p.paid &&
        p.paid <= today(),
      "Podaj datę otrzymania wpłaty.",
    );
    const cents = num(p.cents, 99999999);
    run(
      `INSERT INTO receipts VALUES(?,?,?,?,?,?,?)
      ON CONFLICT(bid) DO UPDATE SET kind=excluded.kind,cents=excluded.cents,method=excluded.method,
        paid=excluded.paid,note=excluded.note,recordedBy=excluded.recordedBy`,
      b.bid,
      p.kind,
      cents,
      p.method,
      p.paid,
      p.note.trim() ? str(p.note, 180) : "",
      user.teacher || "Studio",
    );
    return {};
  }
  function usage(month) {
    return one(
      "SELECT count(*) messages,coalesce(sum(parts),0) parts,coalesce(sum(cost),0) cost FROM sms WHERE period=? AND channel='sms' AND state NOT IN ('blocked','failed','expired')",
      month,
    );
  }
  function sms(phone, body, channel = "sms") {
    const period = today().slice(0, 7),
      { rate, budget } = config();
    if (channel === "sms") body = ascii(body);
    const parts = channel === "sms" ? segments(body) : 0,
      cost = parts * rate;
    const blocked = cost && budget && usage(period).cost + cost > budget + 1e-7;
    if (blocked && body.startsWith("Om Shala - Kod rezerwacji:"))
      check(false, "Wyczerpano limit SMS. Skontaktuj się ze studiem.");
    run(
      "INSERT INTO sms(phone,body,state,parts,cost,period,channel) VALUES(?,?,?,?,?,?,?)",
      phone,
      body,
      blocked ? "blocked" : live ? "pending" : "demo",
      parts,
      cost,
      period,
      channel,
    );
  }
  function report(month, teacher = null) {
    check(/^\d{4}-(0[1-9]|1[012])$/.test(month));
    const rows = query(
      select + "WHERE start>=? AND start<? ORDER BY start",
      month + "-01",
      month + "-32",
    ).filter((c) => !teacher || c.teacher === teacher);
    const ended = rows.filter(
      (c) => !c.off && instant(c.start) + c.minutes * 60000 <= now(),
    );
    const sum = (arr, key) => arr.reduce((s, c) => s + c[key], 0);
    const stats = one(
      `SELECT count(DISTINCT b.phone) FILTER(WHERE cancelled=0) participants,count(*) FILTER(WHERE cancelled=1) cancelled,count(*) FILTER(WHERE cancelled=0) booked,
 count(*) FILTER(WHERE cancelled=0 AND attendance='yes') present,count(*) FILTER(WHERE cancelled=0 AND attendance='no') absent,
 count(*) FILTER(WHERE cancelled=0 AND attendance='unset' AND c.start<?) missing
 FROM bookings b JOIN classes c ON c.id=b.cid WHERE c.start LIKE ? AND (? IS NULL OR c.teacher=?)`,
      localTime(),
      month + "%",
      teacher,
      teacher,
    );
    const capacity = sum(ended, "cap"),
      taken = capacity - sum(ended, "free");
    const groups = Object.create(null);
    for (const c of ended) {
      const g = (groups[c.teacher] ??= { n: 0, cap: 0, taken: 0 });
      g.n++;
      g.cap += c.cap;
      g.taken += c.cap - c.free;
    }
    return {
      ...stats,
      capacity,
      taken,
      groups,
      ended: ended.length,
      scheduled: rows.filter((c) => !c.off).length,
      off: rows.filter((c) => c.off).length,
      clients: teacher
        ? null
        : one("SELECT count(*) n FROM arrivals WHERE month=?", month).n,
      usage: teacher ? null : usage(month),
      errors: teacher
        ? null
        : one(
            "SELECT count(*) n FROM sms WHERE period=? AND state IN ('failed','unknown','expired','blocked')",
            month,
          ).n,
    };
  }
  function addressList() {
    return [
      ...query(
        "SELECT 'c:'||c.phone person,name,c.phone,coalesce(a.email,'') email FROM clients c LEFT JOIN addresses a ON a.person='c:'||c.phone ORDER BY name",
      ),
      ...query(
        "SELECT 's:'||s.login person,teacher name,coalesce((SELECT channel FROM alerts WHERE person='s:'||s.login),'') alert,coalesce(phone,'') phone,coalesce(email,'') email FROM staff s LEFT JOIN addresses a ON a.person='s:'||s.login WHERE teacher IS NOT NULL",
      ),
    ];
  }
  function alertTeacher(c, action) {
    const rows = query(
      "SELECT DISTINCT a.phone,a.email,x.channel FROM staff s JOIN addresses a ON a.person='s:'||s.login JOIN alerts x ON x.person=a.person WHERE s.teacher=?",
      c.teacher,
    );
    for (const x of rows) {
      if (x.channel === "email" && live && !emailEnabled) continue;
      const slot = get(c.id);
      sms(
        x.channel === "sms" ? x.phone : x.email,
        "Om Shala - " +
          action +
          ": " +
          label(c) +
          " (" +
          (slot.cap - slot.free) +
          "/" +
          slot.cap +
          ")",
        x.channel,
      );
    }
  }
  function messageText(body) {
    check(
      typeof body === "string" &&
        body.trim() &&
        body.length <= 1000 &&
        !/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(body),
    );
    return body.trim().replaceAll("\r\n", "\n");
  }
  function messagePlan(p) {
    const channel = p.channel;
    check(channel === "sms" || channel === "email");
    check(
      channel === "sms" || !live || emailEnabled,
      "Brak konfiguracji e-mail.",
    );
    const c = p.id ? get(p.id) : null;
    let contacts = addressList();
    if (c) {
      check(!c.off, "Zajęcia odwołane.");
      const enrolled = new Set(
        query(
          "SELECT phone FROM bookings WHERE cid=? AND cancelled=0",
          c.id,
        ).map((b) => b.phone),
      );
      contacts = contacts.filter(
        (x) => x.person.startsWith("c:") && enrolled.has(x.phone),
      );
    } else contacts = contacts.filter((x) => x.person === p.person);
    const recipients = [
      ...new Set(
        contacts
          .map((x) => (channel === "sms" ? x.phone : x.email))
          .filter(Boolean),
      ),
    ].sort();
    const tags = c
      ? {
          data: c.start.slice(0, 10),
          godzina: c.start.slice(11),
          zajecia: c.title,
          prowadzacy: c.teacher,
        }
      : {};
    let body = messageText(p.body).replace(
      /\{(data|godzina|zajecia|prowadzacy)\}/g,
      (_, k) => {
        check(c, "Do pól zajęć wybierz grupę.");
        return tags[k];
      },
    );
    if (channel === "sms") body = ascii(body);
    const parts = channel === "sms" ? segments(body) : 0;
    check(parts <= 10, "Skróć SMS do 10 części.");
    const { rate, budget } = config(),
      cost = parts * rate * recipients.length;
    const over = Boolean(
      cost && budget && usage(today().slice(0, 7)).cost + cost > budget + 1e-7,
    );
    const stamp = JSON.stringify([
      p.nonce,
      body,
      channel,
      recipients,
      c?.id,
      cost,
    ]);
    return {
      recipients,
      preview: {
        body,
        count: recipients.length,
        skipped: contacts.length - recipients.length,
        parts,
        cost,
        over,
        stamp,
      },
    };
  }
  function communication(a, p) {
    if (a === "inbox")
      return {
        ownerSimulation: !!ownerEmail,
        contacts: addressList(),
        templates: query("SELECT * FROM templates ORDER BY name"),
        settings: config(),
        usage: usage(today().slice(0, 7)),
        emailEnabled: !live || emailEnabled,
        log: query(
          "SELECT * FROM sms WHERE body<>'' ORDER BY id DESC LIMIT 100",
        ).map((m) => ({
          ...m,
          created: localStamp(m.created),
          phone:
            m.channel === "sms"
              ? "••• " + m.phone.slice(-3)
              : "•••@" + m.phone.split("@").at(-1),
          body: m.body
            .replace(/#[A-Za-z0-9_-]+/g, "#…")
            .replace(/kod rezerwacji: [0-9]+/i, "kod rezerwacji: …"),
        })),
      };
    if (a === "address") {
      if (p.person?.startsWith("c:")) {
        const bound = one(
          "SELECT email FROM accounts WHERE phone=?",
          p.person.slice(2),
        );
        check(
          !p.email.trim() ||
            !one(
              "SELECT 1 FROM addresses WHERE email=? AND person LIKE 'c:%' AND person<>?",
              p.email.trim().toLowerCase(),
              p.person,
            ),
          "Ten adres jest już przypisany do innej osoby.",
        );
        check(
          !bound || bound.email === p.email.trim().toLowerCase(),
          "Adres jest powiązany z kontem klienta.",
        );
      }
      const person = addressList().find((c) => c.person === p.person);
      check(person);
      const email = p.email.trim().toLowerCase();
      if (person.person.startsWith("s:")) {
        run("DELETE FROM alerts WHERE person=?", p.person);
        if (p.alert) {
          check(
            (p.alert === "sms" && p.phone) ||
              (p.alert === "email" && email && (!live || emailEnabled)),
            "Uzupełnij dane kontaktowe i sprawdź konfigurację kanału.",
          );
          run("INSERT INTO alerts VALUES(?,?)", p.person, p.alert);
        }
      }
      check(
        !email ||
          (/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email) &&
            email.length <= 150),
        "Niepoprawny e-mail.",
      );
      run(
        "INSERT OR REPLACE INTO addresses VALUES(?,?,?)",
        p.person,
        email,
        person.person.startsWith("s:") && p.phone ? phoneOf(p) : "",
      );
      return {};
    }
    if (a === "budget") {
      check(
        Number.isInteger(p.budget) && p.budget >= 0 && p.budget <= 10000000,
      );
      check(
        Number.isFinite(p.rate) &&
          p.rate >= 0.01 &&
          p.rate <= 10000 &&
          Math.abs(p.rate * 100 - Math.round(p.rate * 100)) < 1e-7,
      );
      run("UPDATE delivery SET rate=?,budget=?", p.rate, p.budget);
      return {};
    }
    if (a === "template") {
      check(["sms", "email"].includes(p.channel));
      const args = [str(p.name), p.channel, messageText(p.body)];
      if (p.id)
        run(
          "UPDATE templates SET name=?,channel=?,body=? WHERE id=?",
          ...args,
          num(p.id, 1e9),
        );
      else
        run("INSERT INTO templates(name,channel,body) VALUES(?,?,?)", ...args);
      return {};
    }
    if (a === "preview" || a === "dispatch") {
      str(p.nonce);
      const { recipients, preview } = messagePlan(p);
      if (a === "preview") return preview;
      check(
        p.stamp === preview.stamp && recipients.length && !preview.over,
        "Dane lub budżet uległy zmianie. Sprawdź podgląd ponownie.",
      );
      check(
        !one("SELECT stamp FROM campaigns WHERE stamp=?", preview.stamp),
        "Wiadomość została już przyjęta.",
      );
      run("INSERT INTO campaigns VALUES(?,?)", preview.stamp, now());
      for (const to of recipients) sms(to, preview.body, p.channel);
      return { count: recipients.length };
    }
    check(false);
  }
  const phoneOf = (p) => {
    const phone = str(p.phone)
      .replace(/[ -]/g, "")
      .replace(/^(\+?48)(?=\d{9}$)/, "");
    check(/^\d{9}$/.test(phone), "Podaj polski numer telefonu.");
    return phone;
  };
  function cancel(b) {
    check(!b.cancelled && future(b), "Rezerwacja już nieaktywna.");
    run("DELETE FROM pass_visits WHERE bid=?", b.bid);
    run("UPDATE bookings SET cancelled=1 WHERE id=?", b.bid);
    notifyOwner("Anulowanie zapisu", [b]);
    alertTeacher(b, "Wypisano osobe");
    if (preferences().cancellation)
      sms(b.phone, "Om Shala • Anulowano: " + label(b));
  }
  const joined =
    "SELECT b.id bid,b.phone,b.cancelled,c.* FROM bookings b JOIN classes c ON c.id=b.cid ";

  function handle(a, p, { profile, email: verified }) {
    const customer = profile === "klient";
    const user = customer
      ? null
      : one("SELECT login,teacher FROM staff WHERE login=?", profile);
    check(customer || user, "Brak uprawnień.");
    if (customer)
      check(
        ["schedule", "quote", "book", "mine", "cancel", "claim"].includes(a) &&
          !p.manual,
        "Brak uprawnień.",
      );
    else
      check(
        !["mine", "cancel", "claim"].includes(a) &&
          (a !== "book" || p.manual === true),
        "Brak uprawnień.",
      );
    const account =
      customer && verified
        ? one(
            "SELECT n.phone,firstName,lastName FROM accounts a JOIN client_names n USING(phone) WHERE a.email=?",
            verified,
          )
        : null;
    if (a === "schedule") {
      const current = localTime();
      const ids = new Set(
        account
          ? query(
              "SELECT cid FROM bookings WHERE phone=? AND cancelled=0",
              account.phone,
            ).map((x) => x.cid)
          : [],
      );
      return {
        today: today(),
        demo: !live,
        contact: account ? { ...account, email: verified } : null,
        rows: query(
          select + "WHERE off=0 AND start>? ORDER BY start",
          current,
        ).map(({ series, ...c }) => ({ ...c, mine: ids.has(c.id) })),
      };
    }
    if (a === "quote") {
      const rows = quote(p);
      if (user?.teacher)
        check(
          rows.every((c) => c.off || c.teacher === user.teacher),
          "Część terminów prowadzi inna osoba.",
        );
      return rows.map(({ series, ...c }) => c);
    }
    if (customer)
      check(verified, "Zaloguj się, aby zarządzać swoimi zapisami.");
    if (a === "report") return report(p.month, user.teacher);
    if (["ledger", "receipt", "saveReceipt"].includes(a))
      return payments(a, p, user);
    if (a === "book" || a === "claim") {
      const rows = a === "claim" ? [] : quote(p),
        phone = phoneOf(p),
        firstName = str(p.firstName, 40),
        lastName = str(p.lastName, 60),
        name = firstName + " " + lastName,
        email = str(p.email, 150).toLowerCase();
      check(
        /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email),
        "Podaj poprawny adres e-mail.",
      );
      const prior = one(
        "SELECT u.name,a.email FROM clients u LEFT JOIN addresses a ON a.person='c:'||u.phone WHERE u.phone=?",
        phone,
      );
      check(
        !customer ||
          (verified === email && (!account || account.phone === phone)),
        "Dane muszą odpowiadać zalogowanemu kontu.",
      );
      check(
        !prior || (plain(prior.name) === plain(name) && prior.email === email),
        "Dane nie pasują do kontaktu. Poproś studio o sprawdzenie.",
      );
      {
        check(
          !one(
            "SELECT 1 FROM accounts WHERE phone=? AND email<>?",
            phone,
            email,
          ),
          "Skontaktuj się ze studiem w sprawie danych konta.",
        );
        check(
          !one(
            "SELECT 1 FROM addresses WHERE person LIKE 'c:%' AND email=? AND person<>?",
            email,
            "c:" + phone,
          ),
          "Sprawdź dane kontaktu ze studiem.",
        );
      }
      if (a === "claim") {
        check(!account && prior, "Sprawdź dane ze studiem.");
        run("INSERT INTO accounts VALUES(?,?)", email, phone);
        return {};
      }
      check(
        p.expected === selection(rows),
        "Zajęcia zmieniły się podczas rezerwacji. Odśwież grafik i sprawdź termin.",
      );
      check(
        rows.every((c) => c.free > 0),
        "Brak miejsc lub zajęć. Skróć serię albo wybierz inny termin.",
      );
      check(
        rows.every(
          (c) => !user?.teacher || !p.manual || c.teacher === user.teacher,
        ),
      );
      check(
        !rows.some((c) =>
          one(
            "SELECT id FROM bookings WHERE phone=? AND cid=? AND cancelled=0",
            phone,
            c.id,
          ),
        ),
        "Ten numer ma już zapis na wybrany termin. Nie dodano nowych zapisów.",
      );
      const secret = token(),
        url = origin + "/#zapisy";

      if (run("INSERT OR IGNORE INTO clients VALUES(?,?)", phone, name).changes)
        run(
          "INSERT OR IGNORE INTO arrivals VALUES(?,?)",
          phone,
          today().slice(0, 7),
        );
      run(
        "INSERT OR REPLACE INTO client_names VALUES(?,?,?)",
        phone,
        firstName,
        lastName,
      );
      run(
        "INSERT OR REPLACE INTO addresses VALUES(?,?,?)",
        "c:" + phone,
        email,
        phone,
      );
      if (customer && !account)
        run("INSERT INTO accounts VALUES(?,?)", email, phone);
      for (const c of rows)
        run(
          "INSERT INTO bookings(cid,phone,secret) VALUES(?,?,?)",
          c.id,
          phone,
          secret,
        );
      if (preferences().confirmation)
        sms(
          phone,
          "Om Shala - Potwierdzono: " +
            rows[0].start.replace("T", " ") +
            (rows.length > 1
              ? " co tydzien do " + rows.at(-1).start.slice(0, 10)
              : "") +
            ". Anuluj: " +
            url,
        );
      notifyOwner("Nowa rezerwacja", rows);
      for (const c of rows) alertTeacher(c, "Nowy zapis");
      return { url };
    }
    if (a === "mine" || a === "cancel") {
      const list = query(
        joined + "WHERE phone=? AND cancelled=0 ORDER BY start",
        account?.phone || "",
      ).filter(future);
      if (a === "cancel") {
        const subset = list.filter((b) => p.bid === 0 || p.bid === b.bid);
        check(subset.length);
        subset.forEach(cancel);
        return {};
      }
      return list.map(({ bid, start, title, teacher, minutes }) => ({
        minutes,
        bid,
        start,
        title,
        teacher,
      }));
    }
    const admin = !user.teacher;
    if (a === "settings") {
      check(admin, "Tylko studio może zmieniać ustawienia.");
      const flags = ["confirmation", "reminder", "changes", "cancellation"].map(
        (k) => {
          check(typeof p[k] === "boolean");
          return Number(p[k]);
        },
      );
      check([2, 4, 6, 12, 24, 48].includes(p.hours));
      run(
        "UPDATE preferences SET confirmation=?,reminder=?,changes=?,cancellation=?,hours=? WHERE id=1",
        ...flags,
        p.hours,
      );
      return preferences();
    }
    if (a === "search") {
      check(typeof p.q === "string" && p.q.length <= 100);
      const q = plain(p.q).replace(/\s+/g, "");
      const phoneQuery = q.replace(/^\+48/, "").replace(/-/g, "");
      const clients = query(
        `SELECT u.name,u.phone,n.firstName,n.lastName,coalesce(a.email,'') email
        FROM clients u JOIN client_names n ON u.phone=n.phone LEFT JOIN addresses a ON a.person='c:'||u.phone
        WHERE ? IS NULL OR EXISTS (SELECT 1 FROM bookings b JOIN classes c ON c.id=b.cid
        WHERE b.phone=u.phone AND c.teacher=? AND b.cancelled=0)`,
        user.teacher,
        user.teacher,
      );
      return clients
        .sort((a, b) => a.name.localeCompare(b.name, "pl"))
        .filter(
          (c) =>
            plain(c.name).replace(/\s+/g, "").includes(q) ||
            plain(c.email).includes(q) ||
            (phoneQuery && c.phone.includes(phoneQuery)),
        )
        .slice(0, 10);
    }
    if (a === "messages" && admin && !live)
      return query(
        "SELECT body,created FROM sms WHERE state='demo' ORDER BY id DESC LIMIT 50",
      ).map((m) => ({
        ...m,
        body: m.body
          .replace(/#[A-Za-z0-9_-]+/g, "#…")
          .replace(/kod rezerwacji: [0-9]+/i, "kod rezerwacji: …"),
      }));
    if (a === "panel")
      return {
        user,
        today: today(),
        demo: !live,
        pilot,
        report: report(today().slice(0, 7), user.teacher),
        rows: query(select + "ORDER BY start").filter(
          (c) => admin || c.teacher === user.teacher,
        ),
        prefs: admin ? preferences() : null,
        staff: admin ? query("SELECT login,teacher FROM staff") : [],
        sms: admin
          ? query("SELECT state,count(*) total FROM sms GROUP BY state")
          : [],
      };
    if (a === "people" || a === "remove" || a === "mark") {
      const c = get(p.id);
      check(admin || user.teacher === c.teacher);
      if (a === "people")
        return query(
          ledger + "WHERE b.cid=? AND b.cancelled=0 ORDER BY b.id",
          c.id,
        );
      const b = one(joined + "WHERE cid=? AND b.id=?", c.id, num(p.bid, 1e9));
      check(b && !b.cancelled && !c.off);
      if (a === "mark") {
        check(["yes", "no", "unset"].includes(p.value));
        run("UPDATE bookings SET attendance=? WHERE id=?", p.value, b.bid);
        return {};
      }
      cancel(b);
      return {};
    }
    check(admin, "Dostęp tylko dla studia.");
    if (
      [
        "inbox",
        "address",
        "budget",
        "template",
        "preview",
        "dispatch",
      ].includes(a)
    )
      return communication(a, p);
    if (a === "history")
      return query(ledger + "ORDER BY u.name,b.phone,c.start DESC");
    if (a === "create" || a === "edit")
      check(
        one("SELECT 1 FROM staff WHERE teacher=?", str(p.teacher)) ||
          one("SELECT 1 FROM classes WHERE teacher=?", p.teacher),
        "Wybierz osobę z listy.",
      );
    if (a === "create") {
      create(p);
      return {};
    }
    if (a === "edit" || a === "close") {
      const first = get(p.id);
      check(future(first));
      const rows = p.rest
        ? query(
            select + "WHERE series=? AND start>=? AND off=0",
            first.series,
            first.start,
          )
        : [first];

      if (a === "edit" && p.rest)
        check(
          p.date === first.start.slice(0, 10),
          "Datę możesz zmienić dla pojedynczych zajęć. Odznacz kolejne zajęcia serii.",
        );
      for (const c of rows) {
        const people = query(joined + "WHERE cid=? AND cancelled=0", c.id);
        if (a === "close") {
          people.forEach(cancel);
          run("UPDATE classes SET off=1 WHERE id=?", c.id);
        } else {
          const teacher = str(p.teacher),
            cap = num(p.cap, 100);
          check(
            cap >= people.length,
            "Limit poniżej liczby zapisanych osób. Nie zapisano zmian.",
          );

          const title = str(p.title),
            minutes = num(p.minutes, 240);
          const date = p.rest ? c.start.slice(0, 10) : p.date;
          const start = date + "T" + p.time,
            t = new Date(start + "Z");
          check(
            +t > now() &&
              day(t) === date &&
              pad(t.getUTCHours()) + ":" + pad(t.getUTCMinutes()) === p.time,
            "Wybierz przyszły termin.",
          );
          check(
            !query(
              "SELECT start,minutes FROM classes WHERE off=0 AND id<>? AND start>=? AND start<?",
              c.id,
              add(date, -1),
              add(date, 2),
            ).some(
              (other) =>
                instant(other.start) < +t + minutes * 60000 &&
                instant(other.start) + other.minutes * 60000 > +t,
            ),
            "W tym czasie sala jest zajęta. Wybierz inny termin.",
          );
          if (
            teacher !== c.teacher ||
            date.slice(0, 7) !== c.start.slice(0, 7) ||
            /nidr/i.test(title)
          ) {
            check(
              !one(ledger + "WHERE b.cid=? AND r.kind='pass'", c.id),
              "Ten termin jest powiązany z karnetem. Najpierw skoryguj rozliczenie karnetu.",
            );
          }
          run(
            "UPDATE classes SET title=?,start=?,minutes=?,teacher=?,cap=? WHERE id=?",
            title,
            start,
            minutes,
            teacher,
            cap,
            c.id,
          );
          if (start !== c.start)
            run("UPDATE bookings SET reminded=0 WHERE cid=?", c.id);
          if (
            preferences().changes &&
            (teacher !== c.teacher ||
              title !== c.title ||
              minutes !== c.minutes ||
              start !== c.start)
          )
            for (const b of people)
              sms(
                b.phone,
                "Om Shala • Zmiana zajęć: " +
                  label({ ...c, title, teacher, start }),
              );
        }
      }
      return {};
    }
    check(false);
  }
  function reminders() {
    {
      const prefs = preferences();
      if (prefs.reminder)
        for (const b of query(
          joined + "WHERE reminded=0 AND cancelled=0 AND start>=? AND start<?",
          today(),
          add(today(), 3),
        )) {
          const left = instant(b.start) - now();
          if (left > 0 && left <= prefs.hours * 3600000) {
            if (left > 3600000)
              sms(b.phone, "Om Shala • Przypomnienie: " + label(b));
            run("UPDATE bookings SET reminded=1 WHERE id=?", b.bid);
          }
        }
    }
    run(
      "UPDATE sms SET phone='',body='' WHERE body<>'' AND created<datetime('now','-7 days') AND state NOT IN ('pending','sending')",
    );
  }

  return { handle, reminders };
}
