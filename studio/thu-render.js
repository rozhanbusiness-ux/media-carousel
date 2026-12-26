// ============================================================
//  studio/thu-render.js - the fixed Thursday destination carousel
//  (approved 2026-12-23, Madeira test): 9 slides, photo then blue.
//   1 cover photo (badge, destination, hook)   2 blue "why now" (weather table)
//   3 photo place 1 (name only)                4 blue about place 1
//   5 photo place 2                            6 blue about place 2
//   7 photo place 3                            8 blue about place 3 + practical table
//   9 blue closing ("tomorrow: our offer" + WhatsApp)
//  Exactly 4 photos. Info only on the blue slides, never on photos.
//  Same brand blocks as the Q&A template (qa-render.kit). Nothing is cut silently.
// ============================================================
const { renderToJpeg } = require('./browser');
const { esc } = require('./render');
const { kit, tsize, LANGS, validPhoto } = require('./qa-render');

const L = { badge: 24, title: 70, hook: 90, text: 260, left: 48, right: 26, line: 80, kicker: 20, name: 40 };
function chk(v, key, name, req) {
  const s = String(v == null ? '' : v).trim();
  if (req && !s) throw new Error(`${name} missing`);
  if (s.length > L[key]) throw new Error(`${name} too long (max ${L[key]})`);
  return s;
}
function rowsOf(r, name, min, max) {
  if (!Array.isArray(r) || r.length < min || r.length > max) throw new Error(`${name}: ${min} to ${max} rows`);
  return r.map((x, i) => [chk(x && x[0], 'left', `${name} row ${i + 1} left`, true), chk(x && x[1], 'right', `${name} row ${i + 1} right`, true)]);
}

function normalise(p) {
  if (!LANGS.includes(p && p.lang)) throw new Error('unknown lang');
  const c = p.cover || {}, w = p.why || {}, e = p.end || {};
  if (!validPhoto(c.photo)) throw new Error('cover photo invalid');
  if (!Array.isArray(p.places) || p.places.length !== 3) throw new Error('exactly 3 places');
  const places = p.places.map((x, i) => {
    if (!validPhoto(x && x.photo)) throw new Error(`place ${i + 1} photo invalid`);
    return { photo: x.photo, name: chk(x.name, 'name', `place ${i + 1} name`, true), badge: chk(x.badge, 'badge', `place ${i + 1} badge`), title: chk(x.title, 'title', `place ${i + 1} title`, true), text: chk(x.text, 'text', `place ${i + 1} text`, true) };
  });
  return {
    lang: p.lang, aiNote: p.aiNote !== false,
    cover: { photo: c.photo, badge: chk(c.badge, 'badge', 'cover badge', true), title: chk(c.title, 'name', 'cover title', true), hook: chk(c.hook, 'hook', 'cover hook') },
    why: { badge: chk(w.badge, 'badge', 'why badge', true), title: chk(w.title, 'title', 'why title', true), rows: rowsOf(w.rows, 'why', 2, 4) },
    places,
    practical: rowsOf(p.practical, 'practical', 2, 3),
    end: { kicker: chk(e.kicker, 'kicker', 'end kicker'), title: chk(e.title, 'title', 'end title', true), line: chk(e.line, 'line', 'end line', true) },
  };
}

function slideHtml(data, n, size) {
  const p = normalise(data);
  const { u, frame, rows, blue } = kit(p.lang, size, p.aiNote);
  const photo = (img, badge, title, sub) => frame(`<div class="lo">${badge ? `<span class="badge">${esc(badge)}</span>` : ''}<div class="g" style="font-size:${u(tsize(title, 96))}px;line-height:1.25;margin-top:${u(18)}px">${esc(title)}</div>${sub ? `<p style="margin-top:${u(14)}px;font-size:${u(40)}px">${esc(sub)}</p>` : ''}</div>`, img);
  const about = (x, extra = '') => blue({ badge: x.badge || x.name, title: x.title }, `<p>${esc(x.text)}</p>${extra}`);
  if (n === 1) return photo(p.cover.photo, p.cover.badge, p.cover.title, p.cover.hook);
  if (n === 2) return blue(p.why, rows(p.why.rows));
  if (n === 3 || n === 5 || n === 7) { const x = p.places[(n - 3) / 2]; return photo(x.photo, '', x.name); }
  if (n === 4 || n === 6) return about(p.places[(n - 4) / 2]);
  if (n === 8) return about(p.places[2], `<div style="margin-top:${u(24)}px">${rows(p.practical)}</div>`);
  if (n === 9) return frame(`<div class="mid">${p.end.kicker ? `<div style="font-size:${u(44)}px;opacity:.85">${esc(p.end.kicker)}</div>` : ''}<div class="g" style="font-size:${u(tsize(p.end.title, 84))}px;line-height:1.3">${esc(p.end.title)}</div><div class="ln"></div><p>${esc(p.end.line)}</p></div>`);
  throw new Error('slide 1 to 9');
}

async function renderThu(data, size) {
  const out = [];
  for (let n = 1; n <= 9; n++) out.push(await renderToJpeg(slideHtml(data, n, size), size));
  return out;
}

module.exports = { slideHtml, renderThu, normalise, LIMITS: L };
