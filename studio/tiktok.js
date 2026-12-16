// ============================================================
//  studio/tiktok.js — publish an approved post as a photo carousel to
//  the company's own TikTok account (TikTok Content Posting API).
//  - App keys: TIKTOK_CLIENT_KEY / TIKTOK_CLIENT_SECRET from the server
//    .env only. The account is connected once through TikTok login
//    (Login Kit); the access/refresh tokens live in cache/tiktok-auth.json
//    (mode 600). Nothing secret is sent to the browser, put into a URL
//    the browser sees, or logged.
//  - TikTok fetches the images itself from /pub/<token>.jpg on our
//    verified domain (media-travels.com, DNS verified in the TikTok portal).
//  - Before every post the studio shows TikTok's creator info and lets the
//    client choose privacy, comments and the commercial-content disclosure
//    (TikTok's Direct Post rules). Until TikTok approves the app, only
//    SELF_ONLY (private) is accepted by TikTok.
// ============================================================

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const API = 'https://open.tiktokapis.com/v2';
const AUTH_URL = 'https://www.tiktok.com/v2/auth/authorize/';
const SCOPES = 'user.info.basic,video.publish,video.upload';
const AUTH_FILE = process.env.TIKTOK_AUTH_FILE || path.join(__dirname, '..', 'cache', 'tiktok-auth.json');
const OUTPUT = path.join(__dirname, '..', 'output');
const MAX_IMAGES = 35; // TikTok photo post limit
const TITLE_MAX = 90;
const DESC_MAX = 4000;
const URL_RE = /^https:\/\/[\w.-]+\/pub\/[a-f0-9]{64}\.jpg$/;

const key = () => process.env.TIKTOK_CLIENT_KEY || '';
const secret = () => process.env.TIKTOK_CLIENT_SECRET || '';
const configured = () => /^[A-Za-z0-9_-]{8,}$/.test(key()) && secret().length >= 16;
const redirectUri = () => (process.env.STUDIO_PUBLIC_URL || 'https://carousel.media-travels.com').replace(/\/+$/, '') + '/api/studio/tiktok/callback';

// ---- stored account tokens ----
function readAuth() {
  try { return JSON.parse(fs.readFileSync(AUTH_FILE, 'utf8')); } catch { return null; }
}
function writeAuth(a) {
  fs.mkdirSync(path.dirname(AUTH_FILE), { recursive: true });
  const tmp = AUTH_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(a), { mode: 0o600 });
  fs.renameSync(tmp, AUTH_FILE);
}
function disconnect() { try { fs.unlinkSync(AUTH_FILE); } catch { /* not connected */ } }

// Error text without anything that could carry a token or key.
function apiError(body, status) {
  const e = (body && body.error) || {};
  const msg = e.code && e.code !== 'ok' ? `${e.code}: ${e.message || ''}` : (body && (body.error_description || body.error)) || `HTTP ${status}`;
  return new Error(('TikTok: ' + (typeof msg === 'string' ? msg : JSON.stringify(msg)))
    .replace(/(access_token|refresh_token|client_secret|code)=[^&\s"]+/g, '$1=***').slice(0, 300));
}

async function json(res) { try { return await res.json(); } catch { return null; } }

async function tokenRequest(fields, fetchFn) {
  const res = await fetchFn(`${API}/oauth/token/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_key: key(), client_secret: secret(), ...fields }).toString(),
  });
  const body = await json(res);
  if (!res.ok || !body || !body.access_token) throw apiError(body, res.status);
  return body;
}

function store(body, now) {
  const a = {
    openId: body.open_id,
    accessToken: body.access_token,
    accessExpires: now + (Number(body.expires_in) || 0) * 1000,
    refreshToken: body.refresh_token,
    refreshExpires: now + (Number(body.refresh_expires_in) || 0) * 1000,
    scope: body.scope || '',
  };
  writeAuth({ ...(readAuth() || {}), ...a });
  return a;
}

// ---- login (one-time state, 10 minutes, memory only) ----
const states = new Map();
function authorizeUrl(now = Date.now()) {
  if (!configured()) throw new Error('TikTok ist nicht eingerichtet');
  for (const [s, exp] of states) if (exp <= now) states.delete(s);
  const state = crypto.randomBytes(24).toString('hex');
  states.set(state, now + 10 * 60 * 1000);
  const q = new URLSearchParams({ client_key: key(), scope: SCOPES, response_type: 'code', redirect_uri: redirectUri(), state });
  return `${AUTH_URL}?${q}`;
}

async function handleCallback({ code, state }, { fetchFn = fetch, now = Date.now() } = {}) {
  const exp = states.get(String(state || ''));
  states.delete(String(state || ''));
  if (!exp || exp <= now) throw new Error('TikTok: Anmeldung abgelaufen, bitte neu verbinden');
  if (typeof code !== 'string' || !code || code.length > 2000) throw new Error('TikTok: keine Freigabe erhalten');
  const body = await tokenRequest({ code, grant_type: 'authorization_code', redirect_uri: redirectUri() }, fetchFn);
  store(body, now);
  try { await account({ fetchFn, now }); } catch { /* name is optional */ }
}

/** A valid access token; refreshed when it expires within 5 minutes. */
async function accessToken({ fetchFn = fetch, now = Date.now() } = {}) {
  const a = readAuth();
  if (!a || !a.accessToken) throw new Error('TikTok-Konto nicht verbunden');
  if (a.accessExpires - now > 5 * 60 * 1000) return a.accessToken;
  if (!a.refreshToken || a.refreshExpires <= now) throw new Error('TikTok-Verbindung abgelaufen, bitte neu verbinden');
  return store(await tokenRequest({ grant_type: 'refresh_token', refresh_token: a.refreshToken }, fetchFn), now).accessToken;
}

async function call(method, pathPart, payload, opts = {}) {
  const fetchFn = opts.fetchFn || fetch;
  const auth = await accessToken(opts);
  const res = await fetchFn(`${API}/${pathPart}`, {
    method,
    headers: { Authorization: `Bearer ${auth}`, 'Content-Type': 'application/json; charset=UTF-8' },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
  const body = await json(res);
  if (!res.ok || !body || (body.error && body.error.code && body.error.code !== 'ok')) throw apiError(body, res.status);
  return body.data || {};
}

/** Connected account name (stored for the studio header). */
async function account(opts = {}) {
  const d = await call('GET', 'user/info/?fields=open_id,display_name,avatar_url', undefined, opts);
  const u = d.user || {};
  const a = readAuth() || {};
  writeAuth({ ...a, name: u.display_name || a.name || '', avatar: u.avatar_url || a.avatar || '' });
  return { name: u.display_name || '', avatar: u.avatar_url || '' };
}

function status() {
  const a = readAuth();
  return { configured: configured(), connected: !!(a && a.accessToken && a.refreshExpires > Date.now()), name: (a && a.name) || '' };
}

/** TikTok's creator info: nickname, allowed privacy levels, comment setting, posting limits. */
async function creatorInfo(opts = {}) {
  const d = await call('POST', 'post/publish/creator_info/query/', {}, opts);
  return {
    nickname: d.creator_nickname || '',
    username: d.creator_username || '',
    avatar: d.creator_avatar_url || '',
    privacyOptions: Array.isArray(d.privacy_level_options) ? d.privacy_level_options : [],
    commentDisabled: !!d.comment_disabled,
  };
}

function checkPost(files, urls, post, privacyOptions) {
  if (!Array.isArray(files) || !files.length || files.length > MAX_IMAGES) throw new Error('1-35 images needed');
  for (const f of files) if (!/^[\w.-]+\.jpe?g$/i.test(f) || !fs.existsSync(path.join(OUTPUT, f))) throw new Error('image not found');
  if (!Array.isArray(urls) || urls.length !== files.length || !urls.every((u) => URL_RE.test(u))) throw new Error('bad public links');
  const p = post || {};
  if (typeof p.title !== 'string' || p.title.length > TITLE_MAX) throw new Error('bad title');
  if (typeof p.description !== 'string' || !p.description.trim() || p.description.length > DESC_MAX) throw new Error('bad caption');
  if (!privacyOptions.includes(p.privacy)) throw new Error('Bitte Sichtbarkeit wählen');
  if (p.brandContent && p.privacy === 'SELF_ONLY') throw new Error('Bezahlte Partnerschaft kann nicht privat sein');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Photo carousel as a Direct Post. `urls` are /pub/ links to the same files.
 * Waits until TikTok has fetched and posted it (or reports a failure).
 */
async function publishPhotos(files, urls, post, { fetchFn = fetch, wait = sleep, now } = {}) {
  const opts = { fetchFn, now };
  const info = await creatorInfo(opts);
  checkPost(files, urls, post, info.privacyOptions);
  const init = await call('POST', 'post/publish/content/init/', {
    post_info: {
      title: post.title,
      description: post.description,
      privacy_level: post.privacy,
      disable_comment: info.commentDisabled || !post.allowComments,
      auto_add_music: true,
      brand_content_toggle: !!post.brandContent,
      brand_organic_toggle: !!post.brandOrganic,
    },
    source_info: { source: 'PULL_FROM_URL', photo_cover_index: 0, photo_images: urls },
    post_mode: 'DIRECT_POST',
    media_type: 'PHOTO',
  }, opts);
  const publishId = init.publish_id;
  if (!publishId) throw new Error('TikTok: no publish id');
  for (let i = 0; i < 40; i++) {
    const s = await call('POST', 'post/publish/status/fetch/', { publish_id: publishId }, opts);
    if (s.status === 'PUBLISH_COMPLETE') {
      const ids = s.publicaly_available_post_id || s.publicly_available_post_id || [];
      const user = info.username;
      return { id: publishId, url: ids.length && user ? `https://www.tiktok.com/@${user}/photo/${ids[0]}` : '', privacy: post.privacy };
    }
    if (s.status === 'FAILED') throw new Error(`TikTok: ${s.fail_reason || 'Veröffentlichung fehlgeschlagen'}`);
    await wait(3000);
  }
  return { id: publishId, url: '', privacy: post.privacy, pending: true };
}

module.exports = {
  configured, status, authorizeUrl, handleCallback, disconnect, creatorInfo, publishPhotos, apiError,
  TITLE_MAX, DESC_MAX, MAX_IMAGES, _AUTH_FILE: AUTH_FILE, _states: states,
};
