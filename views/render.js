// Server-rendered HTML. Everything user-controlled goes through esc().
const { BY_ID } = require('../lib/platforms');

const SITE = 'Sysfo';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const year = () => new Date().getFullYear();
const COPYRIGHT = () => `<footer class="copy">© ${year()} ${SITE}. All rights reserved.</footer>`;
const hexOk = (v, d) => (/^#[0-9a-fA-F]{6}$/.test(v || '') ? v : d);

function layout({ title, body, csrf, scripts = [], bodyClass = '', bodyStyle = '', head = '', themeColor = '#573362' }) {
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="robots" content="index,follow">
<meta name="theme-color" content="${esc(themeColor)}">
${csrf ? `<meta name="csrf" content="${esc(csrf)}">` : ''}
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/style.css">
${head}
</head><body class="${esc(bodyClass)}" style="${esc(bodyStyle)}">
${body}
${scripts.map(s => `<script src="${esc(s)}" defer></script>`).join('\n')}
</body></html>`;
}

function landing({ user }) {
  return layout({
    title: `${SITE} — your link in bio`,
    bodyClass: 'center-page',
    body: `<main class="hero">
  <div class="logo">${SITE}</div>
  <p class="tag">One page for everything you are online.<br>Invite only.</p>
  <div class="cta">
    ${user
      ? `<a class="btn" href="/dashboard">Dashboard</a><a class="btn ghost" href="/${esc(user.username)}">My page</a>`
      : `<a class="btn" href="/login">Log in</a><a class="btn ghost" href="/register">Use an invite</a>`}
  </div>
</main>${COPYRIGHT()}`,
  });
}

function authPage({ mode, csrf, error, values = {}, ts, info }) {
  const isReg = mode === 'register';
  return layout({
    title: `${isReg ? 'Create account' : 'Log in'} — ${SITE}`,
    bodyClass: 'center-page',
    csrf,
    body: `<main class="auth card">
  <a class="logo small" href="/">${SITE}</a>
  <h1>${isReg ? 'Redeem your invite' : 'Welcome back'}</h1>
  ${info ? `<p class="note">${esc(info)}</p>` : ''}
  ${error ? `<p class="error">${esc(error)}</p>` : ''}
  <form method="post" action="/${isReg ? 'register' : 'login'}" autocomplete="off">
    <input type="hidden" name="_csrf" value="${esc(csrf)}">
    ${isReg ? `<input type="hidden" name="t" value="${esc(ts)}">
    <div class="hp" aria-hidden="true"><label>Website <input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>
    <label>Invite code<input name="invite" required maxlength="40" spellcheck="false" autocapitalize="characters" value="${esc(values.invite || '')}" placeholder="XXXX-XXXX-XXXX-XXXX"></label>` : ''}
    <label>Username<input name="username" required maxlength="20" autocapitalize="none" spellcheck="false" value="${esc(values.username || '')}" placeholder="yourname"></label>
    <label>Password<input name="password" type="password" required minlength="8" maxlength="128" autocomplete="${isReg ? 'new-password' : 'current-password'}" placeholder="${isReg ? 'min. 8 characters' : ''}"></label>
    <button class="btn wide" type="submit">${isReg ? 'Create account' : 'Log in'}</button>
  </form>
  <p class="alt">${isReg ? 'Already have an account? <a href="/login">Log in</a>' : 'Have an invite? <a href="/register">Create an account</a>'}</p>
</main>${COPYRIGHT()}`,
  });
}

function notFound() {
  return layout({
    title: `Not found — ${SITE}`, bodyClass: 'center-page',
    body: `<main class="hero"><div class="logo">404</div><p class="tag">This page doesn’t exist (yet).</p><div class="cta"><a class="btn" href="/">Home</a></div></main>${COPYRIGHT()}`,
  });
}

// ---------- public profile ----------
const EYE = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
const CROWN = '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M3 18h18l1-11-5 4-5-8-5 8-5-4z"/></svg>';

function profile({ u, links, premium }) {
  const name = u.display_name || u.username;
  const bg = hexOk(u.bg_color, '#0a0a0a');
  const accent = hexOk(u.accent, '#ffffff');
  const vars = [`--bg:${bg}`];
  let bodyStyle = '';
  let blur = 0, opacity = 0, effect = 'none', shape = 'circle', particles = 0;
  if (premium) {
    vars.push(`--accent:${accent}`);
    if (u.bg_image) bodyStyle += `background-image:linear-gradient(rgba(0,0,0,.35),rgba(0,0,0,.35)),url('/uploads/${esc(u.bg_image)}');background-size:cover;background-position:center;background-attachment:fixed;`;
    else if (u.grad_on) bodyStyle += `background-image:linear-gradient(${parseInt(u.grad_angle, 10) || 135}deg,${hexOk(u.grad_a, bg)},${hexOk(u.grad_b, bg)});background-attachment:fixed;`;
    blur = Math.min(24, Math.max(0, parseInt(u.card_blur, 10) || 0));
    opacity = Math.min(80, Math.max(0, parseInt(u.card_opacity, 10) || 0));
    effect = ['none', 'glow', 'rainbow', 'shimmer'].includes(u.name_effect) ? u.name_effect : 'none';
    shape = ['circle', 'rounded', 'square'].includes(u.avatar_shape) ? u.avatar_shape : 'circle';
    particles = u.particles ? 1 : 0;
  } else {
    vars.push('--accent:#ffffff');
  }
  vars.push(`--blur:${blur}px`, `--op:${opacity / 100}`);
  bodyStyle = vars.join(';') + ';' + bodyStyle;

  const visible = links.filter(l => l.enabled && l.url);
  const items = visible.map(l => {
    const p = BY_ID[l.platform] || BY_ID.custom;
    const label = esc(l.label || p.name);
    const icon = `<span class="ico" style="--i:url(/icons/${esc(p.icon)}.svg)"></span>`;
    if (/^(https?:|mailto:)/i.test(l.url)) {
      return `<a class="social" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer nofollow ugc" title="${label}" aria-label="${label}">${icon}<span class="lbl">${label}</span></a>`;
    }
    return `<button class="social copy-btn" data-copy="${esc(l.url)}" title="${label}: ${esc(l.url)} (click to copy)" aria-label="${label}">${icon}<span class="lbl">${label}</span></button>`;
  }).join('\n');

  return layout({
    title: `${name} — ${SITE}`,
    bodyClass: 'profile-page',
    bodyStyle,
    themeColor: bg,
    scripts: ['/profile.js'],
    head: `<meta property="og:title" content="${esc(name)}"><meta property="og:description" content="${esc(u.bio || name + ' on ' + SITE)}">${u.avatar ? `<meta property="og:image" content="/uploads/${esc(u.avatar)}">` : ''}`,
    body: `${particles ? '<canvas id="fx" aria-hidden="true"></canvas>' : ''}
${u.show_views ? `<div class="views" title="Profile views">${EYE}<span>${Number(u.views).toLocaleString('en-US')}</span></div>` : ''}
<main class="pcard shape-${shape}">
  ${u.avatar ? `<img class="avatar" src="/uploads/${esc(u.avatar)}" alt="${esc(name)}">` : `<div class="avatar ph">${esc(name.slice(0, 1).toUpperCase())}</div>`}
  <h1 class="pname fx-${effect}">${esc(name)}${premium && u.role !== 'owner' ? `<span class="badge" title="Premium">${CROWN}</span>` : ''}${u.role === 'owner' ? `<span class="badge owner" title="Owner">${CROWN}</span>` : ''}</h1>
  ${u.bio ? `<p class="bio">${esc(u.bio)}</p>` : ''}
  <div class="socials">${items}</div>
  <div class="toast" id="toast" role="status">Copied!</div>
</main>
${COPYRIGHT()}`,
  });
}

// ---------- app shells (dashboard + owner panel are rendered client side from JSON APIs) ----------
function appShell({ title, csrf, script, user, admin }) {
  return layout({
    title: `${title} — ${SITE}`, csrf, scripts: ['/common.js', script], bodyClass: 'app',
    body: `<header class="top">
  <a class="logo small" href="/">${SITE}</a>
  <nav>
    <a href="/dashboard"${admin ? '' : ' class="on"'}>Dashboard</a>
    ${user.role === 'owner' ? `<a href="/admin"${admin ? ' class="on"' : ''}>Owner panel</a>` : ''}
    <a href="/${esc(user.username)}" target="_blank" rel="noopener">My page ↗</a>
    <form method="post" action="/logout" class="inline"><input type="hidden" name="_csrf" value="${esc(csrf)}"><button class="linkbtn">Log out</button></form>
  </nav>
</header>
<div id="app" class="wrap"><p class="muted">Loading…</p></div>
${COPYRIGHT()}`,
  });
}

module.exports = { landing, authPage, notFound, profile, appShell, esc };
