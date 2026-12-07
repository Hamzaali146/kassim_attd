const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const CONNECTION_STRING = process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
const IS_POSTGRES = Boolean(CONNECTION_STRING);
const IS_VERCEL = Boolean(process.env.VERCEL);

const DATA_DIR = path.join(__dirname, 'data');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const DB_PATH = path.join(DATA_DIR, 'attendance.db');

let pgPool = null;
let sqliteDb = null;

if (IS_POSTGRES) {
  const { Pool } = require('pg');
  const isLocalPg = /localhost|127\.0\.0\.1/.test(CONNECTION_STRING) || /sslmode=disable/.test(CONNECTION_STRING);
  pgPool = new Pool({
    connectionString: CONNECTION_STRING,
    ssl: isLocalPg ? false : { rejectUnauthorized: false },
    max: IS_VERCEL ? 5 : 10,
  });
} else if (!IS_VERCEL) {
  const { DatabaseSync } = require('node:sqlite');
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  sqliteDb = new DatabaseSync(DB_PATH);
  sqliteDb.exec('PRAGMA journal_mode = WAL;');
  sqliteDb.exec('PRAGMA foreign_keys = ON;');
}

function toPgSql(sql) {
  let idx = 0;
  return sql.replace(/\?/g, () => `$${++idx}`);
}

const db = {
  isPostgres: IS_POSTGRES,

  async query(sql, params = []) {
    if (IS_POSTGRES) {
      const res = await pgPool.query(toPgSql(sql), params);
      return res.rows;
    }
    return sqliteDb.prepare(sql).all(...params);
  },

  async get(sql, params = []) {
    const rows = await this.query(sql, params);
    return rows[0] || null;
  },

  async run(sql, params = []) {
    if (IS_POSTGRES) {
      const res = await pgPool.query(toPgSql(sql), params);
      return { changes: res.rowCount || 0, lastInsertRowid: null };
    }
    const res = sqliteDb.prepare(sql).run(...params);
    return { changes: res.changes || 0, lastInsertRowid: Number(res.lastInsertRowid || 0) };
  },

  async insert(sql, params = []) {
    if (IS_POSTGRES) {
      const pgSql = toPgSql(sql).trim().replace(/;$/, '') + ' RETURNING id';
      const res = await pgPool.query(pgSql, params);
      return Number(res.rows[0]?.id || 0);
    }
    const res = sqliteDb.prepare(sql).run(...params);
    return Number(res.lastInsertRowid || 0);
  },
};

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, key] = stored.split(':');
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

let initPromise = null;

async function ensureInit() {
  if (!initPromise) {
    initPromise = initDb().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

async function initDb() {
  if (!IS_POSTGRES && IS_VERCEL) {
    throw new Error(
      'DATABASE_URL is not set. In Vercel, go to Storage -> Create Database -> Neon (Free Postgres), connect it to this project, and Redeploy.'
    );
  }
  if (IS_POSTGRES) {
    await pgPool.query(`
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS workers (
        id SERIAL PRIMARY KEY,
        worker_code TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        phone TEXT DEFAULT '',
        role TEXT DEFAULT 'Worker',
        daily_wage DOUBLE PRECISION DEFAULT 0,
        avatar_url TEXT DEFAULT '',
        face_descriptors TEXT DEFAULT '[]',
        active INTEGER DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL DEFAULT ''
      );

      CREATE TABLE IF NOT EXISTS attendance (
        id SERIAL PRIMARY KEY,
        worker_id INTEGER NOT NULL REFERENCES workers(id) ON DELETE CASCADE,
        work_date TEXT NOT NULL,
        check_in_time TEXT,
        check_in_lat DOUBLE PRECISION,
        check_in_lng DOUBLE PRECISION,
        check_in_accuracy_m DOUBLE PRECISION,
        check_in_distance_m DOUBLE PRECISION,
        check_in_face_distance DOUBLE PRECISION,
        check_in_liveness TEXT DEFAULT '',
        check_in_photo TEXT DEFAULT '',
        check_in_simulated_gps INTEGER DEFAULT 0,
        check_out_time TEXT,
        check_out_lat DOUBLE PRECISION,
        check_out_lng DOUBLE PRECISION,
        check_out_accuracy_m DOUBLE PRECISION,
        check_out_distance_m DOUBLE PRECISION,
        check_out_face_distance DOUBLE PRECISION,
        check_out_liveness TEXT DEFAULT '',
        check_out_photo TEXT DEFAULT '',
        check_out_simulated_gps INTEGER DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'PRESENT',
        late_minutes INTEGER DEFAULT 0,
        worked_minutes INTEGER DEFAULT 0,
        notes TEXT DEFAULT '',
        UNIQUE(worker_id, work_date)
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id SERIAL PRIMARY KEY,
        created_at TEXT NOT NULL DEFAULT '',
        worker_id INTEGER REFERENCES workers(id) ON DELETE SET NULL,
        worker_name TEXT DEFAULT '',
        action TEXT NOT NULL,
        reason_code TEXT NOT NULL,
        message TEXT NOT NULL,
        lat DOUBLE PRECISION,
        lng DOUBLE PRECISION,
        accuracy_m DOUBLE PRECISION,
        distance_m DOUBLE PRECISION,
        face_distance DOUBLE PRECISION,
        photo_url TEXT DEFAULT '',
        user_agent TEXT DEFAULT ''
      );

      CREATE INDEX IF NOT EXISTS idx_attendance_date ON attendance(work_date);
      CREATE INDEX IF NOT EXISTS idx_attendance_worker ON attendance(worker_id);
      CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);
    `);
  } else {
    sqliteDb.exec(`
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS workers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        worker_code TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        phone TEXT DEFAULT '',
        role TEXT DEFAULT 'Worker',
        daily_wage REAL DEFAULT 0,
        avatar_url TEXT DEFAULT '',
        face_descriptors TEXT DEFAULT '[]',
        active INTEGER DEFAULT 1,
        created_at TEXT DEFAULT (datetime('now', 'localtime')),
        updated_at TEXT DEFAULT (datetime('now', 'localtime'))
      );

      CREATE TABLE IF NOT EXISTS attendance (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        worker_id INTEGER NOT NULL REFERENCES workers(id) ON DELETE CASCADE,
        work_date TEXT NOT NULL,
        check_in_time TEXT,
        check_in_lat REAL,
        check_in_lng REAL,
        check_in_accuracy_m REAL,
        check_in_distance_m REAL,
        check_in_face_distance REAL,
        check_in_liveness TEXT DEFAULT '',
        check_in_photo TEXT DEFAULT '',
        check_in_simulated_gps INTEGER DEFAULT 0,
        check_out_time TEXT,
        check_out_lat REAL,
        check_out_lng REAL,
        check_out_accuracy_m REAL,
        check_out_distance_m REAL,
        check_out_face_distance REAL,
        check_out_liveness TEXT DEFAULT '',
        check_out_photo TEXT DEFAULT '',
        check_out_simulated_gps INTEGER DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'PRESENT',
        late_minutes INTEGER DEFAULT 0,
        worked_minutes INTEGER DEFAULT 0,
        notes TEXT DEFAULT '',
        UNIQUE(worker_id, work_date)
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        created_at TEXT DEFAULT (datetime('now', 'localtime')),
        worker_id INTEGER REFERENCES workers(id) ON DELETE SET NULL,
        worker_name TEXT DEFAULT '',
        action TEXT NOT NULL,
        reason_code TEXT NOT NULL,
        message TEXT NOT NULL,
        lat REAL,
        lng REAL,
        accuracy_m REAL,
        distance_m REAL,
        face_distance REAL,
        photo_url TEXT DEFAULT '',
        user_agent TEXT DEFAULT ''
      );

      CREATE INDEX IF NOT EXISTS idx_attendance_date ON attendance(work_date);
      CREATE INDEX IF NOT EXISTS idx_attendance_worker ON attendance(worker_id);
      CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);
    `);
  }

  const defaults = {
    godown_name: 'Nasir Jump Cotton Godown',
    godown_lat: '30.1575',
    godown_lng: '71.5249',
    godown_radius_m: '100',
    max_gps_accuracy_m: '150',
    face_match_threshold: '0.48',
    require_liveness: 'true',
    allow_simulated_gps: 'false',
    shift_start: '08:00',
    shift_end: '18:00',
    grace_minutes: '15',
    min_full_day_hours: '8',
    timezone: process.env.GODOWN_TIMEZONE || 'Asia/Karachi',
    admin_password_hash: hashPassword(process.env.ADMIN_INITIAL_PASSWORD || 'nasir1234'),
    admin_password_changed: 'false',
    jwt_secret: process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex'),
  };

  for (const [k, v] of Object.entries(defaults)) {
    await db.run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO NOTHING', [k, v]);
  }
}

async function getAllSettings() {
  await ensureInit();
  const rows = await db.query('SELECT key, value FROM settings');
  const map = {};
  for (const row of rows) {
    map[row.key] = row.value;
  }
  return {
    godownName: map.godown_name || 'Nasir Jump Cotton Godown',
    godownLat: parseFloat(map.godown_lat || '30.1575'),
    godownLng: parseFloat(map.godown_lng || '71.5249'),
    godownRadiusM: parseFloat(map.godown_radius_m || '100'),
    maxGpsAccuracyM: parseFloat(map.max_gps_accuracy_m || '150'),
    faceMatchThreshold: parseFloat(map.face_match_threshold || '0.48'),
    requireLiveness: map.require_liveness !== 'false',
    allowSimulatedGps: map.allow_simulated_gps === 'true',
    shiftStart: map.shift_start || '08:00',
    shiftEnd: map.shift_end || '18:00',
    graceMinutes: parseInt(map.grace_minutes || '15', 10),
    minFullDayHours: parseFloat(map.min_full_day_hours || '8'),
    timezone: map.timezone || 'Asia/Karachi',
    adminPasswordChanged: map.admin_password_changed === 'true',
    _raw: map,
  };
}

async function getPublicSettings() {
  const s = await getAllSettings();
  return {
    godownName: s.godownName,
    godownLat: s.godownLat,
    godownLng: s.godownLng,
    godownRadiusM: s.godownRadiusM,
    maxGpsAccuracyM: s.maxGpsAccuracyM,
    requireLiveness: s.requireLiveness,
    allowSimulatedGps: s.allowSimulatedGps,
    shiftStart: s.shiftStart,
    shiftEnd: s.shiftEnd,
    graceMinutes: s.graceMinutes,
    minFullDayHours: s.minFullDayHours,
    timezone: s.timezone,
  };
}

async function setSetting(key, value) {
  await ensureInit();
  await db.run(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value',
    [key, String(value)]
  );
}

function getDatePartsInTz(date = new Date(), timeZone = 'Asia/Karachi') {
  try {
    const fmt = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
    const parts = {};
    for (const p of fmt.formatToParts(date)) {
      if (p.type !== 'literal') parts[p.type] = p.value;
    }
    const hour = parts.hour === '24' ? '00' : parts.hour;
    return {
      year: parts.year,
      month: parts.month,
      day: parts.day,
      hour: Number(hour),
      minute: Number(parts.minute),
      second: Number(parts.second),
      dateStr: `${parts.year}-${parts.month}-${parts.day}`,
      timestampStr: `${parts.year}-${parts.month}-${parts.day} ${hour}:${parts.minute}:${parts.second}`,
    };
  } catch {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    const hh = String(date.getHours()).padStart(2, '0');
    const mm = String(date.getMinutes()).padStart(2, '0');
    const ss = String(date.getSeconds()).padStart(2, '0');
    return {
      year: String(y),
      month: m,
      day: d,
      hour: date.getHours(),
      minute: date.getMinutes(),
      second: date.getSeconds(),
      dateStr: `${y}-${m}-${d}`,
      timestampStr: `${y}-${m}-${d} ${hh}:${mm}:${ss}`,
    };
  }
}

function getLocalDateString(date = new Date(), timeZone = 'Asia/Karachi') {
  return getDatePartsInTz(date, timeZone).dateStr;
}

function getLocalTimestampString(date = new Date(), timeZone = 'Asia/Karachi') {
  return getDatePartsInTz(date, timeZone).timestampStr;
}

function isUniqueConstraintError(err) {
  if (!err) return false;
  return err.code === '23505' || String(err.message || '').includes('UNIQUE');
}

module.exports = {
  db,
  IS_POSTGRES,
  IS_VERCEL,
  DATA_DIR,
  UPLOADS_DIR,
  ensureInit,
  hashPassword,
  verifyPassword,
  getAllSettings,
  getPublicSettings,
  setSetting,
  getDatePartsInTz,
  getLocalDateString,
  getLocalTimestampString,
  isUniqueConstraintError,
};
