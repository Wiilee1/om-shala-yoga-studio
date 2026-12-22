import { initialize } from "./engine.js";
// Local, disposable copy of the booking engine. No server, accounts or message delivery.
const key = "omshala.demo.calendar.v2";
export function resetDemo() {
  localStorage.removeItem(key);
  sessionStorage.removeItem("omshala.demo.client");
  location.reload();
}
export async function openDemo() {
  const origin = location.origin + "/demo-grafiku";
  const SQL = await initSqlJs({
    locateFile: (file) => "/demo-grafiku/lib/" + file,
  });
  let saved = localStorage.getItem(key);
  const db = new SQL.Database(
    saved ? Uint8Array.from(atob(saved), (c) => c.charCodeAt(0)) : undefined,
  );
  function save() {
    const bytes = db.export();
    db.run("PRAGMA foreign_keys=ON");
    let data = "";
    for (let i = 0; i < bytes.length; i += 16384)
      data += String.fromCharCode(...bytes.subarray(i, i + 16384));
    const next = btoa(data);
    localStorage.setItem(key, next);
    saved = next;
  }
  function query(sql, ...args) {
    const stmt = db.prepare(sql);
    try {
      stmt.bind(args);
      const result = [];
      while (stmt.step()) result.push(stmt.getAsObject());
      return result;
    } finally {
      stmt.free();
    }
  }
  const one = (...args) => query(...args)[0];
  function run(sql, ...args) {
    db.run(sql, args);
    return { changes: db.getRowsModified() };
  }
  function tx(fn) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = fn();
      db.exec("COMMIT");
      return result;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  db.run("PRAGMA foreign_keys=ON");
  const engine = initialize({
    db,
    query,
    one,
    run,
    tx,
    seed: !saved,
    origin,
    ownerEmail: "studio@example.org",
  });
  // Keep old, explicitly demo-only bookings attached to their previously supplied e-mail.
  if (one("SELECT name FROM sqlite_master WHERE name='my_bookings'")) {
    tx(() => {
      run(
        "INSERT OR IGNORE INTO accounts SELECT lower(a.email),b.phone FROM bookings b JOIN my_bookings m ON m.secret=b.secret JOIN addresses a ON a.person='c:'||b.phone WHERE a.email<>''",
      );
      db.run("DROP TABLE my_bookings");
    });
  }
  tx(engine.reminders);
  save();
  const sessionKey = "omshala.demo.client";
  let challenge;
  function account() {
    const identity = JSON.parse(sessionStorage.getItem(sessionKey) || "null");
    return identity?.until > Date.now() ? identity.email : null;
  }
  return async function api(action, p = {}, profile) {
    if (action === "session") return { email: account() };
    if (action === "logout") {
      sessionStorage.removeItem(sessionKey);
      challenge = null;
      return {};
    }
    if (action === "request") {
      const code = String(
        100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000),
      );
      challenge = {
        email: p.email.trim().toLowerCase(),
        code,
        until: Date.now() + 300000,
        tries: 0,
      };
      return { code };
    }
    if (action === "verify") {
      if (
        !challenge ||
        challenge.email !== p.email ||
        challenge.until <= Date.now() ||
        ++challenge.tries > 5 ||
        challenge.code !== p.code
      )
        throw Error("Niepoprawny lub nieważny kod.");
      sessionStorage.setItem(
        sessionKey,
        JSON.stringify({
          email: challenge.email,
          until: Date.now() + 8 * 3600000,
        }),
      );
      challenge = null;
      return { email: account(), profile: "klient" };
    }
    if (saved !== localStorage.getItem(key))
      throw Error("Grafik zmieniono w innej karcie. Odśwież stronę.");
    const version = one("SELECT total_changes() n").n;
    const result = tx(() =>
      engine.handle(action, p, { profile, email: account() }),
    );
    if (one("SELECT total_changes() n").n !== version) save();
    return result;
  };
}
