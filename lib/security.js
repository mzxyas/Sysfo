const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { db, DATA_DIR, audit } = require('./db');

// ---------- secret (used to sign the registration-form timestamp) ----------
const SECRET_FILE = path.join(DATA_DIR, '.secret');
if (!fs.existsSync(SECRET_FILE)) fs.writeFileSync(SECRET_FILE, crypto.randomBytes(48).toString('hex'), { mode: 0o600 });
const SECRET = fs.readFileSync(SECRET_FILE, 'utf8').trim();
const hmac = s => crypto.createHmac('sha256', SECRET).update(s).digest('hex');

const safeEq = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

// ---------- in-memory rate limiter ----------
const buckets = new Map();
function hit(key, max, windowMs) {
  const now = Date.now();
  let b = buckets.get(key);
  if (!b || b.reset < now) { b = { n: 0, reset: now + windowMs }; buckets.set(key, b); }
  b.n++;
  return b.n <= max;
}
const peek = (key, max) => { const b = buckets.get(key); return !(b && b.reset > Date.now() && b.n >= max); };
const clear = key => buckets.delete(key);
setInterval(() => { const now = Date.now(); for (const [k, b] of buckets) if (b.reset < now) buckets.delete(k); }, 60_000).unref();
function limiter(name, max, windowMs) {
  return (req, res, next) => {
    if (hit(`${name}:${req.ip}`, max, windowMs)) return next();
    res.status(429);
    if (req.path.startsWith('/api')) return res.json({ error: 'Too many requests. Slow down.' });
    res.type('text').send('Too many requests. Try again later.');
  };
}

// ---------- sessions (server side; cookie holds an opaque random token) ----------
const SESSION_DAYS = 14;
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
function createSession(res, userId, ip, secure) {
  const token = crypto.randomBytes(32).toString('base64url');
  const now = Date.now();
  db.prepare('INSERT INTO sessions(id,user_id,created_at,expires_at,ip) VALUES (?,?,?,?,?)')
    .run(sha(token), userId, now, now + SESSION_DAYS * 864e5, ip);
  res.cookie('sf_sid', token, { httpOnly: true, sameSite: 'lax', secure, maxAge: SESSION_DAYS * 864e5, path: '/' });
}
function destroySession(req, res) {
  const t = req.cookies.sf_sid;
  if (t) db.prepare('DELETE FROM sessions WHERE id=?').run(sha(t));
  res.clearCookie('sf_sid', { path: '/' });
}
function sessionUser(req) {
  const t = req.cookies.sf_sid;
  if (!t) return null;
  const row = db.prepare(
    `SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=? AND s.expires_at>?`
  ).get(sha(t), Date.now());
  if (!row || row.banned) return null;
  return row;
}
setInterval(() => db.prepare('DELETE FROM sessions WHERE expires_at<?').run(Date.now()), 3600_000).unref();

// ---------- cookies without extra deps ----------
function cookieParser(req, _res, next) {
  req.cookies = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) { try { req.cookies[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim()); } catch { /* ignore */ } }
  }
  next();
}

// ---------- CSRF: double-submit cookie + Origin check ----------
function csrf(secure) {
  return (req, res, next) => {
    let tok = req.cookies.sf_csrf;
    if (!tok || !/^[\w-]{20,}$/.test(tok)) {
      tok = crypto.randomBytes(24).toString('base64url');
      res.cookie('sf_csrf', tok, { sameSite: 'strict', secure, path: '/' });
      req.cookies.sf_csrf = tok;
    }
    res.locals.csrf = tok;
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const origin = req.get('origin');
    if (origin) {
      try { if (new URL(origin).host !== req.get('host')) return deny(); } catch { return deny(); }
    }
    const sent = req.get('x-csrf-token') || (req.body && req.body._csrf) || (req.query && req.query._csrf);
    if (!sent || !safeEq(sent, tok)) return deny();
    next();
    function deny() { audit('system', 'csrf_blocked', req.ip + ' ' + req.path); res.status(403).json({ error: 'Security check failed. Refresh the page.' }); }
  };
}

// ---------- uploads: verify real file type from magic bytes (never trust the filename / mimetype) ----------
function sniffImage(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0x89 && buf.slice(1, 4).toString() === 'PNG') return 'png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.slice(0, 3).toString() === 'GIF') return 'gif';
  if (buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') return 'webp';
  return null;
}

// ---------- tamper check ("anti-crack" layer) ----------
// Hashes the core server files. If someone edits them (e.g. to disable the invite check) the
// mismatch is logged and, with STRICT_INTEGRITY=1, the server refuses to start.
// After YOU change code on purpose, run:  node server.js --seal
const ROOT = path.join(__dirname, '..');
const CORE = ['server.js', 'lib/db.js', 'lib/security.js', 'lib/platforms.js', 'views/render.js'];
function fingerprint() {
  const h = crypto.createHash('sha256');
  for (const f of CORE) { h.update(f); h.update(fs.readFileSync(path.join(ROOT, f))); }
  return h.digest('hex');
}
const SEAL_FILE = path.join(DATA_DIR, 'integrity.seal');
function seal() { fs.writeFileSync(SEAL_FILE, hmac('seal:' + fingerprint())); }
function checkIntegrity() {
  if (!fs.existsSync(SEAL_FILE)) { seal(); return true; }
  return safeEq(fs.readFileSync(SEAL_FILE, 'utf8').trim(), hmac('seal:' + fingerprint()));
}

module.exports = {
  hmac, safeEq, hit, peek, clear, limiter, createSession, destroySession, sessionUser,
  cookieParser, csrf, sniffImage, seal, checkIntegrity,
};
