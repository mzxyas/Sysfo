/* Sysfo — invite-only bio link pages.  Run: npm install && npm start */
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const multer = require('multer');

const { db, DATA_DIR, getSetting, setSetting, audit, isPremium, linkLimit, ensureOwner } = require('./lib/db');
const sec = require('./lib/security');
const { PLATFORMS, BY_ID, normalizeLinkValue } = require('./lib/platforms');
const view = require('./views/render');

if (process.argv.includes('--seal')) { sec.seal(); console.log('Integrity seal updated.'); process.exit(0); }

const PORT = parseInt(process.env.PORT, 10) || 3000;
const SECURE = process.env.COOKIE_SECURE === '1';
const UPLOAD_DIR = path.join(__dirname, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// ---------- anti-tamper ----------
if (!sec.checkIntegrity()) {
  console.error('\n[!] Integrity check FAILED: core Sysfo files were modified since the last seal.');
  audit('system', 'integrity_mismatch');
  if (process.env.STRICT_INTEGRITY === '1') { console.error('    STRICT_INTEGRITY=1 -> refusing to start. If you changed the code yourself run: node server.js --seal\n'); process.exit(1); }
  console.error('    Continuing (set STRICT_INTEGRITY=1 to refuse). If YOU changed the code run: node server.js --seal\n');
}

// ---------- first run: owner account ----------
const created = ensureOwner();
if (created) {
  console.log('\n=====================  OWNER ACCOUNT CREATED  =====================');
  console.log(' Username :', created.username);
  console.log(' Password :', created.password, created.generated ? '(random — change it in Dashboard → Account)' : '');
  console.log(' Owner panel: /admin   (log in first)');
  console.log('===================================================================\n');
}

const app = express();
app.disable('x-powered-by');
if (process.env.TRUST_PROXY) app.set('trust proxy', 1);

app.use((req, res, next) => {
  res.set({
    'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    ...(SECURE ? { 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains' } : {}),
  });
  next();
});

app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h', index: false }));
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '1d', index: false, dotfiles: 'deny', setHeaders: r => r.set('Content-Security-Policy', "default-src 'none'; sandbox") }));

app.use(sec.cookieParser);
app.use(express.json({ limit: '50kb' }));
app.use(express.urlencoded({ extended: false, limit: '20kb' }));
app.use(sec.csrf(SECURE));
app.use((req, res, next) => { req.user = sec.sessionUser(req); next(); });

const html = (res, s, code = 200) => res.status(code).type('html').set('Cache-Control', 'no-store').send(s);
const needUser = (req, res, next) => {
  if (req.user) return next();
  if (req.path.startsWith('/api')) return res.status(401).json({ error: 'Not logged in' });
  res.redirect('/login');
};
// Owner-only. Non-owners get a plain 404 so the panel's existence isn't advertised.
const needOwner = (req, res, next) => {
  if (req.user && req.user.role === 'owner') return next();
  if (req.path.startsWith('/api')) return res.status(404).json({ error: 'Not found' });
  html(res, view.notFound(), 404);
};

const RESERVED = new Set(['admin', 'administrator', 'owner', 'login', 'logout', 'register', 'signup', 'dashboard', 'api', 'uploads', 'icons', 'style', 'static', 'sysfo', 'support', 'help', 'terms', 'privacy', 'settings', 'root', 'null', 'undefined', 'favicon', 'robots', 'staff', 'mod', 'moderator', 'system', 'about', 'contact', 'premium']);
const USERNAME_RE = /^[a-z0-9_]{3,20}$/;
const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max);
const hex = v => /^#[0-9a-fA-F]{6}$/.test(v || '');
const clamp = (v, lo, hi, d) => { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };

// ---------- invite codes ----------
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O/1/I/L
function makeCode() {
  let s = '';
  const bytes = crypto.randomBytes(16);
  for (let i = 0; i < 16; i++) s += ALPHABET[bytes[i] % ALPHABET.length];
  return s.match(/.{4}/g).join('-');
}
const normCode = s => { const c = String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16); return c.length === 16 ? c.match(/.{4}/g).join('-') : ''; };

// ===================================================================== pages
app.get('/', (req, res) => html(res, view.landing({ user: req.user })));

app.get('/login', (req, res) => req.user ? res.redirect('/dashboard') : html(res, view.authPage({ mode: 'login', csrf: res.locals.csrf })));
app.get('/register', (req, res) => {
  if (req.user) return res.redirect('/dashboard');
  const ts = String(Date.now());
  html(res, view.authPage({ mode: 'register', csrf: res.locals.csrf, ts: `${ts}.${sec.hmac('reg:' + ts)}`, values: { invite: normCode(req.query.invite) } }));
});

const DUMMY_HASH = bcrypt.hashSync('sysfo-dummy-password', 12);

app.post('/login', sec.limiter('login-ip', 25, 15 * 60_000), (req, res) => {
  const username = clean(req.body.username, 20).toLowerCase();
  const password = String(req.body.password || '').slice(0, 128);
  const key = `login:${req.ip}:${username}`;
  const fail = msg => html(res, view.authPage({ mode: 'login', csrf: res.locals.csrf, error: msg, values: { username } }), 401);
  if (!sec.peek(key, 8)) return html(res, view.authPage({ mode: 'login', csrf: res.locals.csrf, error: 'Too many attempts. Try again in a few minutes.', values: { username } }), 429);
  const u = db.prepare('SELECT * FROM users WHERE username=?').get(username);
  const ok = bcrypt.compareSync(password, u ? u.pass_hash : DUMMY_HASH);
  if (!u || !ok) { sec.hit(key, 8, 15 * 60_000); return fail('Wrong username or password.'); }
  if (u.banned) return fail('This account has been suspended.');
  sec.clear(key);
  sec.createSession(res, u.id, req.ip, SECURE);
  audit(u.username, 'login', req.ip);
  res.redirect('/dashboard');
});

app.post('/register', sec.limiter('register-ip', 12, 3600_000), (req, res) => {
  const b = req.body || {};
  const values = { username: clean(b.username, 20).toLowerCase(), invite: normCode(b.invite) };
  const show = (msg, code = 400) => {
    const ts = String(Date.now());
    html(res, view.authPage({ mode: 'register', csrf: res.locals.csrf, error: msg, values, ts: `${ts}.${sec.hmac('reg:' + ts)}` }), code);
  };
  // Layered checks. Every one runs on the SERVER, so editing the page in the browser can't skip them.
  if (getSetting('registration_open') !== '1') return show('Registration is currently closed.', 403);
  if (b.website) { audit('system', 'honeypot', req.ip); return show('Could not create the account.'); }         // bots fill hidden field
  const [t, sig] = String(b.t || '').split('.');
  const age = Date.now() - parseInt(t, 10);
  if (!t || !sig || !sec.safeEq(sig, sec.hmac('reg:' + t)) || !(age > 2000 && age < 2 * 3600_000)) return show('This form expired or was submitted too fast. Please try again.');
  const failKey = `invfail:${req.ip}`;
  if (!sec.peek(failKey, 8)) return show('Too many invalid invite attempts. Try again later.', 429);

  const password = String(b.password || '');
  if (!values.invite) { sec.hit(failKey, 8, 15 * 60_000); return show('That invite code isn’t valid.'); }
  if (!USERNAME_RE.test(values.username)) return show('Username must be 3–20 characters: a–z, 0–9 or underscore.');
  if (password.length < 8 || password.length > 128) return show('Password must be 8–128 characters.');
  const hash = bcrypt.hashSync(password, 12);

  // Atomic: the invite is consumed in the same transaction that creates the account (no race / double use).
  const run = db.transaction(() => {
    const inv = db.prepare('SELECT * FROM invites WHERE code=?').get(values.invite);
    if (!inv || inv.used_by || inv.revoked || (inv.expires_at && inv.expires_at < Date.now())) return { err: 'invite' };
    if (RESERVED.has(values.username) || db.prepare('SELECT 1 FROM users WHERE username=?').get(values.username)) return { err: 'name' };
    let premium = 0, until = null;
    if (inv.premium_days !== 0) { premium = 1; until = inv.premium_days === -1 ? null : Date.now() + inv.premium_days * 864e5; }
    const info = db.prepare('INSERT INTO users(username,pass_hash,created_at,invite_code,display_name,is_premium,premium_until) VALUES (?,?,?,?,?,?,?)')
      .run(values.username, hash, Date.now(), inv.code, values.username, premium, until);
    const upd = db.prepare('UPDATE invites SET used_by=?, used_at=? WHERE id=? AND used_by IS NULL').run(info.lastInsertRowid, Date.now(), inv.id);
    if (upd.changes !== 1) throw new Error('invite race');
    return { id: info.lastInsertRowid };
  });
  let r;
  try { r = run(); } catch { return show('That invite code isn’t valid.'); }
  if (r.err === 'invite') { sec.hit(failKey, 8, 15 * 60_000); audit('system', 'bad_invite', `${req.ip} ${values.invite}`); return show('That invite code isn’t valid or was already used.'); }
  if (r.err === 'name') return show('That username is taken.');
  audit(values.username, 'registered', `invite ${values.invite}`);
  sec.createSession(res, r.id, req.ip, SECURE);
  res.redirect('/dashboard');
});

app.post('/logout', (req, res) => { sec.destroySession(req, res); res.redirect('/'); });

app.get('/dashboard', needUser, (req, res) => html(res, view.appShell({ title: 'Dashboard', csrf: res.locals.csrf, script: '/dashboard.js', user: req.user })));
app.get('/admin', needOwner, (req, res) => html(res, view.appShell({ title: 'Owner panel', csrf: res.locals.csrf, script: '/admin.js', user: req.user, admin: true })));

// ===================================================================== user API
const publicMe = u => ({
  username: u.username, role: u.role, display_name: u.display_name, bio: u.bio, avatar: u.avatar,
  bg_color: u.bg_color, accent: u.accent, bg_image: u.bg_image, grad_on: u.grad_on, grad_a: u.grad_a, grad_b: u.grad_b,
  grad_angle: u.grad_angle, card_blur: u.card_blur, card_opacity: u.card_opacity, name_effect: u.name_effect,
  avatar_shape: u.avatar_shape, particles: u.particles, show_views: u.show_views, views: u.views,
  premium: isPremium(u), premium_until: u.is_premium ? u.premium_until : null, lifetime: u.role === 'owner' || (!!u.is_premium && !u.premium_until),
});
const myLinks = id => db.prepare('SELECT id,platform,label,url,enabled FROM links WHERE user_id=? ORDER BY position,id').all(id);

app.get('/api/me', needUser, (req, res) => {
  res.json({
    user: publicMe(req.user), links: myLinks(req.user.id), linkLimit: linkLimit(req.user),
    platforms: PLATFORMS.map(p => ({ id: p.id, name: p.name, icon: p.icon, placeholder: p.placeholder })),
  });
});

app.post('/api/profile', needUser, (req, res) => {
  const b = req.body || {}, u = req.user, prem = isPremium(u);
  const f = {
    display_name: clean(b.display_name, 32) || u.username,
    bio: clean(b.bio, 200),
    bg_color: hex(b.bg_color) ? b.bg_color : u.bg_color,
    show_views: b.show_views ? 1 : 0,
  };
  if (prem) { // premium-only fields are ignored for free accounts (and not rendered publicly if premium lapses)
    Object.assign(f, {
      accent: hex(b.accent) ? b.accent : u.accent,
      grad_on: b.grad_on ? 1 : 0,
      grad_a: hex(b.grad_a) ? b.grad_a : u.grad_a,
      grad_b: hex(b.grad_b) ? b.grad_b : u.grad_b,
      grad_angle: clamp(b.grad_angle, 0, 360, u.grad_angle),
      card_blur: clamp(b.card_blur, 0, 24, 0),
      card_opacity: clamp(b.card_opacity, 0, 80, 0),
      name_effect: ['none', 'glow', 'rainbow', 'shimmer'].includes(b.name_effect) ? b.name_effect : 'none',
      avatar_shape: ['circle', 'rounded', 'square'].includes(b.avatar_shape) ? b.avatar_shape : 'circle',
      particles: b.particles ? 1 : 0,
    });
  }
  const cols = Object.keys(f);
  db.prepare(`UPDATE users SET ${cols.map(c => c + '=@' + c).join(',')} WHERE id=@id`).run({ ...f, id: u.id });
  res.json({ ok: true });
});

// ----- uploads
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } });
const uploadOne = (req, res, next) => upload.single('file')(req, res, err => err ? res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'File too large (max 5 MB).' : 'Upload failed.' }) : next());
function saveImage(file, maxBytes) {
  if (!file) return { error: 'No file received.' };
  if (file.size > maxBytes) return { error: `File too large (max ${Math.round(maxBytes / 1048576)} MB).` };
  const ext = sec.sniffImage(file.buffer);
  if (!ext) return { error: 'Only PNG, JPG, GIF or WEBP images are allowed.' };
  const name = crypto.randomBytes(16).toString('hex') + '.' + ext;
  fs.writeFileSync(path.join(UPLOAD_DIR, name), file.buffer, { mode: 0o644 });
  return { name };
}
const rmUpload = n => { if (n && /^[a-f0-9]{32}\.(png|jpg|gif|webp)$/.test(n)) fs.rm(path.join(UPLOAD_DIR, n), { force: true }, () => {}); };

app.post('/api/avatar', needUser, sec.limiter('upload', 30, 3600_000), uploadOne, (req, res) => {
  const r = saveImage(req.file, 2 * 1024 * 1024);
  if (r.error) return res.status(400).json({ error: r.error });
  rmUpload(req.user.avatar);
  db.prepare('UPDATE users SET avatar=? WHERE id=?').run(r.name, req.user.id);
  res.json({ ok: true, avatar: r.name });
});
app.delete('/api/avatar', needUser, (req, res) => { rmUpload(req.user.avatar); db.prepare('UPDATE users SET avatar=NULL WHERE id=?').run(req.user.id); res.json({ ok: true }); });

app.post('/api/background', needUser, sec.limiter('upload', 30, 3600_000), (req, res, next) => {
  if (!isPremium(req.user)) return res.status(403).json({ error: 'Custom background images are a Premium feature.' });
  next();
}, uploadOne, (req, res) => {
  const r = saveImage(req.file, 5 * 1024 * 1024);
  if (r.error) return res.status(400).json({ error: r.error });
  rmUpload(req.user.bg_image);
  db.prepare('UPDATE users SET bg_image=? WHERE id=?').run(r.name, req.user.id);
  res.json({ ok: true, bg_image: r.name });
});
app.delete('/api/background', needUser, (req, res) => { rmUpload(req.user.bg_image); db.prepare('UPDATE users SET bg_image=NULL WHERE id=?').run(req.user.id); res.json({ ok: true }); });

// ----- links
const linkRow = (uid, id) => db.prepare('SELECT * FROM links WHERE id=? AND user_id=?').get(id, uid);
app.post('/api/links', needUser, (req, res) => {
  const b = req.body || {};
  if (!BY_ID[b.platform]) return res.status(400).json({ error: 'Pick a platform.' });
  const n = db.prepare('SELECT COUNT(*) c FROM links WHERE user_id=?').get(req.user.id).c;
  if (n >= linkLimit(req.user)) return res.status(403).json({ error: `Link limit reached (${linkLimit(req.user)}). ${isPremium(req.user) ? '' : 'Premium raises it.'}` });
  const v = normalizeLinkValue(b.platform, b.url);
  if (!v.ok) return res.status(400).json({ error: v.error });
  const pos = (db.prepare('SELECT COALESCE(MAX(position),-1)+1 p FROM links WHERE user_id=?').get(req.user.id).p);
  const info = db.prepare('INSERT INTO links(user_id,platform,label,url,position) VALUES (?,?,?,?,?)').run(req.user.id, b.platform, clean(b.label, 40), v.value, pos);
  res.json({ ok: true, id: info.lastInsertRowid });
});
app.put('/api/links/:id', needUser, (req, res) => {
  const l = linkRow(req.user.id, parseInt(req.params.id, 10));
  if (!l) return res.status(404).json({ error: 'Not found' });
  const b = req.body || {};
  let url = l.url;
  if ('url' in b) { const v = normalizeLinkValue(l.platform, b.url); if (!v.ok) return res.status(400).json({ error: v.error }); url = v.value; }
  db.prepare('UPDATE links SET label=?, url=?, enabled=? WHERE id=?')
    .run('label' in b ? clean(b.label, 40) : l.label, url, 'enabled' in b ? (b.enabled ? 1 : 0) : l.enabled, l.id);
  res.json({ ok: true });
});
app.delete('/api/links/:id', needUser, (req, res) => { db.prepare('DELETE FROM links WHERE id=? AND user_id=?').run(parseInt(req.params.id, 10), req.user.id); res.json({ ok: true }); });
app.post('/api/links-order', needUser, (req, res) => {
  const ids = Array.isArray(req.body.ids) ? req.body.ids.map(Number).filter(Number.isInteger) : [];
  const upd = db.prepare('UPDATE links SET position=? WHERE id=? AND user_id=?');
  db.transaction(() => ids.forEach((id, i) => upd.run(i, id, req.user.id)))();
  res.json({ ok: true });
});

// ----- account
app.post('/api/password', needUser, sec.limiter('pw', 10, 3600_000), (req, res) => {
  const { current, next } = req.body || {};
  if (!bcrypt.compareSync(String(current || ''), req.user.pass_hash)) return res.status(403).json({ error: 'Current password is wrong.' });
  if (String(next || '').length < 8 || String(next).length > 128) return res.status(400).json({ error: 'New password must be 8–128 characters.' });
  db.prepare('UPDATE users SET pass_hash=? WHERE id=?').run(bcrypt.hashSync(String(next), 12), req.user.id);
  db.prepare('DELETE FROM sessions WHERE user_id=?').run(req.user.id);
  sec.createSession(res, req.user.id, req.ip, SECURE);
  audit(req.user.username, 'password_changed');
  res.json({ ok: true });
});
app.post('/api/account/delete', needUser, sec.limiter('pw', 10, 3600_000), (req, res) => {
  if (req.user.role === 'owner') return res.status(403).json({ error: 'The owner account cannot be deleted.' });
  if (!bcrypt.compareSync(String((req.body || {}).password || ''), req.user.pass_hash)) return res.status(403).json({ error: 'Wrong password.' });
  rmUpload(req.user.avatar); rmUpload(req.user.bg_image);
  db.prepare('DELETE FROM users WHERE id=?').run(req.user.id);
  audit(req.user.username, 'account_deleted');
  sec.destroySession(req, res);
  res.json({ ok: true });
});

// ===================================================================== owner API
const adm = [needUser, needOwner];
app.get('/api/admin/overview', adm, (req, res) => {
  const c = sql => db.prepare(sql).get().c;
  res.json({
    stats: {
      users: c('SELECT COUNT(*) c FROM users'),
      premium: db.prepare('SELECT * FROM users').all().filter(isPremium).length,
      banned: c('SELECT COUNT(*) c FROM users WHERE banned=1'),
      invites_unused: c('SELECT COUNT(*) c FROM invites WHERE used_by IS NULL AND revoked=0 AND (expires_at IS NULL OR expires_at>' + Date.now() + ')'),
      invites_used: c('SELECT COUNT(*) c FROM invites WHERE used_by IS NOT NULL'),
      views: c('SELECT COALESCE(SUM(views),0) c FROM users'),
    },
    settings: { registration_open: getSetting('registration_open') === '1', free_link_limit: +getSetting('free_link_limit'), premium_link_limit: +getSetting('premium_link_limit') },
    audit: db.prepare('SELECT ts,actor,action,detail FROM audit ORDER BY id DESC LIMIT 60').all(),
  });
});
app.post('/api/admin/settings', adm, (req, res) => {
  const b = req.body || {};
  if ('registration_open' in b) setSetting('registration_open', b.registration_open ? '1' : '0');
  if ('free_link_limit' in b) setSetting('free_link_limit', clamp(b.free_link_limit, 1, 200, 8));
  if ('premium_link_limit' in b) setSetting('premium_link_limit', clamp(b.premium_link_limit, 1, 200, 50));
  audit(req.user.username, 'settings', JSON.stringify(b).slice(0, 200));
  res.json({ ok: true });
});

app.get('/api/admin/invites', adm, (req, res) => {
  res.json({ invites: db.prepare(`SELECT i.id,i.code,i.created_at,i.note,i.premium_days,i.expires_at,i.revoked,i.used_at,u.username used_by
    FROM invites i LEFT JOIN users u ON u.id=i.used_by ORDER BY i.id DESC LIMIT 500`).all() });
});
app.post('/api/admin/invites', adm, (req, res) => {
  const b = req.body || {};
  const count = clamp(b.count, 1, 50, 1);
  const days = b.premium === 'lifetime' ? -1 : clamp(b.premium_days, 0, 3650, 0);
  const exp = clamp(b.expires_days, 0, 3650, 0);
  const ins = db.prepare('INSERT INTO invites(code,created_at,note,premium_days,expires_at) VALUES (?,?,?,?,?)');
  const codes = [];
  db.transaction(() => { for (let i = 0; i < count; i++) { const code = makeCode(); ins.run(code, Date.now(), clean(b.note, 80), days, exp ? Date.now() + exp * 864e5 : null); codes.push(code); } })();
  audit(req.user.username, 'invites_created', `${count}x premium_days=${days}`);
  res.json({ ok: true, codes });
});
app.post('/api/admin/invites/:id/revoke', adm, (req, res) => { db.prepare('UPDATE invites SET revoked=1 WHERE id=? AND used_by IS NULL').run(+req.params.id); audit(req.user.username, 'invite_revoked', req.params.id); res.json({ ok: true }); });
app.delete('/api/admin/invites/:id', adm, (req, res) => { db.prepare('DELETE FROM invites WHERE id=? AND used_by IS NULL').run(+req.params.id); res.json({ ok: true }); });

app.get('/api/admin/users', adm, (req, res) => {
  const q = '%' + clean(req.query.q, 30).replace(/[%_]/g, '') + '%';
  const rows = db.prepare('SELECT * FROM users WHERE username LIKE ? OR display_name LIKE ? ORDER BY id DESC LIMIT 300').all(q, q);
  res.json({ users: rows.map(u => ({ id: u.id, username: u.username, display_name: u.display_name, role: u.role, banned: u.banned, premium: isPremium(u), premium_until: u.premium_until, lifetime: u.role === 'owner' || (!!u.is_premium && !u.premium_until), views: u.views, created_at: u.created_at, invite_code: u.invite_code })) });
});
const targetUser = (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(+req.params.id);
  if (!u) { res.status(404).json({ error: 'User not found' }); return null; }
  if (u.role === 'owner') { res.status(403).json({ error: 'The owner account can’t be changed here.' }); return null; }
  return u;
};
app.post('/api/admin/users/:id/premium', adm, (req, res) => {
  const u = targetUser(req, res); if (!u) return;
  const d = (req.body || {}).days;       // 0 = remove, -1 = lifetime, N = N days from now (or from current expiry)
  if (d === 'lifetime' || d === -1) db.prepare('UPDATE users SET is_premium=1, premium_until=NULL WHERE id=?').run(u.id);
  else if (+d === 0) db.prepare('UPDATE users SET is_premium=0, premium_until=NULL WHERE id=?').run(u.id);
  else { const days = clamp(d, 1, 3650, 30); const base = isPremium(u) && u.premium_until ? u.premium_until : Date.now(); db.prepare('UPDATE users SET is_premium=1, premium_until=? WHERE id=?').run(base + days * 864e5, u.id); }
  audit(req.user.username, 'premium', `${u.username} -> ${d}`);
  res.json({ ok: true });
});
app.post('/api/admin/users/:id/ban', adm, (req, res) => {
  const u = targetUser(req, res); if (!u) return;
  const banned = (req.body || {}).banned ? 1 : 0;
  db.prepare('UPDATE users SET banned=? WHERE id=?').run(banned, u.id);
  if (banned) db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id);
  audit(req.user.username, banned ? 'ban' : 'unban', u.username);
  res.json({ ok: true });
});
app.post('/api/admin/users/:id/reset-password', adm, (req, res) => {
  const u = targetUser(req, res); if (!u) return;
  const pw = crypto.randomBytes(9).toString('base64url');
  db.prepare('UPDATE users SET pass_hash=? WHERE id=?').run(bcrypt.hashSync(pw, 12), u.id);
  db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id);
  audit(req.user.username, 'password_reset', u.username);
  res.json({ ok: true, password: pw });
});
app.delete('/api/admin/users/:id', adm, (req, res) => {
  const u = targetUser(req, res); if (!u) return;
  rmUpload(u.avatar); rmUpload(u.bg_image);
  db.prepare('DELETE FROM users WHERE id=?').run(u.id);
  audit(req.user.username, 'user_deleted', u.username);
  res.json({ ok: true });
});

// ===================================================================== public profile (guns.lol style: /username)
app.get('/:username', (req, res) => {
  const name = String(req.params.username || '').toLowerCase();
  if (!USERNAME_RE.test(name)) return html(res, view.notFound(), 404);
  const u = db.prepare('SELECT * FROM users WHERE username=? AND banned=0').get(name);
  if (!u) return html(res, view.notFound(), 404);
  if (!(req.user && req.user.id === u.id) && sec.hit(`view:${u.id}:${req.ip}`, 1, 30 * 60_000)) {
    db.prepare('UPDATE users SET views=views+1 WHERE id=?').run(u.id);
    u.views += 1;
  }
  res.set('Cache-Control', 'no-cache');
  res.type('html').send(view.profile({ u, links: db.prepare('SELECT * FROM links WHERE user_id=? ORDER BY position,id').all(u.id), premium: isPremium(u) }));
});

app.use((req, res) => req.path.startsWith('/api') ? res.status(404).json({ error: 'Not found' }) : html(res, view.notFound(), 404));
app.use((err, req, res, _next) => { console.error(err); res.status(500).type('text').send('Something went wrong.'); });

app.listen(PORT, () => console.log(`Sysfo running → http://localhost:${PORT}`));
