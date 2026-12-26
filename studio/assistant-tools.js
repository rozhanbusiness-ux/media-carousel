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
const config = require('../config');
const memory = require('./assistant-memory');

// New images (step 3). Strongest stable image model at build time; preview models are not used.
const IMAGE_MODEL = process.env.STUDIO_ASSISTANT_IMAGE_MODEL || 'gemini-3-pro-image';
const CAND_DIR = path.join(__dirname, '..', 'cache', 'assistant-candidates');
const CAND = /^[a-f0-9]{12}$/;
const MAX_IMAGES_PER_DAY = 12; // cost guard
// Fixed by code, appended to every prompt (constitution 9 + 9a): the model cannot drop these.
const IMAGE_RULES = 'Ultra-realistic professional photograph, real camera and lens, natural light, sharp fine detail, '
  + 'NOT an illustration, NOT a painting, NOT cartoon or 3D render. Vertical 4:5 frame. Keep the TOP fifth and the BOTTOM fifth of the '
  + 'frame calm, dark and empty (night sky, shadow, dark ground): no faces, no bright lights, no busy detail there, so a logo '
  + 'and a headline can be placed on them. No headscarves, no hijab, no head coverings on anyone. No mosques, minarets or '
  + 'religious symbols. No text, letters, signs, logos or place names anywhere in the image. No airline logos. No flags. '
  + 'No food as the subject. Natural, correct hands and faces.';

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
  if (d.qa) throw new Error('use edit_qa_draft for question-and-answer posts');
  if (d.thu) throw new Error('use edit_thu_draft for Thursday posts');
  if (d.fri) throw new Error('use edit_fri_draft for Friday posts');
  if (d.sat) throw new Error('use edit_sat_draft for Saturday posts');
  if (d.flight) throw new Error('use edit_flight_draft for flight posts');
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
  for (const c of changed) memory.record('text_corrected', { draftId: d.id, title: before.title, reason: 'asked in chat: ' + c.field, from: c.from, to: c.to });
  d.assistant = { ...d.assistant, title: after.title, sub: after.sub };
  d.versions[0].caption = after.caption;
  d.updatedAt = new Date().toISOString();
  store.upsertDraft(d);
  return { draftId: d.id, changed };
}

// ---- Tuesday / Sunday question-and-answer template (studio/qa-render.js, 4 slides) ----
const qa = require('./qa-render');
async function renderQaFiles(did, data) {
  const stamp = Date.now().toString(36); const files = [];
  for (const size of SIZES) {
    const bufs = await qa.renderQa(data, size);
    bufs.forEach((b, i) => { const name = `studio_${did}_${stamp}_${data.lang}_${size}_${i + 1}.jpg`; fs.writeFileSync(path.join(OUTPUT, name), b); files.push({ size, slide: i + 1, url: '/output/' + name }); });
  }
  return files;
}
// Readable Arabic name of a changed part, shown to the client (never a technical path).
function qaLabel(k) {
  const slide = { q: 'الشريحة 1', a: 'الشريحة 2', b: 'الشريحة 3', end: 'الشريحة 4' }[k.split(/[.[]/)[0]];
  const m = k.match(/rows\[(\d+)\]\[(\d)\]/);
  if (m) return `${slide}، الصف ${m[1]}، ${m[2] === '1' ? 'النص' : 'القيمة'}`;
  const f = { badge: 'الشارة', title: 'العنوان', intro: 'التمهيد', kicker: 'الكلمة العليا', line: 'السطر الأخير' }[k.split('.').pop()];
  return slide && f ? `${slide}، ${f}` : k;
}
const qaFields = (x) => ({ q: x.q, a: x.a, b: x.b, end: x.end });
function leaves(o, pre = '', out = {}) {
  if (Array.isArray(o)) o.forEach((v, i) => leaves(v, `${pre}[${i + 1}]`, out));
  else if (o && typeof o === 'object') for (const k of Object.keys(o)) leaves(o[k], pre ? `${pre}.${k}` : k, out);
  else out[pre] = o;
  return out;
}

async function createQaDraft(a) {
  const photo = String(a.photo || '');
  const data = qa.normalise({ lang: a.lang, photo: photoData(photo), ...qaFields(a) });
  const caption = clean(a.caption, LIM.caption, 'caption');
  const did = crypto.randomBytes(6).toString('hex'); const now = new Date().toISOString();
  const d = store.upsertDraft({
    id: did, createdAt: now, updatedAt: now, status: 'pending', source: 'assistant', style: 'qa',
    assistant: { photo, title: data.q.title, sub: '' }, qa: qaFields(data), offer: { to: { name: data.q.title, code: '' } }, langs: [data.lang], texts: {},
    versions: [{ lang: data.lang, caption, aiWritten: true, files: await renderQaFiles(did, data) }],
  });
  return { draftId: d.id, slides: 4, status: 'pending (not published, not scheduled)' };
}

/** Change only the given parts (q, a, b, end, caption); the rest and the template stay as they are. */
async function editQaDraft(a) {
  const d = store.getDraft(String(a.draftId || ''));
  if (!d || d.source !== 'assistant' || !d.qa) throw new Error('question-and-answer draft not found');
  if (d.status !== 'pending') throw new Error('only pending drafts can be edited');
  const lang = d.langs[0];
  const next = JSON.parse(JSON.stringify(d.qa));
  for (const k of ['q', 'a', 'b', 'end']) if (a[k] && typeof a[k] === 'object') next[k] = { ...next[k], ...a[k] };
  const data = qa.normalise({ lang, photo: photoData(d.assistant.photo), ...next });
  const caption = a.caption !== undefined ? clean(a.caption, LIM.caption, 'caption') : d.versions[0].caption;
  const A = leaves(d.qa), B = leaves(qaFields(data));
  const changed = [...new Set([...Object.keys(A), ...Object.keys(B)])].filter((k) => A[k] !== B[k]).map((k) => ({ field: qaLabel(k), from: A[k] ?? '', to: B[k] ?? '' }));
  if (caption !== d.versions[0].caption) changed.push({ field: 'نص المنشور', from: d.versions[0].caption, to: caption });
  if (!changed.length) return { draftId: d.id, changed: [] };
  if (changed.some((c) => c.field !== 'نص المنشور')) d.versions[0].files = await renderQaFiles(d.id, data);
  for (const c of changed) memory.record('text_corrected', { draftId: d.id, title: d.assistant.title, reason: 'asked in chat: ' + c.field, from: c.from, to: c.to });
  d.qa = qaFields(data); d.assistant = { ...d.assistant, title: data.q.title }; d.offer = { to: { name: data.q.title, code: '' } };
  d.versions[0].caption = caption; d.updatedAt = new Date().toISOString();
  store.upsertDraft(d);
  return { draftId: d.id, changed };
}

// ---- Thursday destination carousel (studio/thu-render.js, 9 slides, 4 photos) ----
const thu = require('./thu-render');
// Photos are stored as library/campaign ids; resolved to image data only for rendering.
function thuWithPhotos(x) {
  return { ...x, cover: { ...x.cover, photo: photoData(x.cover.photo) }, places: x.places.map((pl) => ({ ...pl, photo: photoData(pl.photo) })) };
}
const thuFields = (x) => ({ cover: x.cover, why: x.why, places: x.places, practical: x.practical, end: x.end });
async function renderThuFiles(did, lang, ids) {
  const data = { lang, ...thuWithPhotos(ids) };
  const stamp = Date.now().toString(36); const files = [];
  for (const size of SIZES) {
    const bufs = await thu.renderThu(data, size);
    bufs.forEach((b, i) => { const name = `studio_${did}_${stamp}_${lang}_${size}_${i + 1}.jpg`; fs.writeFileSync(path.join(OUTPUT, name), b); files.push({ size, slide: i + 1, url: '/output/' + name }); });
  }
  return files;
}
function thuLabel(k) {
  const m = k.match(/^places\[(\d)\]\.(\w+)/);
  if (m) return `المكان ${m[1]}، ${{ name: 'الاسم', badge: 'الشارة', title: 'العنوان', text: 'النص', photo: 'الصورة' }[m[2]] || m[2]}`;
  const r = k.match(/^(why|practical)[.\w]*\[(\d)\]\[(\d)\]/);
  if (r) return `${r[1] === 'why' ? 'الشريحة 2' : 'الجدول العملي'}، الصف ${r[2]}، ${r[3] === '1' ? 'النص' : 'القيمة'}`;
  const [part, f] = k.split('.');
  const P = { cover: 'الغلاف', why: 'الشريحة 2', end: 'الختام' }[part];
  const F = { badge: 'الشارة', title: 'العنوان', hook: 'جملة الجذب', photo: 'الصورة', kicker: 'الكلمة العليا', line: 'السطر الأخير' }[f];
  return P && F ? `${P}، ${F}` : k;
}

async function createThuDraft(a) {
  const lang = a.lang;
  const ids = thuFields(a);
  thu.normalise({ lang, ...thuWithPhotos(ids) }); // validates texts, limits and photos
  const caption = clean(a.caption, LIM.caption, 'caption');
  const did = crypto.randomBytes(6).toString('hex'); const now = new Date().toISOString();
  const d = store.upsertDraft({
    id: did, createdAt: now, updatedAt: now, status: 'pending', source: 'assistant', style: 'thursday',
    assistant: { photo: ids.cover.photo, title: ids.cover.title, sub: ids.cover.hook || '' }, thu: ids, offer: { to: { name: ids.cover.title, code: '' } }, langs: [lang], texts: {},
    versions: [{ lang, caption, aiWritten: true, files: await renderThuFiles(did, lang, ids) }],
  });
  return { draftId: d.id, slides: 9, status: 'pending (not published, not scheduled)' };
}

async function editThuDraft(a) {
  const d = store.getDraft(String(a.draftId || ''));
  if (!d || d.source !== 'assistant' || !d.thu) throw new Error('Thursday draft not found');
  if (d.status !== 'pending') throw new Error('only pending drafts can be edited');
  const lang = d.langs[0];
  const next = JSON.parse(JSON.stringify(d.thu));
  for (const k of ['cover', 'why', 'end']) if (a[k] && typeof a[k] === 'object') next[k] = { ...next[k], ...a[k] };
  if (Array.isArray(a.practical)) next.practical = a.practical;
  if (Array.isArray(a.places)) a.places.forEach((pl, i) => { if (pl && typeof pl === 'object' && next.places[i]) next.places[i] = { ...next.places[i], ...pl }; });
  const norm = thu.normalise({ lang, ...thuWithPhotos(next) });
  const caption = a.caption !== undefined ? clean(a.caption, LIM.caption, 'caption') : d.versions[0].caption;
  // compare texts from the normalised result, photos by id
  const view = (x, n) => ({ ...thuFields(n), cover: { ...n.cover, photo: x.cover.photo }, places: n.places.map((pl, i) => ({ ...pl, photo: x.places[i].photo })) });
  const A = leaves(view(d.thu, thu.normalise({ lang, ...thuWithPhotos(d.thu) }))), B = leaves(view(next, norm));
  const changed = [...new Set([...Object.keys(A), ...Object.keys(B)])].filter((k) => A[k] !== B[k]).map((k) => ({ field: thuLabel(k), from: A[k] ?? '', to: B[k] ?? '' }));
  if (caption !== d.versions[0].caption) changed.push({ field: 'نص المنشور', from: d.versions[0].caption, to: caption });
  if (!changed.length) return { draftId: d.id, changed: [] };
  const saved = view(next, norm);
  if (changed.some((c) => c.field !== 'نص المنشور')) d.versions[0].files = await renderThuFiles(d.id, lang, saved);
  for (const c of changed) memory.record('text_corrected', { draftId: d.id, title: d.assistant.title, reason: 'asked in chat: ' + c.field, from: c.from, to: c.to });
  d.thu = saved; d.assistant = { ...d.assistant, photo: saved.cover.photo, title: saved.cover.title, sub: saved.cover.hook || '' }; d.offer = { to: { name: saved.cover.title, code: '' } };
  d.versions[0].caption = caption; d.updatedAt = new Date().toISOString();
  store.upsertDraft(d);
  return { draftId: d.id, changed };
}

// ---- Friday package post (studio/fri-render.js, 2 slides) ----
const fri = require('./fri-render');
const friFields = (x) => ({ hook: x.hook, table: x.table, offers: x.offers, line: x.line });
async function renderFriFiles(did, data) {
  const stamp = Date.now().toString(36); const files = [];
  for (const size of SIZES) {
    const bufs = await fri.renderFri(data, size);
    bufs.forEach((b, i) => { const name = `studio_${did}_${stamp}_${data.lang}_${size}_${i + 1}.jpg`; fs.writeFileSync(path.join(OUTPUT, name), b); files.push({ size, slide: i + 1, url: '/output/' + name }); });
  }
  return files;
}
function friLabel(k) {
  const m = k.match(/^offers\[(\d)\]\.(\w+)/);
  if (m) return `العرض ${m[1]}، ${{ hotel: 'الفندق', stars: 'النجوم', airport: 'المطار', nights: 'الليالي', board: 'الإقامة', price: 'السعر' }[m[2]] || m[2]}`;
  if (k === 'line') return 'سطر الواتساب';
  const [a, b] = k.split('.');
  return `${a === 'hook' ? 'الشريحة 1' : 'الشريحة 2'}، ${b === 'badge' ? 'الشارة' : 'العنوان'}`;
}

async function createFriDraft(a) {
  if (a.client_gave_offers !== true) throw new Error('offers (hotel, stars, airport, nights, board, price) must come from the client, never invented');
  const photo = String(a.photo || '');
  const data = fri.normalise({ lang: a.lang, photo: photoData(photo), ...friFields(a) });
  const caption = clean(a.caption, LIM.caption, 'caption');
  const did = crypto.randomBytes(6).toString('hex'); const now = new Date().toISOString();
  const d = store.upsertDraft({
    id: did, createdAt: now, updatedAt: now, status: 'pending', source: 'assistant', style: 'friday',
    assistant: { photo, title: data.hook.title, sub: '' }, fri: friFields(data), offer: { to: { name: data.table.badge, code: '' } }, langs: [data.lang], texts: {},
    versions: [{ lang: data.lang, caption, aiWritten: true, files: await renderFriFiles(did, data) }],
  });
  return { draftId: d.id, slides: 2, status: 'pending (not published, not scheduled)' };
}

async function editFriDraft(a) {
  const d = store.getDraft(String(a.draftId || ''));
  if (!d || d.source !== 'assistant' || !d.fri) throw new Error('Friday draft not found');
  if (d.status !== 'pending') throw new Error('only pending drafts can be edited');
  const lang = d.langs[0];
  const next = JSON.parse(JSON.stringify(d.fri));
  for (const k of ['hook', 'table']) if (a[k] && typeof a[k] === 'object') next[k] = { ...next[k], ...a[k] };
  if (Array.isArray(a.offers)) next.offers = a.offers.map((o, i) => (o && typeof o === 'object' ? { ...(next.offers[i] || {}), ...o } : next.offers[i])).filter(Boolean);
  if (a.line !== undefined) next.line = a.line;
  const photo = a.photo ? String(a.photo) : d.assistant.photo;
  const data = fri.normalise({ lang, photo: photoData(photo), ...next });
  const caption = a.caption !== undefined ? clean(a.caption, LIM.caption, 'caption') : d.versions[0].caption;
  const A = leaves(d.fri), B = leaves(friFields(data));
  const changed = [...new Set([...Object.keys(A), ...Object.keys(B)])].filter((k) => A[k] !== B[k]).map((k) => ({ field: friLabel(k), from: A[k] ?? '', to: B[k] ?? '' }));
  if (photo !== d.assistant.photo) changed.push({ field: 'الصورة', from: d.assistant.photo, to: photo });
  if (caption !== d.versions[0].caption) changed.push({ field: 'نص المنشور', from: d.versions[0].caption, to: caption });
  if (!changed.length) return { draftId: d.id, changed: [] };
  if (changed.some((c) => c.field !== 'نص المنشور')) d.versions[0].files = await renderFriFiles(d.id, data);
  for (const c of changed) memory.record('text_corrected', { draftId: d.id, title: d.assistant.title, reason: 'asked in chat: ' + c.field, from: c.from, to: c.to });
  d.fri = friFields(data); d.assistant = { ...d.assistant, photo, title: data.hook.title };
  d.versions[0].caption = caption; d.updatedAt = new Date().toISOString();
  store.upsertDraft(d);
  return { draftId: d.id, changed };
}

// ---- Saturday engagement post (studio/sat-render.js, 1 slide) ----
const sat = require('./sat-render');
// Stored with photo ids; resolved to image data only for rendering.
const satIds = (x) => (x.kind === 'guess'
  ? { kind: 'guess', photo: String(x.photo || ''), badge: x.badge, title: x.title, line: x.line }
  : { kind: 'choice', options: (x.options || []).map((o) => ({ photo: String((o && o.photo) || ''), label: o && o.label })), badge: x.badge, title: x.title, line: x.line });
const satData = (lang, ids) => (ids.kind === 'guess' ? { lang, ...ids, photo: photoData(ids.photo) } : { lang, ...ids, options: ids.options.map((o) => ({ ...o, photo: photoData(o.photo) })) });
async function renderSatFiles(did, lang, ids) {
  const data = satData(lang, ids);
  const stamp = Date.now().toString(36); const files = [];
  for (const size of SIZES) {
    const [b] = await sat.renderSat(data, size);
    const name = `studio_${did}_${stamp}_${lang}_${size}_1.jpg`; fs.writeFileSync(path.join(OUTPUT, name), b); files.push({ size, slide: 1, url: '/output/' + name });
  }
  return files;
}
function satLabel(k) {
  const m = k.match(/^options\[(\d)\]\.(\w+)/);
  if (m) return `الخيار ${m[1]}، ${m[2] === 'photo' ? 'الصورة' : 'الكلمة'}`;
  return { photo: 'الصورة', badge: 'الشارة', title: 'السؤال', line: 'السطر الأخير', kind: 'النوع' }[k] || k;
}

async function createSatDraft(a) {
  const lang = a.lang; const ids = satIds(a);
  const norm = sat.normalise(satData(lang, ids)); // validates kind, texts, limits, photos
  const caption = clean(a.caption, LIM.caption, 'caption');
  const did = crypto.randomBytes(6).toString('hex'); const now = new Date().toISOString();
  const d = store.upsertDraft({
    id: did, createdAt: now, updatedAt: now, status: 'pending', source: 'assistant', style: 'saturday',
    assistant: { photo: ids.kind === 'guess' ? ids.photo : ids.options[0].photo, title: norm.title, sub: '' }, sat: { ...ids, badge: norm.badge, title: norm.title, line: norm.line },
    offer: { to: { name: norm.title, code: '' } }, langs: [lang], texts: {},
    versions: [{ lang, caption, aiWritten: true, files: await renderSatFiles(did, lang, ids) }],
  });
  return { draftId: d.id, slides: 1, status: 'pending (not published, not scheduled)' };
}

async function editSatDraft(a) {
  const d = store.getDraft(String(a.draftId || ''));
  if (!d || d.source !== 'assistant' || !d.sat) throw new Error('Saturday draft not found');
  if (d.status !== 'pending') throw new Error('only pending drafts can be edited');
  const lang = d.langs[0];
  const next = JSON.parse(JSON.stringify(d.sat));
  for (const k of ['badge', 'title', 'line']) if (a[k] !== undefined) next[k] = a[k];
  if (next.kind === 'guess' && a.photo) next.photo = String(a.photo);
  if (next.kind === 'choice' && Array.isArray(a.options)) a.options.forEach((o, i) => { if (o && typeof o === 'object' && next.options[i]) next.options[i] = { ...next.options[i], ...o }; });
  const norm = sat.normalise(satData(lang, next));
  const saved = { ...next, badge: norm.badge, title: norm.title, line: norm.line };
  if (saved.kind === 'choice') saved.options = saved.options.map((o, i) => ({ photo: o.photo, label: norm.options[i].label }));
  const caption = a.caption !== undefined ? clean(a.caption, LIM.caption, 'caption') : d.versions[0].caption;
  const A = leaves(d.sat), B = leaves(saved);
  const changed = [...new Set([...Object.keys(A), ...Object.keys(B)])].filter((k) => A[k] !== B[k]).map((k) => ({ field: satLabel(k), from: A[k] ?? '', to: B[k] ?? '' }));
  if (caption !== d.versions[0].caption) changed.push({ field: 'نص المنشور', from: d.versions[0].caption, to: caption });
  if (!changed.length) return { draftId: d.id, changed: [] };
  if (changed.some((c) => c.field !== 'نص المنشور')) d.versions[0].files = await renderSatFiles(d.id, lang, saved);
  for (const c of changed) memory.record('text_corrected', { draftId: d.id, title: d.assistant.title, reason: 'asked in chat: ' + c.field, from: c.from, to: c.to });
  d.sat = saved; d.assistant = { ...d.assistant, photo: saved.kind === 'guess' ? saved.photo : saved.options[0].photo, title: saved.title };
  d.versions[0].caption = caption; d.updatedAt = new Date().toISOString();
  store.upsertDraft(d);
  return { draftId: d.id, changed };
}

// ---- Web search (Google Search grounding in a separate Gemini call) ----
// Read-only: returns a short answer and its source links. Used for Foreign Office advice,
// school holidays, feast dates and destination facts. Limited per day.
const SEARCH_MODEL = process.env.STUDIO_ASSISTANT_MODEL || 'gemini-3.8-flash';
const MAX_SEARCH_PER_DAY = 40;
let searches = { day: '', n: 0 };
async function webSearch(a, fetchImpl = fetch) {
  const q = String((a && a.query) || '').trim();
  if (q.length < 5 || q.length > 300) throw new Error('query 5-300 characters');
  const day = new Date().toISOString().slice(0, 10);
  if (searches.day !== day) searches = { day, n: 0 };
  if (searches.n >= MAX_SEARCH_PER_DAY) throw new Error('daily search limit reached');
  searches.n++;
  const res = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${SEARCH_MODEL}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': config.GEMINI_API_KEY },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: `Search the web and answer factually and briefly (max 120 words). Prefer OFFICIAL sources (e.g. auswaertiges-amt.de for travel advice, the official tourism or government site). Name the date of the information. Question: ${q}` }] }],
      tools: [{ google_search: {} }], generationConfig: { temperature: 0 },
    }),
    signal: AbortSignal.timeout(60000),
  });
  if (!res.ok) throw new Error('search error ' + res.status);
  const j = await res.json();
  const c = j?.candidates?.[0] || {};
  const answer = (c.content?.parts || []).map((x) => x.text || '').join('').trim().slice(0, 1500);
  const chunks = c.groundingMetadata?.groundingChunks || [];
  const sources = chunks.map((x) => x.web && { title: String(x.web.title || '').slice(0, 120), url: String(x.web.uri || '') }).filter(Boolean).slice(0, 6);
  if (!answer) throw new Error('no answer found');
  return { answer, sources, note: sources.length ? 'cite the source names to the client' : 'NO SOURCES returned - tell the client it is unverified' };
}

// ---- Quarter plan (studio/assistant-plans.js) ----
const plans = require('./assistant-plans');
const DAY_AR = { mon: 'الاثنين', tue: 'الثلاثاء', wed: 'الأربعاء', thu: 'الخميس', fri: 'الجمعة', sat: 'السبت', sun: 'الأحد', campaigns: 'الحملات' };
function proposePlan(a) { const p = plans.propose(a || {}); return { ...plans.summary(p), status: 'proposed - the client reviews it on the plan screen and approves it himself; no post is made' }; }
function editPlan(a) {
  const r = plans.edit(a || {});
  return { ...plans.summary(r.plan), changed: r.changed.map((c) => ({ field: c.week ? `الأسبوع ${c.week}، ${DAY_AR[c.day]}` : DAY_AR[c.day], from: c.from, to: c.to })) };
}
function getPlan(a) {
  const p = a && a.planId ? plans.get(String(a.planId)) : plans.list().filter((x) => x.status === 'approved').pop();
  if (!p) throw new Error('no plan found');
  return p;
}

// ---- Monday/Wednesday flight carousel: the approved app design flight-simple (studio/bundle.js) ----
// Offers (route, dates, price) come ONLY from the client; slides and caption are built by code.
const bundle = require('./bundle');
const TURKEY = ['IST', 'SAW', 'ESB', 'ADB', 'AYT', 'DLM', 'BJV', 'TZX', 'GZT', 'ASR', 'ADA', 'DIY', 'VAN', 'ERZ'];
const DAY = /^\d{4}-\d{2}-\d{2}$/;
function flightOffers(list) {
  if (!Array.isArray(list) || list.length < 2 || list.length > 6) throw new Error('2-6 flight offers (never a single offer)');
  const seen = new Set();
  return list.map((o, i) => {
    const w = `offer ${i + 1}`;
    const place = (p, k) => { const city = cut(p && p.city), code = cut(p && p.code).toUpperCase(); if (!city || city.length > 30) throw new Error(`${w}: ${k} city 1-30`); if (code && !/^[A-Z]{3}$/.test(code)) throw new Error(`${w}: ${k} code is 3 letters`); return { name: city, code }; };
    const from = place(o.from, 'from'), to = place(o.to, 'to');
    if (TURKEY.includes(to.code)) throw new Error(`${w}: Turkish cities are transit only, never a destination`);
    const key = (to.code || to.name).toLowerCase(); if (seen.has(key)) throw new Error(`${w}: destination repeated inside one carousel`); seen.add(key);
    const dep = cut(o.depart), ret = cut(o.return);
    if (!DAY.test(dep) || (ret && (!DAY.test(ret) || ret < dep))) throw new Error(`${w}: dates YYYY-MM-DD, return after departure`);
    const price = Number(o.price); if (!Number.isFinite(price) || price < 20 || price > 20000) throw new Error(`${w}: price 20-20000`);
    const photo = String(o.photo || '');
    return { kind: 'flight', from, to, departureDate: dep, returnDate: ret || '', price: Math.round(price * 100) / 100, photo };
  }).map((o, i) => { if (!photoData(o.photo)) throw new Error(`offer ${i + 1}: unknown photo id`); return o; });
}
const cut = (v) => String(v == null ? '' : v).trim();
async function saveFlight(d) {
  d.offers.forEach((o, n) => fs.writeFileSync(bundle.photoPath(d.id, n), photoData(o.photo)));
  if (d.coverPhoto) fs.writeFileSync(bundle.photoPath(d.id, 'cover'), photoData(d.coverPhoto));
  d.texts = { [d.langs[0]]: { caption: d.caption || '' } };
  return bundle.renderBundle(d);
}
async function createFlightDraft(a) {
  if (a.client_gave_offers !== true) throw new Error('flight offers (route, dates, price) must come from the client, never invented');
  const lang = a.lang; if (!['de', 'ar', 'ckb'].includes(lang)) throw new Error('lang de/ar/ckb');
  const offers = flightOffers(a.offers);
  const cover = String(a.cover_photo || ''); if (cover && !photoData(cover)) throw new Error('unknown cover photo id');
  const now = new Date().toISOString();
  const d = {
    id: crypto.randomBytes(6).toString('hex'), createdAt: now, updatedAt: now, status: 'pending', source: 'assistant', style: 'flight-simple',
    bundle: true, bundleKind: 'flight', titleIndex: 0, offers, coverPhoto: cover, langs: [lang], flight: true,
    caption: a.caption ? clean(a.caption, LIM.caption, 'caption') : '', assistant: { photo: offers[0].photo, title: offers.map((o) => o.to.name).join(' · '), sub: '' },
    offer: { to: { name: offers[0].to.name, code: offers[0].to.code } },
  };
  const saved = await saveFlight(d);
  return { draftId: saved.id, slides: offers.length + 2, status: 'pending (not published, not scheduled)' };
}
async function editFlightDraft(a) {
  const d = store.getDraft(String(a.draftId || ''));
  if (!d || d.source !== 'assistant' || !d.flight) throw new Error('flight draft not found');
  if (d.status !== 'pending') throw new Error('only pending drafts can be edited');
  const before = JSON.parse(JSON.stringify({ offers: d.offers, cover: d.coverPhoto || '', caption: d.caption || '' }));
  let offers = d.offers.map((o) => ({ from: { city: o.from.name, code: o.from.code }, to: { city: o.to.name, code: o.to.code }, depart: o.departureDate, return: o.returnDate, price: o.price, photo: o.photo }));
  if (Array.isArray(a.offers)) offers = a.offers.length !== offers.length && a.replace_all ? a.offers : offers.map((o, i) => ({ ...o, ...(a.offers[i] || {}) }));
  d.offers = flightOffers(offers);
  if (a.cover_photo !== undefined) { const c = String(a.cover_photo || ''); if (c && !photoData(c)) throw new Error('unknown cover photo id'); d.coverPhoto = c; }
  if (a.caption !== undefined) d.caption = clean(a.caption, LIM.caption, 'caption');
  const after = { offers: d.offers, cover: d.coverPhoto || '', caption: d.caption || '' };
  const A = leaves(before), B = leaves(after);
  const lab = (k) => { const m = k.match(/^offers\[(\d)\]\.(\w+)/); return m ? `العرض ${m[1]}، ${{ price: 'السعر', departureDate: 'تاريخ الذهاب', returnDate: 'تاريخ العودة', photo: 'الصورة', from: 'من', to: 'إلى' }[m[2]] || m[2]}` : { cover: 'صورة الغلاف', caption: 'نص المنشور' }[k] || k; };
  const changed = [...new Set([...Object.keys(A), ...Object.keys(B)])].filter((k) => A[k] !== B[k]).map((k) => ({ field: lab(k), from: A[k] ?? '', to: B[k] ?? '' }));
  if (!changed.length) return { draftId: d.id, changed: [] };
  for (const c of changed) memory.record('text_corrected', { draftId: d.id, title: d.assistant.title, reason: 'asked in chat: ' + c.field, from: c.from, to: c.to });
  d.assistant.title = d.offers.map((o) => o.to.name).join(' · ');
  await saveFlight(d);
  return { draftId: d.id, changed };
}

let usage = { day: '', n: 0 };
async function geminiImage(prompt, fetchImpl) {
  const res = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${IMAGE_MODEL}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': config.GEMINI_API_KEY },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseModalities: ['Image'], imageConfig: { imageSize: '2K', aspectRatio: '4:5' } } }),
    signal: AbortSignal.timeout(180000),
  });
  if (!res.ok) throw new Error('image model error ' + res.status);
  const json = await res.json();
  const part = (json?.candidates?.[0]?.content?.parts || []).find((x) => x.inlineData || x.inline_data);
  if (!part) throw new Error('no image returned');
  const inl = part.inlineData || part.inline_data;
  return Buffer.from(inl.data, 'base64');
}

/** Generate 1-2 candidate images for a scene the client approved. Nothing goes to the library yet. */
async function generateImages(a, fetchImpl = fetch) {
  if (a.client_approved_description !== true) throw new Error('the client must approve the Arabic description first');
  const scene = clean(a.scene_prompt, 1200, 'scene_prompt'); if (scene.length < 30) throw new Error('scene_prompt too short');
  const count = Math.min(2, Math.max(1, Number(a.count) || 2));
  const day = new Date().toISOString().slice(0, 10);
  if (usage.day !== day) usage = { day, n: 0 };
  if (usage.n + count > MAX_IMAGES_PER_DAY) throw new Error('daily image limit reached');
  usage.n += count;
  fs.mkdirSync(CAND_DIR, { recursive: true });
  const ids = [];
  for (let i = 0; i < count; i++) {
    const buf = await geminiImage(`${scene}\n\n${IMAGE_RULES}`, fetchImpl);
    const id = crypto.randomBytes(6).toString('hex');
    fs.writeFileSync(path.join(CAND_DIR, id + '.jpg'), buf);
    fs.writeFileSync(path.join(CAND_DIR, id + '.json'), JSON.stringify({ scene, topic: String(a.topic || '').slice(0, 40), at: new Date().toISOString() }));
    ids.push(id);
  }
  return { candidates: ids, note: 'shown to the client as cards; he picks one, it is then saved to the library and you get its photo id' };
}

/** The client rejects a candidate image (with his reason). */
function rejectCandidate(id, reason) {
  const f = candFile(id); if (!f || !fs.existsSync(f)) throw new Error('not found');
  let meta = {}; try { meta = JSON.parse(fs.readFileSync(f.replace(/\.jpg$/, '.json'), 'utf8')); } catch {}
  memory.record('image_rejected', { reason, image: meta.scene });
  fs.rmSync(f, { force: true }); fs.rmSync(f.replace(/\.jpg$/, '.json'), { force: true });
  return { ok: true };
}

const candFile = (id) => (CAND.test(id || '') ? path.join(CAND_DIR, id + '.jpg') : null);

/** The client's click "keep this one": save to the library, return the photo id for create_draft. */
function keepCandidate(id) {
  const f = candFile(id); if (!f || !fs.existsSync(f)) throw new Error('not found');
  let meta = {}; try { meta = JSON.parse(fs.readFileSync(f.replace(/\.jpg$/, '.json'), 'utf8')); } catch {}
  const key = (lib.keyOf({ name: meta.topic }) || 'ASSISTENT').slice(0, 40);
  const file = lib.save(key, 'data:image/jpeg;base64,' + fs.readFileSync(f).toString('base64'), 'assistant', String(meta.scene || '').slice(0, 120));
  memory.record('image_kept', { image: String(meta.scene || '').slice(0, 300) });
  return { photo: 'l:' + file };
}

const LOCAL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const MAX_AHEAD_DAYS = 185;
/** Proposed publishing time (Germany local, no zone) shown pre-filled in the preview. Never schedules. */
function proposeTime(a, now = new Date()) {
  const d = store.getDraft(String(a.draftId || ''));
  if (!d || d.source !== 'assistant') throw new Error('draft not found');
  const at = String(a.at || '');
  if (!LOCAL.test(at)) throw new Error('at must be YYYY-MM-DDTHH:MM (Germany local time)');
  const t = new Date(at + ':00');
  if (!(t.getTime() > now.getTime() + 5 * 60000)) throw new Error('time must be in the future');
  if (t.getTime() > now.getTime() + MAX_AHEAD_DAYS * 864e5) throw new Error('at most 6 months ahead');
  d.planAt = at; d.updatedAt = new Date().toISOString(); store.upsertDraft(d);
  return { draftId: d.id, proposedTime: at, note: 'only a proposal; the client schedules in the preview' };
}

/** State of the assistant's drafts (latest 20, or one). */
function draftStatus(a) {
  const all = store.listDrafts().filter((d) => d.source === 'assistant');
  const pick = a && a.draftId ? all.filter((d) => d.id === a.draftId) : all.slice(0, 20);
  return { drafts: pick.map((d) => ({ draftId: d.id, status: d.status, title: d.assistant && d.assistant.title, lang: d.langs[0],
    proposedTime: d.planAt || null, scheduled: (d.schedule || {})[d.langs[0]] ? Object.keys(d.schedule[d.langs[0]]) : [],
    published: (d.published || {})[d.langs[0]] ? Object.keys(d.published[d.langs[0]]) : [] })) };
}

const DECLS = [
  { name: 'create_flight_draft', description: 'Monday/Wednesday flight offer carousel in the approved app design (cover, one slide per flight, closing slide). 2-6 offers, never one; no destination twice; Turkish cities are transit only. Route, dates and price ONLY as the client gave them (usually the same day or the day before) - never invented, never from memory. Photos: library photo ids of each destination city; cover_photo: a theme photo without a destination. Caption is built by code unless the client gives one. Saves a PENDING draft.', parameters: { type: 'object', properties: { lang: { type: 'string', enum: ['de', 'ar', 'ckb'] }, client_gave_offers: { type: 'boolean', description: 'true only if every route, date and price came from the client in this chat' }, offers: { type: 'array', minItems: 2, maxItems: 6, items: { type: 'object', properties: { from: { type: 'object', properties: { city: { type: 'string' }, code: { type: 'string', description: 'IATA, e.g. DUS' } }, required: ['city'] }, to: { type: 'object', properties: { city: { type: 'string' }, code: { type: 'string' } }, required: ['city'] }, depart: { type: 'string', description: 'YYYY-MM-DD' }, return: { type: 'string', description: 'YYYY-MM-DD, empty for one way' }, price: { type: 'number', description: 'EUR, from price per person' }, photo: { type: 'string' } }, required: ['from', 'to', 'depart', 'price', 'photo'] } }, cover_photo: { type: 'string' }, caption: { type: 'string' } }, required: ['lang', 'client_gave_offers', 'offers'] } },
  { name: 'edit_flight_draft', description: 'Change ONLY what the client asked in a pending flight draft: offers as an array where untouched offers are {} (e.g. [{}, {price: 399}]), cover_photo, caption. A different number of offers only with replace_all true and the full list.', parameters: { type: 'object', properties: { draftId: { type: 'string' }, offers: { type: 'array', items: { type: 'object' } }, replace_all: { type: 'boolean' }, cover_photo: { type: 'string' }, caption: { type: 'string' } }, required: ['draftId'] } },
  { name: 'propose_plan', description: 'Propose a quarter content plan: one short topic per day for every week (fixed week: mon flight offer, tue question-answer, wed flight offer, thu destination, fri package offers, sat engagement guess/this-or-that, sun question-answer), plus campaigns. Check holidays, feast dates and Foreign Office advice with web_search first and list the sources. Do not repeat Q1 topics. A destination MAY repeat when it is in demand (several posts and offers), but at least 4 weeks apart, and say in the note why it repeats; otherwise prefer new destinations, also not used in Q1. Campaigns: give only the occasion and dates, name EMPTY - the client chooses every campaign name; never invent one. Offer days only name the theme; prices come from the client on the day. Monday and Wednesday topics ALWAYS start with the words for flight offers in the chat language (ar "عروض طيران:", de "Flugangebote:", ckb in Badini), never "trips" or "holidays", e.g. "عروض طيران: أربيل والسليمانية وبغداد". The client approves on the plan screen himself. Makes no posts.', parameters: { type: 'object', properties: { quarter: { type: 'string', description: 'e.g. 2027-Q2' }, start: { type: 'string', description: 'Monday of week 1, YYYY-MM-DD' }, weeks: { type: 'array', minItems: 1, maxItems: 14, items: { type: 'object', properties: { mon: { type: 'string' }, tue: { type: 'string' }, wed: { type: 'string' }, thu: { type: 'string' }, fri: { type: 'string' }, sat: { type: 'string' }, sun: { type: 'string' } }, required: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] }, description: 'topics max 80 characters, in the client\'s chat language' }, campaigns: { type: 'array', items: { type: 'object', properties: { occasion: { type: 'string' }, from: { type: 'string' }, to: { type: 'string' }, note: { type: 'string' } }, required: ['occasion', 'from', 'to'] } }, sources: { type: 'array', items: { type: 'string' } }, note: { type: 'string' } }, required: ['quarter', 'start', 'weeks'] } },
  { name: 'edit_plan', description: 'Change ONLY what the client asked in a PROPOSED plan: changes [{week, day mon..sun, topic}] and optionally the full campaigns list. If a Thursday destination changes, tell the client the Friday packages of that week may need to follow and change it only if he agrees.', parameters: { type: 'object', properties: { planId: { type: 'string' }, changes: { type: 'array', items: { type: 'object', properties: { week: { type: 'integer' }, day: { type: 'string', enum: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] }, topic: { type: 'string' } }, required: ['week', 'day', 'topic'] } }, campaigns: { type: 'array', items: { type: 'object' } } }, required: ['planId'] } },
  { name: 'get_plan', description: 'Read a plan (default: the latest APPROVED one) to make the content drafts (tue, thu, sat, sun) from it. Offer posts (mon, wed, fri) are made only when the client gives prices, usually the same day or the day before.', parameters: { type: 'object', properties: { planId: { type: 'string' } } } },
  { name: 'web_search', description: 'Search the web (Google) for CURRENT facts: Foreign Office (Auswaertiges Amt) travel advice, German school holidays per state, feast dates, destination facts, entry rules. Returns an answer with sources. Always use it before stating such facts; tell the client the source; if it returns no sources, say the fact is unverified. For travel advice say whether the official Auswaertiges Amt site is among the sources; if not, tell the client to confirm it there.', parameters: { type: 'object', properties: { query: { type: 'string', description: 'one precise question, 5-300 characters' } }, required: ['query'] } },
  { name: 'create_sat_draft', description: 'Saturday engagement post, ONE slide. kind guess: one photo of the place with NO names, signs or readable text, the answer is never on the post (it comes the next day in a story or pinned comment). kind choice (this or that): exactly 2 photos, each with a short label, and the question. Saves a PENDING draft.', parameters: { type: 'object', properties: { lang: { type: 'string', enum: ['de', 'ar', 'ckb'] }, kind: { type: 'string', enum: ['guess', 'choice'] }, photo: { type: 'string', description: 'guess only' }, options: { type: 'array', minItems: 2, maxItems: 2, items: { type: 'object', properties: { photo: { type: 'string' }, label: { type: 'string', description: 'max 22' } } }, description: 'choice only' }, badge: { type: 'string', description: 'max 24' }, title: { type: 'string', description: 'the question, max 70' }, line: { type: 'string', description: 'max 90, e.g. answer in the comments' }, caption: { type: 'string' } }, required: ['lang', 'kind', 'badge', 'title', 'line', 'caption'] } },
  { name: 'edit_sat_draft', description: 'Change ONLY what the client asked in a pending Saturday draft: badge, title, line, photo (guess), options as an array where untouched options are {} (choice), caption.', parameters: { type: 'object', properties: { draftId: { type: 'string' }, badge: { type: 'string' }, title: { type: 'string' }, line: { type: 'string' }, photo: { type: 'string' }, options: { type: 'array', items: { type: 'object' } }, caption: { type: 'string' } }, required: ['draftId'] } },
  { name: 'create_fri_draft', description: 'Friday package post, fixed 2 slides: 1 photo of the destination (one of Thursday\'s place photos, not the cover, never hotel photos) with a hook that names the MONTH; 2 blue table with 1-4 offers. The price notice is added by the template. Offers ONLY as the client gave them (partner portal) - never invent or round prices, hotels, nights or airports. Saves a PENDING draft.', parameters: { type: 'object', properties: { lang: { type: 'string', enum: ['de', 'ar', 'ckb'] }, photo: { type: 'string' }, hook: { type: 'object', properties: { badge: { type: 'string', description: 'max 24' }, title: { type: 'string', description: 'max 70' } }, required: ['badge', 'title'] }, table: { type: 'object', properties: { badge: { type: 'string', description: 'destination' }, title: { type: 'string', description: 'max 60' } }, required: ['badge', 'title'] }, offers: { type: 'array', minItems: 1, maxItems: 4, items: { type: 'object', properties: { hotel: { type: 'string', description: 'max 40' }, stars: { type: 'integer' }, airport: { type: 'string', description: 'max 24, e.g. ab Düsseldorf' }, nights: { type: 'integer' }, board: { type: 'string', description: 'max 24' }, price: { type: 'integer', description: 'whole euros, the ab price' } } } }, line: { type: 'string', description: 'WhatsApp line, max 80' }, caption: { type: 'string' }, client_gave_offers: { type: 'boolean', description: 'true only if every offer value came from the client' } }, required: ['lang', 'photo', 'hook', 'table', 'offers', 'line', 'caption', 'client_gave_offers'] } },
  { name: 'edit_fri_draft', description: 'Change ONLY what the client asked in a pending Friday draft: hook/table (keys given replace only those keys), offers as an array where untouched offers are {} (to remove an offer give the full new list), line, photo id, caption.', parameters: { type: 'object', properties: { draftId: { type: 'string' }, hook: { type: 'object' }, table: { type: 'object' }, offers: { type: 'array', items: { type: 'object' } }, line: { type: 'string' }, photo: { type: 'string' }, caption: { type: 'string' } }, required: ['draftId'] } },
  { name: 'create_thu_draft', description: 'Thursday destination carousel, fixed 9 slides: 1 cover photo, 2 blue why-now table (weather), 3/5/7 photo of place 1-3 (name only), 4/6/8 blue about each place, 8 also the practical table, 9 the fixed brand closing slide (no text of its own: the lead-in to Friday goes into the caption). Exactly 4 different photos that show THIS destination and place. Facts checked from sources (Wikivoyage, official tourism sites) and Foreign Office advice checked. Sources go into the caption, never on images. Saves a PENDING draft.', parameters: { type: 'object', properties: { lang: { type: 'string', enum: ['de', 'ar', 'ckb'] },
    cover: { type: 'object', properties: { photo: { type: 'string' }, badge: { type: 'string', description: 'max 24' }, title: { type: 'string', description: 'destination, max 40' }, hook: { type: 'string', description: 'max 90, names the month' } }, required: ['photo', 'badge', 'title'] },
    why: { type: 'object', properties: { badge: { type: 'string' }, title: { type: 'string', description: 'max 70' }, rows: { ...{ type: 'array', items: { type: 'array', items: { type: 'string' } } }, description: '2-4 rows [text max 48, value max 26]' } }, required: ['badge', 'title', 'rows'] },
    places: { type: 'array', minItems: 3, maxItems: 3, items: { type: 'object', properties: { photo: { type: 'string' }, name: { type: 'string', description: 'max 40' }, badge: { type: 'string', description: 'optional, defaults to the name' }, title: { type: 'string', description: 'max 70' }, text: { type: 'string', description: 'max 260' } }, required: ['photo', 'name', 'title', 'text'] } },
    practical: { ...{ type: 'array', items: { type: 'array', items: { type: 'string' } } }, description: '2-3 rows, e.g. documents, best time' },
    end: { type: 'object', properties: { kicker: { type: 'string' }, title: { type: 'string', description: 'max 70' }, line: { type: 'string', description: 'max 80' } }, required: ['title', 'line'] },
    caption: { type: 'string' } }, required: ['lang', 'cover', 'why', 'places', 'practical', 'caption'] } },
  { name: 'edit_thu_draft', description: 'Change ONLY what the client asked in a pending Thursday draft. Give only the parts to change: cover/why/end (keys given replace only those keys), places as an array where untouched places are {}, practical as the whole rows array, caption. A photo is changed by giving its new id. Too long -> the tool refuses: tell the client and propose a shorter wording.', parameters: { type: 'object', properties: { draftId: { type: 'string' }, cover: { type: 'object' }, why: { type: 'object' }, places: { type: 'array', items: { type: 'object' } }, practical: { type: 'array', items: { type: 'array', items: { type: 'string' } } }, end: { type: 'object' }, caption: { type: 'string' } }, required: ['draftId'] } },
  { name: 'create_qa_draft', description: 'Tuesday/Sunday question-and-answer post, fixed 4-slide template: 1 photo + question, 2 answer table, 3 careful table, 4 the fixed brand closing slide (no text of its own: put any lead-in such as the offer of tomorrow into the caption). Saves a PENDING draft, never publishes. Only after the client agreed on all texts and the photo. Facts must be checked.', parameters: { type: 'object', properties: { lang: { type: 'string', enum: ['de', 'ar', 'ckb'] }, photo: { type: 'string' }, q: { type: 'object', properties: { badge: { type: 'string', description: 'max 24' }, title: { type: 'string', description: 'max 70' } }, required: ['badge','title'] }, a: { type: 'object', properties: { badge: { type: 'string', description: 'max 24' }, title: { type: 'string', description: 'max 70' }, intro: { type: 'string', description: 'optional, max 140' }, rows: { type: 'array', minItems: 2, maxItems: 4, items: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 2 }, description: '2-4 rows [left text max 48, right value max 26]' } }, required: ['badge','title','rows'] }, b: { type: 'object', properties: { badge: { type: 'string', description: 'max 24' }, title: { type: 'string', description: 'max 70' }, rows: { type: 'array', minItems: 2, maxItems: 4, items: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 2 }, description: '2-4 rows [left text max 48, right value max 26]' } }, required: ['badge','title','rows'] }, end: { type: 'object', properties: { kicker: { type: 'string', description: 'optional, max 20, e.g. tomorrow' }, title: { type: 'string', description: 'max 70' }, line: { type: 'string', description: 'max 80, WhatsApp line' } }, required: ['title','line'] }, caption: { type: 'string' } }, required: ['lang', 'photo', 'q', 'a', 'b', 'caption'] } },
  { name: 'edit_qa_draft', description: 'Change ONLY what the client asked in a pending question-and-answer draft. Give only the parts to change (q, a, b, end, caption); a part replaces only the keys given; to change one row give the whole rows array of that slide with only that row changed. If a text is too long the tool refuses: tell the client and propose a shorter wording, never cut silently.', parameters: { type: 'object', properties: { draftId: { type: 'string' }, q: { type: 'object' }, a: { type: 'object' }, b: { type: 'object' }, end: { type: 'object' }, caption: { type: 'string' } }, required: ['draftId'] } },
  { name: 'propose_rule', description: 'Propose ONE short learned rule from repeated client corrections or rejections. It is shown to the client with yes/no; it applies only after he approves. Never for red lines or constitution changes. Only when the client corrected or rejected the SAME thing at least twice (see the memory events); never during planning or as a side effect of another task.', parameters: { type: 'object', properties: { text: { type: 'string', description: 'the rule, short, in Arabic' }, why: { type: 'string', description: 'which repeated decisions it comes from, in Arabic' } }, required: ['text', 'why'] } },
  { name: 'propose_time', description: 'Write a PROPOSED publishing time into a draft (Germany local time, YYYY-MM-DDTHH:MM, constitution section 5). It is pre-filled in the preview; only the client schedules. Max 6 months ahead.', parameters: { type: 'object', properties: { draftId: { type: 'string' }, at: { type: 'string' } }, required: ['draftId', 'at'] } },
  { name: 'draft_status', description: 'Read the state of your drafts: pending / approved / rejected, scheduled and published platforms. Check before editing or talking about a draft.', parameters: { type: 'object', properties: { draftId: { type: 'string' } } } },
  { name: 'generate_images', description: 'Make 1-2 NEW photorealistic candidate images. Only after: (1) you proposed 3 scene ideas, (2) the client chose one, (3) you wrote him in Arabic exactly what will and will NOT appear, and (4) he approved that description in his last message. The app adds the fixed photo rules (realism, dark empty top/bottom, no headscarves, no religious symbols, no text). The client then picks one candidate in the app.', parameters: { type: 'object', properties: {
    scene_prompt: { type: 'string', description: 'English scene description: concrete scene, light, lens, people and clothes, mood' },
    topic: { type: 'string', description: 'short English library tag, e.g. new-year' },
    count: { type: 'integer', description: '1 or 2' },
    client_approved_description: { type: 'boolean', description: 'true only if the client approved the Arabic description in his last message' } }, required: ['scene_prompt', 'client_approved_description'] } },
  { name: 'list_photos', description: 'List approved photos the app may use (campaign photos and the client library). Use one of these ids; never invent ids.', parameters: { type: 'object', properties: {} } },
  { name: 'create_draft', description: 'Render ONE single-image post with the fixed campaign/greeting template and save it as a PENDING draft. Never publishes or schedules. Only after the client agreed on the text and photo.', parameters: { type: 'object', properties: {
    lang: { type: 'string', enum: LANGS }, photo: { type: 'string', description: 'photo id from list_photos' },
    title: { type: 'string', description: 'gold headline ON the image (short)' }, sub: { type: 'string', description: 'short white line under the headline' },
    caption: { type: 'string', description: 'text under the post incl. hashtags (constitution 4a)' } }, required: ['lang', 'photo', 'title', 'caption'] } },
  { name: 'edit_draft', description: 'Change ONLY the given text fields of a pending assistant draft; re-renders from the same photo and template. Returns exactly what changed.', parameters: { type: 'object', properties: {
    draftId: { type: 'string' }, title: { type: 'string' }, sub: { type: 'string' }, caption: { type: 'string' } }, required: ['draftId'] } },
];

async function call(name, args) {
  if (name === 'propose_rule') { const r = memory.proposeRule(args && args.text, args && args.why); return { ruleId: r.id, ruleText: r.text, status: 'proposed - waits for the client (he sees a yes/no card with the rule text)' }; }
  if (name === 'propose_time') return proposeTime(args || {});
  if (name === 'draft_status') return draftStatus(args || {});
  if (name === 'generate_images') return generateImages(args || {});
  if (name === 'list_photos') return { photos: photos() };
  if (name === 'create_flight_draft') return createFlightDraft(args || {});
  if (name === 'edit_flight_draft') return editFlightDraft(args || {});
  if (name === 'propose_plan') return proposePlan(args);
  if (name === 'edit_plan') return editPlan(args);
  if (name === 'get_plan') return getPlan(args);
  if (name === 'web_search') return webSearch(args || {});
  if (name === 'create_sat_draft') return createSatDraft(args || {});
  if (name === 'edit_sat_draft') return editSatDraft(args || {});
  if (name === 'create_fri_draft') return createFriDraft(args || {});
  if (name === 'edit_fri_draft') return editFriDraft(args || {});
  if (name === 'create_thu_draft') return createThuDraft(args || {});
  if (name === 'edit_thu_draft') return editThuDraft(args || {});
  if (name === 'create_qa_draft') return createQaDraft(args || {});
  if (name === 'edit_qa_draft') return editQaDraft(args || {});
  if (name === 'create_draft') return createDraft(args || {});
  if (name === 'edit_draft') return editDraft(args || {});
  throw new Error('unknown tool');
}

module.exports = { createFlightDraft, editFlightDraft, proposePlan, editPlan, getPlan, webSearch, createSatDraft, editSatDraft, createFriDraft, editFriDraft, createThuDraft, editThuDraft, createQaDraft, editQaDraft, rejectCandidate, proposeTime, draftStatus, DECLS, call, photos, createDraft, editDraft, generateImages, keepCandidate, candFile, IMAGE_RULES };
