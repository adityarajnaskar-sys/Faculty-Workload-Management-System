// SQLite database for the Faculty Workload Management System.
// Node's built-in node:sqlite module is used, so nothing native has to be compiled.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { seed } from './sample.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DEFAULT_DB = path.join(ROOT, 'data', 'fwms.db');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS faculty (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  emp_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  designation TEXT NOT NULL CHECK (designation IN ('Professor','Associate Professor','Assistant Professor')),
  specialisation TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL UNIQUE,
  phone TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin','hod','faculty')),
  faculty_id INTEGER REFERENCES faculty(id),
  active INTEGER NOT NULL DEFAULT 1,
  failed_logins INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS subjects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  semester INTEGER NOT NULL CHECK (semester BETWEEN 1 AND 8),
  kind TEXT NOT NULL CHECK (kind IN ('Theory','Lab')),
  l INTEGER NOT NULL DEFAULT 0 CHECK (l >= 0),
  t INTEGER NOT NULL DEFAULT 0 CHECK (t >= 0),
  p INTEGER NOT NULL DEFAULT 0 CHECK (p >= 0),
  credits REAL NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS sections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  programme TEXT NOT NULL,
  semester INTEGER NOT NULL CHECK (semester BETWEEN 1 AND 8),
  name TEXT NOT NULL,
  strength INTEGER NOT NULL CHECK (strength > 0),
  batches INTEGER NOT NULL DEFAULT 2 CHECK (batches BETWEEN 1 AND 4),
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS rooms (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('Classroom','Lab')),
  capacity INTEGER NOT NULL CHECK (capacity > 0),
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS allocations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  subject_id INTEGER NOT NULL REFERENCES subjects(id),
  section_id INTEGER NOT NULL REFERENCES sections(id),
  batch TEXT NOT NULL DEFAULT '',
  faculty_id INTEGER NOT NULL REFERENCES faculty(id),
  hours INTEGER NOT NULL CHECK (hours > 0),
  overload_reason TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL,
  UNIQUE (subject_id, section_id, batch)
);
CREATE TABLE IF NOT EXISTS slots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  allocation_id INTEGER NOT NULL REFERENCES allocations(id) ON DELETE CASCADE,
  day INTEGER NOT NULL CHECK (day BETWEEN 1 AND 5),
  period INTEGER NOT NULL CHECK (period BETWEEN 1 AND 7),
  room_id INTEGER NOT NULL REFERENCES rooms(id),
  UNIQUE (room_id, day, period)
);
CREATE TABLE IF NOT EXISTS leaves (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  faculty_id INTEGER NOT NULL REFERENCES faculty(id),
  date TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending','Approved','Rejected')),
  remarks TEXT,
  decided_by INTEGER REFERENCES users(id),
  decided_at TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS substitutions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  leave_id INTEGER NOT NULL REFERENCES leaves(id),
  slot_id INTEGER NOT NULL REFERENCES slots(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  substitute_id INTEGER NOT NULL REFERENCES faculty(id),
  assigned_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL,
  UNIQUE (slot_id, date)
);
CREATE TABLE IF NOT EXISTS alerts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL,
  text TEXT NOT NULL,
  link TEXT,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS workload (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  term TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('Draft','Submitted','Approved','Returned')),
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS workload_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  action TEXT NOT NULL,
  user_id INTEGER REFERENCES users(id),
  remarks TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS acknowledgements (
  faculty_id INTEGER PRIMARY KEY REFERENCES faculty(id),
  at TEXT NOT NULL
);
`;

// ---------------------------------------------------------------- time helpers (local time, "YYYY-MM-DD HH:MM:SS")
const pad = (n) => String(n).padStart(2, '0');
export function fmt(d = new Date(), seconds = true) {
  const s = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return seconds ? `${s}:${pad(d.getSeconds())}` : s;
}
export const now = () => fmt(new Date());
export const ymd = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export function parseYmd(s) {
  const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3]);
  return d.getMonth() === +m[2] - 1 ? d : null; // rejects 2026-02-30
}

// ---------------------------------------------------------------- passwords (salted scrypt)
export function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const key = crypto.scryptSync(String(pw), salt, 32).toString('hex');
  return `scrypt$${salt}$${key}`;
}
export function checkPassword(pw, stored) {
  const [kind, salt, key] = String(stored || '').split('$');
  if (kind !== 'scrypt' || !salt || !key) return false;
  const got = crypto.scryptSync(String(pw), salt, 32);
  const want = Buffer.from(key, 'hex');
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

// ---------------------------------------------------------------- open + query helpers
export function openDb(file = process.env.FWMS_DB || DEFAULT_DB, { reset = false } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (reset) for (const f of [file, `${file}-wal`, `${file}-shm`]) if (fs.existsSync(f)) fs.rmSync(f);
  const fresh = !fs.existsSync(file);
  const con = new DatabaseSync(file);
  con.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
  con.exec(SCHEMA);
  const db = wrap(con, file);
  if (fresh) seed(db, { hashPassword, now, ymd, fmt });
  return db;
}

function wrap(con, file) {
  let depth = 0;
  return {
    con,
    file,
    all: (sql, ...args) => con.prepare(sql).all(...args),
    get: (sql, ...args) => con.prepare(sql).get(...args),
    run: (sql, ...args) => Number(con.prepare(sql).run(...args).lastInsertRowid),
    changes: (sql, ...args) => Number(con.prepare(sql).run(...args).changes),
    // runs fn inside BEGIN / COMMIT; any error rolls the whole thing back
    tx(fn) {
      if (depth > 0) return fn();
      depth += 1;
      con.exec('BEGIN');
      try {
        const out = fn();
        con.exec('COMMIT');
        return out;
      } catch (e) {
        con.exec('ROLLBACK');
        throw e;
      } finally {
        depth -= 1;
      }
    },
    close: () => con.close(),
  };
}
