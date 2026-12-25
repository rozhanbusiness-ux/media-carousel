// ============================================================
//  studio/google.js — publish a post to the company's Google Business
//  Profile (Google My Business API v4, localPosts).
//  - App keys: GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET from the server
//    .env only. The company account is connected once through Google
//    login (OAuth, scope business.manage only, offline access); the
//    tokens and the account/location ids live in cache/google-auth.json
//    (mode 600). Nothing secret is sent to the browser, put into a URL
//    the browser sees, or logged.
//  - Google fetches the image itself from a /pub/<token>.jpg link.
//  - Google rejects posts with a phone number in the text: checked here
//    before sending. The button is "Anrufen" (the profile's own number).
//  - The look of Google posts is decided in the Design phase; this file
//    only sends one given image with one given German text.
// ============================================================

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const ACCOUNTS_URL = 'https://mybusinessaccountmanagement.googleapis.com/v1/accounts';
const INFO_API = 'https://mybusinessbusinessinformation.googleapis.com/v1';
const POSTS_API = 'https://mybusiness.googleapis.com/v4';
const SCOPE = 'https://www.googleapis.com/auth/business.manage';
const AUTH_FILE = process.env.GOOGLE_AUTH_FILE || path.join(__dirname, '..', 'cache', 'google-auth.json');
const SUMMARY_MAX = 1500;
const URL_RE = /^https:\/\/[\w.-]+\/pub\/[a-f0-9]{64}\.jpg$/;
const ACCOUNT_RE = /^accounts\/\d{1,30}$/;
const LOCATION_RE = /^locations\/\d{1,30}$/;

const clientId = () => process.env.GOOGLE_CLIENT_ID || '';
const clientSecret = () => process.env.GOOGLE_CLIENT_SECRET || '';
const configured = () => /^[\w.-]{10,}\.apps\.googleusercontent\.com$/.test(clientId()) && clientSecret().length >= 16;
const redirectUri = () => (process.env.STUDIO_PUBLIC_URL || 'https://carousel.media-travels.com').replace(/\/+$/, '') + '/api/studio/google/callback';

// ---- stored tokens + ids ----
function readAuth() {
  try { return JSON.parse(fs.readFileSync(AUTH_FILE, 'utf8')); } catch { return null; }
}
function writeAuth(a) {
  fs.mkdirSync(path.dirname(AUTH_FILE), { recursive: true });
  const tmp = AUTH_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(a), { mode: 0o600 });
  fs.renameSync(tmp, AUTH_FILE);
}

// Error text without anything that could carry a token or key.
function apiError(body, status) {
  const e = (body && body.error) || {};
  const msg = typeof e === 'string' ? `${e}: ${body.error_description || ''}` : e.message || e.status || `HTTP ${status}`;
  return new Error(('Google: ' + String(msg))
    .replace(/(access_token|refresh_token|client_secret|code|token)=[^&\s"]+/g, '$1=***')
    .replace(/ya29\.[\w.-]+|1\/\/[\w.-]+/g, '***').slice(0, 300));
}
async function json(res) { try { return await res.json(); } catch { return null; } }

async function tokenRequest(fields, fetchFn) {
  const res = await fetchFn(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: clientId(), client_secret: clientSecret(), ...fields }).toString(),
  });
  const body = await json(res);
  if (!res.ok || !body || !body.access_token) throw apiError(body, res.status);
  return body;
}

function storeTokens(body, now) {
  const old = readAuth() || {};
  const a = {
    ...old,
    accessToken: body.access_token,
    accessExpires: now + (Number(body.expires_in) || 0) * 1000,
    // Google sends a refresh token only on the first consent; keep the old one otherwise.
    refreshToken: body.refresh_token || old.refreshToken || '',
  };
  writeAuth(a);
  return a;
}

// ---- login (one-time state, 10 minutes, memory only) ----
const states = new Map();
function authorizeUrl(now = Date.now()) {
  if (!configured()) throw new Error('Google ist nicht eingerichtet');
  for (const [s, exp] of states) if (exp <= now) states.delete(s);
  const state = crypto.randomBytes(24).toString('hex');
  states.set(state, now + 10 * 60 * 1000);
  const q = new URLSearchParams({
    client_id: clientId(), redirect_uri: redirectUri(), response_type: 'code', scope: SCOPE,
    access_type: 'offline', prompt: 'consent', include_granted_scopes: 'false', state,
  });
  return `${AUTH_URL}?${q}`;
}

async function handleCallback({ code, state }, { fetchFn = fetch, now = Date.now() } = {}) {
  const exp = states.get(String(state || ''));
  states.delete(String(state || ''));
  if (!exp || exp <= now) throw new Error('Google: Anmeldung abgelaufen, bitte neu verbinden');
  if (typeof code !== 'string' || !code || code.length > 2000) throw new Error('Google: keine Freigabe erhalten');
  const body = await tokenRequest({ code, grant_type: 'authorization_code', redirect_uri: redirectUri() }, fetchFn);
  if (!String(body.scope || '').split(' ').includes(SCOPE)) throw new Error('Google: Berechtigung für das Unternehmensprofil fehlt');
  if (!body.refresh_token) throw new Error('Google: keine dauerhafte Freigabe erhalten, bitte neu verbinden');
  writeAuth({}); // a new login replaces the old account completely
  storeTokens(body, now);
  await findLocation({ fetchFn, now });
}

/** A valid access token; refreshed when it expires within 5 minutes. */
async function accessToken({ fetchFn = fetch, now = Date.now() } = {}) {
  const a = readAuth();
  if (!a || !a.refreshToken) throw new Error('Google-Konto nicht verbunden');
  if (a.accessToken && a.accessExpires - now > 5 * 60 * 1000) return a.accessToken;
  try {
    return storeTokens(await tokenRequest({ grant_type: 'refresh_token', refresh_token: a.refreshToken }, fetchFn), now).accessToken;
  } catch (err) {
    if (/invalid_grant/.test(err.message)) throw new Error('Google-Verbindung abgelaufen, bitte neu verbinden');
    throw err;
  }
}

async function call(method, url, payload, opts = {}) {
  const fetchFn = opts.fetchFn || fetch;
  const auth = await accessToken(opts);
  const res = await fetchFn(url, {
    method,
    headers: { Authorization: `Bearer ${auth}`, 'Content-Type': 'application/json; charset=UTF-8' },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
  const body = await json(res);
  if (!res.ok || !body) throw apiError(body, res.status);
  return body;
}

/** Read the account and its single business location; stored for posting. */
async function findLocation(opts = {}) {
  const acc = await call('GET', ACCOUNTS_URL, undefined, opts);
  const accounts = (acc.accounts || []).filter((x) => ACCOUNT_RE.test(String(x.name || '')));
  const found = [];
  for (const a of accounts) {
    const q = new URLSearchParams({ readMask: 'name,title', pageSize: '100' });
    const loc = await call('GET', `${INFO_API}/${a.name}/locations?${q}`, undefined, opts);
    for (const l of loc.locations || []) if (LOCATION_RE.test(String(l.name || ''))) found.push({ account: a.name, location: l.name, title: String(l.title || '').slice(0, 120) });
  }
  if (found.length !== 1) throw new Error(found.length ? `Google: ${found.length} Standorte gefunden, erwartet genau einer` : 'Google: kein Unternehmensprofil in diesem Konto');
  writeAuth({ ...(readAuth() || {}), ...found[0] });
  return found[0];
}

async function disconnect({ fetchFn = fetch } = {}) {
  const a = readAuth();
  try { fs.unlinkSync(AUTH_FILE); } catch { /* not connected */ }
  if (a && a.refreshToken) { // also withdraw the permission at Google; failure is not fatal
    try { await fetchFn(REVOKE_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: a.refreshToken }).toString() }); } catch { /* ignore */ }
  }
}

function status() {
  const a = readAuth();
  return { configured: configured(), connected: !!(a && a.refreshToken && a.location), name: (a && a.title) || '' };
}

/** True when the text holds something that looks like a phone number (Google rejects these). */
function hasPhone(text) {
  for (const m of String(text).match(/[+0][\d \t/()-]{6,}\d/g) || []) if (m.replace(/\D/g, '').length >= 9) return true;
  return false;
}

function checkPost(url, summary) {
  if (!URL_RE.test(String(url || ''))) throw new Error('bad public link');
  if (typeof summary !== 'string' || !summary.trim() || summary.length > SUMMARY_MAX) throw new Error(`Text fehlt oder ist länger als ${SUMMARY_MAX} Zeichen`);
  if (hasPhone(summary)) throw new Error('Google lehnt Telefonnummern im Text ab – bitte entfernen (der Button „Anrufen“ nutzt die Nummer des Profils)');
}

/** One photo + German text + "Anrufen" button. Returns { id, url, state }. */
// Button of every post (client 2026-12-24): WhatsApp chat with the business number
// (STUDIO_WHATSAPP, server .env). Without a valid number: the old "Call" button.
function callToAction() {
  const digits = (process.env.STUDIO_WHATSAPP || '').replace(/[^0-9]/g, '');
  return digits.length >= 6 && digits.length <= 20 ? { actionType: 'LEARN_MORE', url: `https://wa.me/${digits}` } : { actionType: 'CALL' };
}

async function publishPost(url, summary, opts = {}) {
  checkPost(url, summary);
  const a = readAuth();
  if (!a || !a.location || !a.account) throw new Error('Google-Konto nicht verbunden');
  const body = await call('POST', `${POSTS_API}/${a.account}/${a.location}/localPosts`, {
    languageCode: 'de',
    summary,
    topicType: 'STANDARD',
    media: [{ mediaFormat: 'PHOTO', sourceUrl: url }],
    callToAction: callToAction(),
  }, opts);
  return { id: String(body.name || ''), url: /^https:\/\//.test(body.searchUrl || '') ? body.searchUrl : '', state: String(body.state || '') };
}

module.exports = { configured, status, authorizeUrl, handleCallback, disconnect, findLocation, publishPost, hasPhone, SUMMARY_MAX, _states: states };
