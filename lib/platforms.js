// Social / connectable platforms. `kind: 'handle'` means a non-URL value (e.g. a Discord username)
// that gets copied to clipboard when clicked, unless the user pastes a full http(s) link.
const PLATFORMS = [
  { id: 'roblox', name: 'Roblox', icon: 'roblox', placeholder: 'https://www.roblox.com/users/…/profile' },
  { id: 'instagram', name: 'Instagram', icon: 'instagram', placeholder: 'https://instagram.com/username' },
  { id: 'snapchat', name: 'Snapchat', icon: 'snapchat', placeholder: 'https://snapchat.com/add/username' },
  { id: 'discord', name: 'Discord', icon: 'discord', kind: 'handle', placeholder: 'username or https://discord.gg/invite' },
  { id: 'tiktok', name: 'TikTok', icon: 'tiktok', placeholder: 'https://tiktok.com/@username' },
  { id: 'youtube', name: 'YouTube', icon: 'youtube', placeholder: 'https://youtube.com/@channel' },
  { id: 'x', name: 'X / Twitter', icon: 'x', placeholder: 'https://x.com/username' },
  { id: 'twitch', name: 'Twitch', icon: 'twitch', placeholder: 'https://twitch.tv/username' },
  { id: 'kick', name: 'Kick', icon: 'kick', placeholder: 'https://kick.com/username' },
  { id: 'github', name: 'GitHub', icon: 'github', placeholder: 'https://github.com/username' },
  { id: 'spotify', name: 'Spotify', icon: 'spotify', placeholder: 'https://open.spotify.com/user/…' },
  { id: 'soundcloud', name: 'SoundCloud', icon: 'soundcloud', placeholder: 'https://soundcloud.com/username' },
  { id: 'applemusic', name: 'Apple Music', icon: 'applemusic', placeholder: 'https://music.apple.com/…' },
  { id: 'telegram', name: 'Telegram', icon: 'telegram', placeholder: 'https://t.me/username' },
  { id: 'whatsapp', name: 'WhatsApp', icon: 'whatsapp', placeholder: 'https://wa.me/number' },
  { id: 'signal', name: 'Signal', icon: 'signal', placeholder: 'https://signal.me/#eu/…' },
  { id: 'steam', name: 'Steam', icon: 'steam', placeholder: 'https://steamcommunity.com/id/username' },
  { id: 'epicgames', name: 'Epic Games', icon: 'epicgames', kind: 'handle', placeholder: 'Epic username' },
  { id: 'playstation', name: 'PlayStation', icon: 'playstation', kind: 'handle', placeholder: 'PSN ID' },
  { id: 'reddit', name: 'Reddit', icon: 'reddit', placeholder: 'https://reddit.com/u/username' },
  { id: 'pinterest', name: 'Pinterest', icon: 'pinterest', placeholder: 'https://pinterest.com/username' },
  { id: 'facebook', name: 'Facebook', icon: 'facebook', placeholder: 'https://facebook.com/username' },
  { id: 'threads', name: 'Threads', icon: 'threads', placeholder: 'https://threads.net/@username' },
  { id: 'bluesky', name: 'Bluesky', icon: 'bluesky', placeholder: 'https://bsky.app/profile/…' },
  { id: 'tumblr', name: 'Tumblr', icon: 'tumblr', placeholder: 'https://username.tumblr.com' },
  { id: 'vk', name: 'VK', icon: 'vk', placeholder: 'https://vk.com/username' },
  { id: 'patreon', name: 'Patreon', icon: 'patreon', placeholder: 'https://patreon.com/username' },
  { id: 'kofi', name: 'Ko-fi', icon: 'kofi', placeholder: 'https://ko-fi.com/username' },
  { id: 'buymeacoffee', name: 'Buy Me a Coffee', icon: 'buymeacoffee', placeholder: 'https://buymeacoffee.com/username' },
  { id: 'cashapp', name: 'Cash App', icon: 'cashapp', placeholder: 'https://cash.app/$username' },
  { id: 'paypal', name: 'PayPal', icon: 'paypal', placeholder: 'https://paypal.me/username' },
  { id: 'linktree', name: 'Linktree', icon: 'linktree', placeholder: 'https://linktr.ee/username' },
  { id: 'email', name: 'Email', icon: 'mail', kind: 'email', placeholder: 'you@example.com' },
  { id: 'custom', name: 'Custom link / website', icon: 'link', placeholder: 'https://…' },
];
const BY_ID = Object.fromEntries(PLATFORMS.map(p => [p.id, p]));

// Returns { ok, value, error }. Only http(s) URLs and mailto are ever stored as links (blocks javascript:, data:, etc.)
function normalizeLinkValue(platformId, raw) {
  const p = BY_ID[platformId];
  if (!p) return { ok: false, error: 'Unknown platform' };
  let v = String(raw || '').trim();
  if (v.length > 300) return { ok: false, error: 'Value too long' };
  if (v === '') return { ok: true, value: '' }; // allowed: placeholder you fill in later (hidden on public page)
  if (p.kind === 'email') {
    v = v.replace(/^mailto:/i, '');
    if (!/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(v)) return { ok: false, error: 'Enter a valid email address' };
    return { ok: true, value: 'mailto:' + v };
  }
  if (/^https?:\/\//i.test(v)) {
    try { const u = new URL(v); if (!/^https?:$/.test(u.protocol)) throw new Error('bad protocol'); return { ok: true, value: v }; }
    catch { return { ok: false, error: 'That does not look like a valid link' }; }
  }
  if (p.kind === 'handle') {
    if (/[<>"\n\r]/.test(v)) return { ok: false, error: 'Invalid characters' };
    return { ok: true, value: v };
  }
  // no scheme typed -> assume https for convenience (e.g. "instagram.com/me")
  if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(v)) return { ok: true, value: 'https://' + v };
  return { ok: false, error: 'Enter a full link starting with https://' };
}
module.exports = { PLATFORMS, BY_ID, normalizeLinkValue };
