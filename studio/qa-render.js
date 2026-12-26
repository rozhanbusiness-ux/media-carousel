// ============================================================
//  studio/qa-render.js - the fixed Tuesday / Sunday template (approved
//  2026-12-23, "flight delayed" Sunday test): 4 slides.
//   1 photo + question (badge, gold headline)
//   2 blue answer (badge, headline, short intro, 2-4 rows)
//   3 blue "careful / what really matters" (badge, headline, 2-4 rows)
//   4 blue closing ("tomorrow" + headline + WhatsApp line)
//  Navy radial background, thin gold corner marks, logo top centre,
//  "find your next YOU" at the bottom. Text only from fields; every text
//  is escaped; length limits are enforced, nothing is cut silently.
// ============================================================
const { renderToJpeg } = require('./browser');
const { fontCss, LOGO, SLOGAN_HTML, SLOGAN_CSS, esc, SIZES } = require('./render');

const HEIGHT = { story: 1920, portrait: 1350, square: 1080 };
const SCALE = { story: 1.3, portrait: 1, square: 0.86 };
const LANGS = ['de', 'ar', 'ckb'];
const LIMITS = { badge: 24, title: 70, intro: 140, left: 48, right: 26, line: 80, kicker: 20 };
const validPhoto = (p) => /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(p || '');

function check(v, key, name, required) {
  const s = String(v == null ? '' : v).trim();
  if (required && !s) throw new Error(`${name} missing`);
  if (s.length > LIMITS[key]) throw new Error(`${name} too long (max ${LIMITS[key]})`);
  return s;
}
function rowsOf(rows, name) {
  if (!Array.isArray(rows) || rows.length < 2 || rows.length > 4) throw new Error(`${name}: 2 to 4 rows`);
  return rows.map((r, i) => [check(r && r[0], 'left', `${name} row ${i + 1} left`, true), check(r && r[1], 'right', `${name} row ${i + 1} right`, true)]);
}

/** Validate and normalise the post data. Throws with a clear message. */
function normalise(p) {
  if (!LANGS.includes(p && p.lang)) throw new Error('unknown lang');
  if (!validPhoto(p.photo)) throw new Error('invalid photo');
  const q = p.q || {}, a = p.a || {}, b = p.b || {}, e = p.end || {};
  return {
    lang: p.lang, photo: p.photo, aiNote: p.aiNote !== false,
    q: { badge: check(q.badge, 'badge', 'q.badge', true), title: check(q.title, 'title', 'q.title', true) },
    a: { badge: check(a.badge, 'badge', 'a.badge', true), title: check(a.title, 'title', 'a.title', true), intro: check(a.intro, 'intro', 'a.intro'), rows: rowsOf(a.rows, 'a') },
    b: { badge: check(b.badge, 'badge', 'b.badge', true), title: check(b.title, 'title', 'b.title', true), rows: rowsOf(b.rows, 'b') },
    end: { kicker: check(e.kicker, 'kicker', 'end.kicker'), title: check(e.title, 'title', 'end.title', true), line: check(e.line, 'line', 'end.line', true) },
  };
}

const tsize = (t, big) => (t.length > 50 ? big * 0.72 : t.length > 34 ? big * 0.84 : big);

/** Shared building blocks of the blue brand slides (also used by the Thursday template). */
function kit(lang, size, aiNote = true) {
  if (!SIZES.includes(size)) throw new Error('unknown size');
  const k = SCALE[size], H = HEIGHT[size];
  const rtl = lang !== 'de';
  const font = rtl ? '"IBM Plex Sans Arabic",sans-serif' : "'Plus Jakarta Sans',sans-serif";
  const u = (x) => Math.round(x * k);
  const css = `${fontCss()}${SLOGAN_CSS}*{box-sizing:border-box;margin:0}body{width:1080px;height:${H}px;overflow:hidden;--u:${k}px}
.s{position:relative;width:1080px;height:${H}px;background:radial-gradient(110% 80% at 50% 40%,#0F2359,#0a1838 60%,#060f24);color:#fff;text-align:center;font-family:${font};overflow:hidden}
.c{position:absolute;z-index:2;width:${u(70)}px;height:${u(70)}px;border:2px solid #C9A227}.c1{top:${u(50)}px;left:${u(50)}px;border-right:0;border-bottom:0}.c2{top:${u(50)}px;right:${u(50)}px;border-left:0;border-bottom:0}.c3{bottom:${u(50)}px;left:${u(50)}px;border-right:0;border-top:0}.c4{bottom:${u(50)}px;right:${u(50)}px;border-left:0;border-top:0}
.logo{position:absolute;z-index:2;top:${u(110)}px;left:50%;transform:translateX(-50%);width:${u(230)}px}
.bg{position:absolute;inset:0;background-size:cover;background-position:center}
.sh{position:absolute;inset:0;background:linear-gradient(to bottom,rgba(5,10,31,.6),rgba(5,10,31,0) 20%,rgba(5,10,31,0) 42%,rgba(5,10,31,.88) 64%,rgba(5,10,31,.98))}
.g{background:linear-gradient(135deg,#f7e7a8,#C9A227);-webkit-background-clip:text;background-clip:text;color:transparent;font-weight:700}
.ft{position:absolute;left:0;right:0;bottom:${u(85)}px;z-index:2}.ln{width:${u(120)}px;height:4px;background:#E6C25A;margin:${u(30)}px auto}
.lo{position:absolute;z-index:2;left:${u(110)}px;right:${u(110)}px;bottom:${u(250)}px}
.mid{position:absolute;z-index:2;left:${u(110)}px;right:${u(110)}px;top:50%;transform:translateY(-50%)}
.badge{display:inline-block;border:2px solid #E6C25A;color:#E6C25A;border-radius:50px;padding:${u(8)}px ${u(30)}px;font-size:${u(32)}px;font-weight:700}
p{font-size:${u(36)}px;line-height:1.55;opacity:.93}
.row{display:flex;justify-content:space-between;align-items:center;gap:${u(24)}px;border-bottom:1px solid rgba(230,194,90,.35);padding:${u(26)}px 0;font-size:${u(38)}px;text-align:start}.row:last-child{border:0}.row b{color:#E6C25A;font-weight:700;max-width:46%;text-align:end;flex-shrink:0}
.ai{position:absolute;z-index:3;left:${u(60)}px;bottom:${u(22)}px;font:${u(16)}px 'Plus Jakarta Sans',sans-serif;color:rgba(255,255,255,.55)}`;
  const frame = (body, img) => `<!DOCTYPE html><html lang="${lang}" dir="${rtl ? 'rtl' : 'ltr'}"><meta charset="utf-8"><style>${css}</style><div class="s"><i class="c c1"></i><i class="c c2"></i><i class="c c3"></i><i class="c c4"></i>${img ? `<div class="bg" style="background-image:url(${img})"></div><div class="sh"></div>` : ''}<img class="logo" src="${LOGO}">${body}<div class="ft">${SLOGAN_HTML}</div>${img && aiNote ? '<div class="ai" dir="ltr">KI-generiertes Bild</div>' : ''}</div>`;
  const rows = (r) => r.map(([l, v]) => `<div class="row"><span>${esc(l)}</span><b dir="auto">${esc(v)}</b></div>`).join('');
  const blue = (x, body) => frame(`<div class="mid"><span class="badge">${esc(x.badge)}</span><div class="g" style="font-size:${u(tsize(x.title, 76))}px;line-height:1.3;margin-top:${u(20)}px">${esc(x.title)}</div><div class="ln"></div>${body}</div>`);
  return { u, frame, rows, blue };
}

function slideHtml(data, n, size) {
  if (!SIZES.includes(size)) throw new Error('unknown size');
  const p = normalise(data);
  const { u, frame, rows, blue } = kit(p.lang, size, p.aiNote);
  if (n === 1) return frame(`<div class="lo"><span class="badge">${esc(p.q.badge)}</span><div class="g" style="font-size:${u(tsize(p.q.title, 84))}px;line-height:1.3;margin-top:${u(18)}px">${esc(p.q.title)}</div></div>`, p.photo);
  if (n === 2) return blue(p.a, (p.a.intro ? `<p style="margin-bottom:${u(14)}px">${esc(p.a.intro)}</p>` : '') + rows(p.a.rows));
  if (n === 3) return blue(p.b, rows(p.b.rows));
  if (n === 4) return frame(`<div class="mid">${p.end.kicker ? `<div style="font-size:${u(44)}px;opacity:.85">${esc(p.end.kicker)}</div>` : ''}<div class="g" style="font-size:${u(tsize(p.end.title, 84))}px;line-height:1.3">${esc(p.end.title)}</div><div class="ln"></div><p>${esc(p.end.line)}</p></div>`);
  throw new Error('slide 1 to 4');
}

async function renderQa(data, size) {
  const out = [];
  for (let n = 1; n <= 4; n++) out.push(await renderToJpeg(slideHtml(data, n, size), size));
  return out;
}

module.exports = { kit, tsize, HEIGHT, LANGS, validPhoto, slideHtml, renderQa, normalise, LIMITS };
