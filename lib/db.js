const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');

const DATA_DIR = process.env.SYSFO_DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new Database(path.join(DATA_DIR, 'sysfo.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  pass_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user',
  banned INTEGER NOT NULL DEFAULT 0,
  is_premium INTEGER NOT NULL DEFAULT 0,
  premium_until INTEGER,
  created_at INTEGER NOT NULL,
  invite_code TEXT,
  views INTEGER NOT NULL DEFAULT 0,
  display_name TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  avatar TEXT,
  bg_color TEXT NOT NULL DEFAULT '#0a0a0a',
  accent TEXT NOT NULL DEFAULT '#ffffff',
  bg_image TEXT,
  grad_on INTEGER NOT NULL DEFAULT 0,
  grad_a TEXT NOT NULL DEFAULT '#0a0a0a',
  grad_b TEXT NOT NULL DEFAULT '#2a1a4a',
  grad_angle INTEGER NOT NULL DEFAULT 135,
  card_blur INTEGER NOT NULL DEFAULT 0,
  card_opacity INTEGER NOT NULL DEFAULT 0,
  name_effect TEXT NOT NULL DEFAULT 'none',
  avatar_shape TEXT NOT NULL DEFAULT 'circle',
  particles INTEGER NOT NULL DEFAULT 0,
  show_views INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS links (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  platform TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_links_user ON links(user_id, position);
CREATE TABLE IF NOT EXISTS invites (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  premium_days INTEGER NOT NULL DEFAULT 0,  -- 0 = none, N = N days, -1 = lifetime
  expires_at INTEGER,
  revoked INTEGER NOT NULL DEFAULT 0,
  used_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  used_at INTEGER
);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,               -- sha256 of the cookie token (raw token never stored)
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  ip TEXT
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts INTEGER NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT ''
);
`);

const DEFAULT_SETTINGS = {
  registration_open: '1',   // owner can pause all signups, even with valid invites
  free_link_limit: '8',
  premium_link_limit: '50',
};
for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
  db.prepare('INSERT OR IGNORE INTO settings(key, value) VALUES (?, ?)').run(k, v);
}

const getSetting = k => (db.prepare('SELECT value FROM settings WHERE key=?').get(k) || {}).value;
const setSetting = (k, v) => db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k, String(v));
const audit = (actor, action, detail = '') =>
  db.prepare('INSERT INTO audit(ts,actor,action,detail) VALUES (?,?,?,?)').run(Date.now(), actor, action, String(detail).slice(0, 500));

function isPremium(u) {
  if (!u) return false;
  if (u.role === 'owner') return true;
  return !!u.is_premium && (!u.premium_until || u.premium_until > Date.now());
}
function linkLimit(u) {
  if (u.role === 'owner') return 200;
  return parseInt(getSetting(isPremium(u) ? 'premium_link_limit' : 'free_link_limit'), 10) || 8;
}

// First run: create the owner account (Conspiracy) with Roblox / Instagram / Snapchat / Discord links.
function ensureOwner() {
  const exists = db.prepare("SELECT id FROM users WHERE role='owner'").get();
  if (exists) return null;
  const username = (process.env.OWNER_USERNAME || 'conspiracy').toLowerCase();
  let password = process.env.OWNER_PASSWORD;
  let generated = false;
  if (!password) {
    password = crypto.randomBytes(9).toString('base64url');
    generated = true;
  }
  const info = db.prepare(
    "INSERT INTO users(username, pass_hash, role, created_at, display_name, bio, bg_color) VALUES (?,?, 'owner', ?, 'Conspiracy', '', '#573362')"
  ).run(username, bcrypt.hashSync(password, 12), Date.now());
  const uid = info.lastInsertRowid;
  const add = db.prepare('INSERT INTO links(user_id, platform, label, url, position) VALUES (?,?,?,?,?)');
  add.run(uid, 'roblox', 'Roblox', 'https://www.roblox.com/users/1855384688/profile?friendshipSourceType=PlayerSearch', 0);
  add.run(uid, 'instagram', 'Instagram', 'https://www.instagram.com/bbg.cxlin14?igsh=dTFjZzlzaDFyOTE1&utm_source=qr', 1);
  add.run(uid, 'snapchat', 'Snapchat', 'https://snapchat.com/t/qbm6ZD18', 2);
  add.run(uid, 'discord', 'Discord', '', 3); // empty = hidden until you add it in the dashboard
  audit('system', 'owner_created', username);
  return { username, password, generated };
}

module.exports = { db, DATA_DIR, getSetting, setSetting, audit, isPremium, linkLimit, ensureOwner };
