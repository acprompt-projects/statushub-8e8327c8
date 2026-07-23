const Database = require("better-sqlite3");
const path = require("path");

const DB_PATH = process.env.DB_PATH || path.join(__dirname, "..", "data", "statushub.db");
const fs = require("fs");
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new Database(DB_PATH);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

const migrations = [
  `CREATE TABLE IF NOT EXISTS services (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    url TEXT NOT NULL,
    method TEXT DEFAULT 'GET',
    interval_seconds INTEGER DEFAULT 60,
    current_status TEXT DEFAULT 'operational',
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS incidents (
    id TEXT PRIMARY KEY,
    service_id TEXT NOT NULL REFERENCES services(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    status TEXT DEFAULT 'investigating',
    severity TEXT DEFAULT 'minor',
    started_at TEXT DEFAULT (datetime('now')),
    resolved_at TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS incident_updates (
    id TEXT PRIMARY KEY,
    incident_id TEXT NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
    body TEXT NOT NULL,
    status TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS status_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    service_id TEXT NOT NULL REFERENCES services(id) ON DELETE CASCADE,
    status TEXT NOT NULL,
    response_time_ms INTEGER,
    checked_at TEXT DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS webhooks (
    id TEXT PRIMARY KEY,
    url TEXT NOT NULL,
    events TEXT DEFAULT 'incident.created,incident.updated,incident.resolved,service.status_change',
    secret TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS subscribers (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    confirmed INTEGER DEFAULT 0,
    token TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  )`,
];

for (const sql of migrations) db.exec(sql);

const uid = () => crypto.randomUUID();

const svc = {
  all: () => db.prepare("SELECT * FROM services ORDER BY created_at DESC").all(),
  get: (id) => db.prepare("SELECT * FROM services WHERE id=?").get(id),
  create: (d) => {
    const id = uid();
    db.prepare("INSERT INTO services (id,name,url,method,interval_seconds) VALUES (?,?,?,?,?)").run(id, d.name, d.url, d.method || "GET", d.interval_seconds || 60);
    return svc.get(id);
  },
  update: (id, d) => {
    const existing = svc.get(id);
    if (!existing) return null;
    const fields = [];
    const vals = [];
    for (const k of ["name", "url", "method", "interval_seconds", "current_status"]) {
      if (d[k] !== undefined) { fields.push(`${k}=?`); vals.push(d[k]); }
    }
    if (fields.length === 0) return existing;
    fields.push("updated_at=datetime('now')");
    vals.push(id);
    db.prepare(`UPDATE services SET ${fields.join(",")} WHERE id=?`).run(...vals);
    return svc.get(id);
  },
  del: (id) => db.prepare("DELETE FROM services WHERE id=?").run(id).changes > 0,
};

const inc = {
  all: (serviceId) => serviceId
    ? db.prepare("SELECT * FROM incidents WHERE service_id=? ORDER BY created_at DESC").all(serviceId)
    : db.prepare("SELECT i.*, s.name as service_name FROM incidents i JOIN services s ON i.service_id=s.id ORDER BY i.created_at DESC").all(),
  get: (id) => db.prepare("SELECT * FROM incidents WHERE id=?").get(id),
  create: (d) => {
    const id = uid();
    db.prepare("INSERT INTO incidents (id,service_id,title,status,severity) VALUES (?,?,?,?,?)").run(id, d.service_id, d.title, d.status || "investigating", d.severity || "minor");
    return inc.get(id);
  },
  update: (id, d) => {
    const existing = inc.get(id);
    if (!existing) return null;
    const fields = [];
    const vals = [];
    for (const k of ["title", "status", "severity", "resolved_at"]) {
      if (d[k] !== undefined) { fields.push(`${k}=?`); vals.push(d[k]); }
    }
    if (fields.length === 0) return existing;
    fields.push("updated_at=datetime('now')");
    vals.push(id);
    db.prepare(`UPDATE incidents SET ${fields.join(",")} WHERE id=?`).run(...vals);
    return inc.get(id);
  },
  addUpdate: (incidentId, body, status) => {
    const id = uid();
    db.prepare("INSERT INTO incident_updates (id,incident_id,body,status) VALUES (?,?,?,?)").run(id, incidentId, body, status);
    return db.prepare("SELECT * FROM incident_updates WHERE id=?").get(id);
  },
  getUpdates: (incidentId) => db.prepare("SELECT * FROM incident_updates WHERE incident_id=? ORDER BY created_at").all(incidentId),
};

const hist = {
  add: (serviceId, status, responseTimeMs) => {
    db.prepare("INSERT INTO status_history (service_id,status,response_time_ms) VALUES (?,?,?)").run(serviceId, status, responseTimeMs);
  },
  get: (serviceId, limit = 100) => db.prepare("SELECT * FROM status_history WHERE service_id=? ORDER BY checked_at DESC LIMIT ?").all(serviceId, limit),
  recent: (minutes = 60) => db.prepare("SELECT * FROM status_history WHERE checked_at >= datetime('now', ?||' minutes') ORDER BY checked_at DESC").all(`-${minutes}`),
};

const hooks = {
  all: () => db.prepare("SELECT * FROM webhooks ORDER BY created_at DESC").all(),
  get: (id) => db.prepare("SELECT * FROM webhooks WHERE id=?").get(id),
  create: (d) => {
    const id = uid();
    db.prepare("INSERT INTO webhooks (id,url,events,secret) VALUES (?,?,?,?)").run(id, d.url, d.events || "incident.created,incident.updated,incident.resolved,service.status_change", d.secret || null);
    return hooks.get(id);
  },
  del: (id) => db.prepare("DELETE FROM webhooks WHERE id=?").run(id).changes > 0,
};

const subs = {
  all: () => db.prepare("SELECT id,email,confirmed,created_at FROM subscribers ORDER BY created_at DESC").all(),
  create: (email) => {
    const id = uid();
    const token = uid();
    try {
      db.prepare("INSERT INTO subscribers (id,email,token) VALUES (?,?,?)").run(id, email, token);
      return { id, email, token };
    } catch (e) { return null; }
  },
  confirm: (token) => {
    const r = db.prepare("UPDATE subscribers SET confirmed=1 WHERE token=? AND confirmed=0").run(token);
    return r.changes > 0;
  },
  del: (id) => db.prepare("DELETE FROM subscribers WHERE id=?").run(id).changes > 0,
  confirmed: () => db.prepare("SELECT email FROM subscribers WHERE confirmed=1").all().map(r => r.email),
};

module.exports = { db, svc, inc, hist, hooks, subs };