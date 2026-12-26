// ============================================================
//  studio/campaigns.js — campaign posts (data in studio/campaigns/<id>/campaign.json).
//  A campaign post becomes a normal draft (one language, chosen by the client), so review,
//  approval, scheduling and publishing are exactly those of every other post.
// ============================================================

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const store = require('./store');
const { renderPhotoSlide } = require('./campaign-render');

const DIR = path.join(__dirname, 'campaigns');
const OUTPUT = path.join(__dirname, '..', 'output');
const CID = /^[a-z0-9-]{3,40}$/;
const PHOTO = /^\d{2}\.jpg$/;
const LANGS = ['de', 'ar', 'ckb'];
const SIZES = ['portrait', 'story']; // no square (client 2026-12-26): 4:5 serves Facebook, Instagram and Google

function load(id) {
  if (!CID.test(String(id || ''))) return null;
  try { return JSON.parse(fs.readFileSync(path.join(DIR, id, 'campaign.json'), 'utf8')); } catch { return null; }
}
const ids = () => { try { return fs.readdirSync(DIR).filter((d) => CID.test(d) && load(d)); } catch { return []; } };
const photoFile = (id, file) => (CID.test(id) && PHOTO.test(file) ? path.join(DIR, id, file) : null);

/** Campaigns with their posts and, per post, the drafts already made from it. */
function list() {
  const drafts = store.listDrafts().filter((d) => d.campaign);
  return ids().map((id) => {
    const c = load(id);
    return { id, name: c.name, start: c.start, end: c.end, posts: c.posts.map((p) => ({
      n: p.n, date: p.date, time: p.time, greeting: !!p.greeting, photo: p.photo,
      line: p.greeting ? p.title : p.line,
      drafts: drafts.filter((d) => d.campaign.id === id && d.campaign.n === p.n).map((d) => ({ id: d.id, lang: d.langs[0], status: d.status })),
    })) };
  });
}

/** Text under the image: slogan + hashtag only (client 2026-12-25). */
const captionOf = (c, lang) => `${c.slogan[lang]} 🤍\n\n${c.hashtag[lang]}`;

async function createDraft(id, n, lang) {
  const c = load(id);
  const p = c && c.posts.find((x) => x.n === n);
  if (!p || !LANGS.includes(lang)) throw new Error('not found');
  const photo = 'data:image/jpeg;base64,' + fs.readFileSync(photoFile(id, p.photo)).toString('base64');
  const slide = p.greeting
    ? { lang, photo, title: p.title[lang], sub: p.sub[lang], darkTop: !!p.darkTop, photoPosition: p.photoPosition || '' }
    : { lang, photo, title: p.line[lang], sub: c.slogan[lang] };
  const did = crypto.randomBytes(6).toString('hex');
  const stamp = Date.now().toString(36);
  const files = [];
  for (const size of SIZES) {
    const name = `studio_${did}_${stamp}_${lang}_${size}_1.jpg`;
    fs.writeFileSync(path.join(OUTPUT, name), await renderPhotoSlide(slide, size));
    files.push({ size, slide: 1, url: '/output/' + name });
  }
  const now = new Date().toISOString();
  return store.upsertDraft({
    id: did, createdAt: now, updatedAt: now, forDate: p.date, status: 'pending', source: 'campaign', style: 'campaign',
    campaign: { id, n }, planAt: `${p.date}T${p.time}`, // local time of the phone (no zone): 19:30 in Germany
    offer: { to: { name: c.name, code: '' } }, langs: [lang], texts: {},
    versions: [{ lang, caption: captionOf(c, lang), aiWritten: false, files }],
  });
}

module.exports = { list, createDraft, photoFile, load };
