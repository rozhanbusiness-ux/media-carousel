// ============================================================
//  studio/pub.js — short-lived public links for single images.
//  Instagram's API does not accept uploads; it fetches each image
//  from a public URL. The whole studio sits behind Nginx Basic Auth,
//  so only /pub/<token>.jpg is opened (Nginx: auth_basic off for
//  /pub/). A link is a random 256-bit token, maps to exactly one file
//  in output/, lives in memory only and expires after one hour.
// ============================================================

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const OUTPUT = path.join(__dirname, '..', 'output');
const TTL_MS = 60 * 60 * 1000;
const TOKEN = /^[a-f0-9]{64}$/;
const FILE = /^[\w.-]+\.jpe?g$/i;
const links = new Map(); // token -> { file, expires }

function sweep(now = Date.now()) {
  for (const [t, l] of links) if (l.expires <= now) links.delete(t);
}

/** Create a public link for one file in output/ (base name only). Returns the token. */
function create(file, now = Date.now()) {
  const name = path.basename(String(file || ''));
  if (!FILE.test(name) || !fs.existsSync(path.join(OUTPUT, name))) throw new Error('image not found');
  sweep(now);
  const token = crypto.randomBytes(32).toString('hex');
  links.set(token, { file: name, expires: now + TTL_MS });
  return token;
}

/** Absolute path of the file behind a valid, unexpired token, else null. */
function resolve(token, now = Date.now()) {
  if (!TOKEN.test(String(token || ''))) return null;
  const l = links.get(token);
  if (!l || l.expires <= now) { links.delete(token); return null; }
  return path.join(OUTPUT, l.file);
}

function revoke(tokens) { for (const t of tokens || []) links.delete(t); }

function mount(app) {
  app.get('/pub/:token.jpg', (req, res) => {
    const file = resolve(req.params.token);
    if (!file || !fs.existsSync(file)) return res.status(404).end();
    res.set('Cache-Control', 'no-store').set('X-Robots-Tag', 'noindex').type('image/jpeg').sendFile(file);
  });
}

module.exports = { create, resolve, revoke, mount, TTL_MS, _links: links };
