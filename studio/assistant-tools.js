// ============================================================
//  studio/assistant-tools.js - the app's "hands" for the assistant (step 2).
//  The model may only call these functions. They PREPARE: a draft is always
//  'pending'; approving, scheduling and publishing stay with the client in the
//  app's preview (constitution 9a). Text edits re-render from the SAME photo
//  with the SAME fixed template (campaign-render.js); no image is altered.
// ============================================================
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const store = require('./store');
const campaigns = require('./campaigns');
const lib = require('./ai-library');
const { renderPhotoSlide } = require('./campaign-render');

const OUTPUT = path.join(__dirname, '..', 'output');
const LANGS = ['de', 'ar', 'ckb'];
const SIZES = ['portrait', 'square', 'story'];
const LIM = { title: 60, sub: 80, caption: 1500 };

/** Photos the assistant may use: campaign photos + the client's library. */
function photos() {
  const out = [];
  for (const c of campaigns.list()) {
    const full = campaigns.load(c.id);
    for (const p of full.posts) {
      const line = p.greeting ? p.title.de : p.line.de;
      out.push({ id: `c:${c.id}:${p.photo}`, about: `${c.name} - ${line}` });
    }
  }
  let files = [];
  try { files = fs.readdirSync(path.dirname(lib.fileOf('AA-00000000.jpg'))).filter((f) => lib.FILE.test(f)); } catch {}
  for (const f of files.slice(0, 80)) {
    const [, key] = lib.FILE.exec(f); const t = lib.list(key).find((x) => x.file === f) || {};
    out.push({ id: `l:${f}`, about: [key, t.subject, t.place].filter(Boolean).join(' - ') });
  }
  return out;
}

function photoData(id) {
  const m = /^c:([a-z0-9-]{3,40}):(\d{2}\.jpg)$/.exec(id || '');
  if (m) { const p = campaigns.photoFile(m[1], m[2]); if (p && fs.existsSync(p)) return 'data:image/jpeg;base64,' + fs.readFileSync(p).toString('base64'); }
  const l = /^l:(.+)$/.exec(id || '');
  if (l) return lib.dataUriOf(l[1]);
  throw new Error('unknown photo id');
}

function clean(v, max, name) {
  const s = String(v == null ? '' : v).trim();
  if (s.length > max) throw new Error(`${name} too long (max ${max})`);
  return s;
}

async function renderFiles(did, lang, slide) {
  const stamp = Date.now().toString(36); const files = [];
  for (const size of SIZES) {
    const name = `studio_${did}_${stamp}_${lang}_${size}_1.jpg`;
    fs.writeFileSync(path.join(OUTPUT, name), await renderPhotoSlide(slide, size));
    files.push({ size, slide: 1, url: '/output/' + name });
  }
  return files;
}

async function createDraft(a) {
  const lang = LANGS.includes(a.lang) ? a.lang : null;
  if (!lang) throw new Error('lang must be de, ar or ckb');
  const title = clean(a.title, LIM.title, 'title'); if (!title) throw new Error('title missing');
  const sub = clean(a.sub, LIM.sub, 'sub');
  const caption = clean(a.caption, LIM.caption, 'caption');
  const photo = String(a.photo || '');
  const slide = { lang, photo: photoData(photo), title, sub };
  const did = crypto.randomBytes(6).toString('hex');
  const now = new Date().toISOString();
  const d = store.upsertDraft({
    id: did, createdAt: now, updatedAt: now, status: 'pending', source: 'assistant', style: 'campaign',
    assistant: { photo, title, sub }, offer: { to: { name: title, code: '' } }, langs: [lang], texts: {},
    versions: [{ lang, caption, aiWritten: true, files: await renderFiles(did, lang, slide) }],
  });
  return { draftId: d.id, status: 'pending (not published, not scheduled)' };
}

async function editDraft(a) {
  const d = store.getDraft(String(a.draftId || ''));
  if (!d || d.source !== 'assistant') throw new Error('draft not found');
  if (d.status !== 'pending') throw new Error('only pending drafts can be edited');
  const before = { title: d.assistant.title, sub: d.assistant.sub, caption: d.versions[0].caption };
  const after = { ...before };
  for (const k of ['title', 'sub', 'caption']) if (a[k] !== undefined) after[k] = clean(a[k], LIM[k], k);
  if (!after.title) throw new Error('title missing');
  const changed = Object.keys(after).filter((k) => after[k] !== before[k]).map((k) => ({ field: k, from: before[k], to: after[k] }));
  if (!changed.length) return { draftId: d.id, changed: [] };
  const lang = d.langs[0];
  if (changed.some((c) => c.field !== 'caption')) {
    d.versions[0].files = await renderFiles(d.id, lang, { lang, photo: photoData(d.assistant.photo), title: after.title, sub: after.sub });
  }
  d.assistant = { ...d.assistant, title: after.title, sub: after.sub };
  d.versions[0].caption = after.caption;
  d.updatedAt = new Date().toISOString();
  store.upsertDraft(d);
  return { draftId: d.id, changed };
}

const DECLS = [
  { name: 'list_photos', description: 'List approved photos the app may use (campaign photos and the client library). Use one of these ids; never invent ids.', parameters: { type: 'object', properties: {} } },
  { name: 'create_draft', description: 'Render ONE single-image post with the fixed campaign/greeting template and save it as a PENDING draft. Never publishes or schedules. Only after the client agreed on the text and photo.', parameters: { type: 'object', properties: {
    lang: { type: 'string', enum: LANGS }, photo: { type: 'string', description: 'photo id from list_photos' },
    title: { type: 'string', description: 'gold headline ON the image (short)' }, sub: { type: 'string', description: 'short white line under the headline' },
    caption: { type: 'string', description: 'text under the post incl. hashtags (constitution 4a)' } }, required: ['lang', 'photo', 'title', 'caption'] } },
  { name: 'edit_draft', description: 'Change ONLY the given text fields of a pending assistant draft; re-renders from the same photo and template. Returns exactly what changed.', parameters: { type: 'object', properties: {
    draftId: { type: 'string' }, title: { type: 'string' }, sub: { type: 'string' }, caption: { type: 'string' } }, required: ['draftId'] } },
];

async function call(name, args) {
  if (name === 'list_photos') return { photos: photos() };
  if (name === 'create_draft') return createDraft(args || {});
  if (name === 'edit_draft') return editDraft(args || {});
  throw new Error('unknown tool');
}

module.exports = { DECLS, call, photos, createDraft, editDraft };
