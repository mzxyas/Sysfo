# Sysfo

Invite-only "link in bio" pages (guns.lol style). Your page lives at `/yourname`.

- Public profile with avatar upload, bio, social icons, view counter
- 30+ platforms built in (Roblox, Instagram, Snapchat, Discord, TikTok, YouTube, X, Twitch, GitHub, Spotify, Telegram, WhatsApp, Steam, Reddit, Kick, Cash App ... plus Email and "Custom link / website" for anything else)
- **Invite-only registration** — nobody can create an account without a valid one-time code
- **Owner panel** at `/admin` — create/revoke invites, grant/remove Premium, ban, reset passwords, delete users, close registration, edit limits, activity log
- **Premium** — accent color, name effects (glow / rainbow / shimmer), gradient or image background, glass card, avatar shapes, floating particles, higher link limit. Premium can be attached to an invite code (7 days ... lifetime) or granted later.
- Discord / PSN / Epic style handles are shown as a button that copies the name on click (paste a full invite link instead and it opens).

## Run it

Requires Node.js 22 or newer (https://nodejs.org -> LTS). No compiler needed.

```
npm install
npm start          # or ./start.sh  /  start.bat on Windows
```

Open http://localhost:3000.

**First start creates your owner account**: username `conspiracy`. The password is printed once in the console
(random) — or set your own first: `OWNER_PASSWORD='...' npm start` (Windows: `set OWNER_PASSWORD=...`).
Log in, open **Owner panel -> Invites**, generate codes, send people the signup link (`/register?invite=CODE`).
Your Discord: Dashboard -> Discord row -> type your username -> Save (it stays hidden until you fill it in).

### Settings (environment variables)
| Variable | Meaning |
|---|---|
| `PORT` | default 3000 |
| `OWNER_USERNAME` / `OWNER_PASSWORD` | used only when the owner account is first created |
| `COOKIE_SECURE=1` | set this when serving over HTTPS (recommended in production) |
| `TRUST_PROXY=1` | set when behind nginx / Cloudflare / a host proxy so rate limits see real IPs |
| `STRICT_INTEGRITY=1` | refuse to start if core files were changed (see "Anti-crack") |
| `SYSFO_DATA_DIR` | where the database lives (default `./data`) |

## Putting it online with a domain
guns.lol is somebody else's domain, so Sysfo can't use it. Buy your own (e.g. `sysfo.lol`, `sysfo.gg`, `sysfo.me`) at any
registrar, rent a small VPS (or a host like Railway / Render / Fly.io with a persistent disk), point the domain at it, put
nginx/Caddy in front for free HTTPS, and run with `COOKIE_SECURE=1 TRUST_PROXY=1`. Keep `data/` and `uploads/` on persistent storage and back them up.

## Security / "anti-crack" / anti-bypass — what is actually in here
Everything below is enforced **on the server**, so editing the web page in a browser can't skip it.

- Invite check happens in the same database transaction that creates the account: codes are random (16 chars), single-use, can't be reused, race-proof, can expire or be revoked.
- Failed invite guesses and logins are rate-limited per IP; signup also has a honeypot field and a signed, time-limited form token (blocks scripts that post directly, instantly or with a forged token).
- Owner can switch **registration off** entirely.
- Passwords hashed with bcrypt; sessions are random server-side tokens (HttpOnly cookie); CSRF protection on every write; strict CSP and security headers; all user text escaped; only http(s)/mailto links accepted (no `javascript:`); uploads checked by real file signature (PNG/JPG/GIF/WEBP only, SVG refused), random filenames, size limits.
- The owner panel returns a plain 404 to anyone who isn't the owner. Premium-only settings are ignored by the server for free accounts.
- **Tamper detection**: on start Sysfo fingerprints its core files (`server.js`, `lib/*`, `views/render.js`). If someone edited them (e.g. to remove the invite check) it logs it and, with `STRICT_INTEGRITY=1`, refuses to boot. After *you* change code on purpose, run `node server.js --seal`.

**Honest limit:** no JavaScript project can be made un-crackable if someone gets a copy of the files *and* can run/edit them — the integrity check is a deterrent, not DRM. The real protection is: keep the server on your own machine/host, don't give others the source or shell access, and keep `data/` private (it contains the database and signing secret). Users only ever talk to your running server, where the invite rules can't be bypassed.

## Files
```
server.js        routes, auth, invites, owner API
lib/db.js        database + first-run owner
lib/security.js  sessions, CSRF, rate limits, upload checks, integrity
lib/platforms.js list of socials + link validation   <- add more platforms here (+ an icon in public/icons)
views/render.js  HTML templates (profile page, login, ...)
public/          css, js, icons
data/            database (created on first run — back this up)
uploads/         profile pictures / backgrounds
```
Brand icons come from the Simple Icons project (CC0); the logos themselves belong to their respective owners.

© Sysfo. All rights reserved.
