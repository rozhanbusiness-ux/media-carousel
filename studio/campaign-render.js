// ============================================================
//  studio/campaign-render.js — the fixed campaign template (client
//  decision 2026-12-24, identity of EVERY campaign): photo on top,
//  navy band #0a1838 with a 4 px gold line, logo top centre, the
//  headline in metallic gold, a short white line, "find your next YOU",
//  "KI-generiertes Bild" bottom left. Used for feast posts, the
//  greeting post and the cover of the campaign offer carousel.
//  The existing post templates are not touched.
// ============================================================

const { renderToJpeg } = require('./browser');
const { fontCss, LOGO, SLOGAN_HTML, SLOGAN_CSS, esc, SIZES } = require('./render');

const GOLD = 'linear-gradient(120deg,#7a5a14 0%,#d9b44a 18%,#fff1b8 32%,#c99a2e 48%,#8c6a1c 62%,#f3d77a 80%,#a87f22 100%)';
const HEIGHT = { story: 1920, portrait: 1350, square: 1080 };
// Band height per size: about a third of the slide (portrait 430 px approved).
const BAND = { story: 720, portrait: 480, square: 470 };
const TEXT_BOTTOM = { story: 300, portrait: 215, square: 205 };
// Text scale per size (client 2026-12-25: never crowded, all languages): the story is taller, so bigger text.
const SCALE = { story: 1.22, portrait: 1, square: 0.94 };
const LANGS = ['de', 'ar', 'ckb'];
const validPhoto = (p) => /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(p || '');
const validPos = (p) => /^\d{1,3}% \d{1,3}%$/.test(p || '');

/** HTML of one campaign photo slide. `p` = { lang, photo, title, sub, photoPosition, darkTop, aiNote }. */
function photoSlideHtml(p, size) {
  if (!SIZES.includes(size)) throw new Error('unknown size');
  if (!LANGS.includes(p.lang)) throw new Error('unknown lang');
  if (!validPhoto(p.photo)) throw new Error('invalid photo');
  const rtl = p.lang !== 'de';
  const b = BAND[size];
  const title = String(p.title || '');
  const k = SCALE[size];
  const fz = Math.round((title.length > 50 ? 48 : title.length > 34 ? 54 : title.length > 22 ? 66 : title.length > 14 ? 86 : 96) * k);
  const sub = String(p.sub || '');
  const sz = Math.round((sub.length > 30 ? 32 : 36) * k);
  const latin = p.lang === 'de' ? "font-family:'Plus Jakarta Sans',sans-serif;" : '';
  const css = `${fontCss()}${SLOGAN_CSS}*{box-sizing:border-box;margin:0}body{width:1080px;height:${HEIGHT[size]}px;overflow:hidden;--u:${SCALE[size]}px}
.s{position:relative;width:1080px;height:${HEIGHT[size]}px;color:#fff;font-family:"IBM Plex Sans Arabic",sans-serif;overflow:hidden;background:#0a1838;text-align:center}
.bg{position:absolute;left:0;right:0;top:0;bottom:${b}px;background-size:cover;background-position:${validPos(p.photoPosition) ? p.photoPosition : 'center'}}
.fade{position:absolute;left:0;right:0;bottom:${b}px;height:220px;background:linear-gradient(to bottom,transparent,#0a1838)}
.top{position:absolute;left:0;right:0;top:0;height:300px;background:linear-gradient(to bottom,rgba(6,12,30,.92),rgba(6,12,30,.6) 50%,transparent)}
.band{position:absolute;left:0;right:0;bottom:0;height:${b}px;background:#0a1838;border-top:4px solid #C9A227}
.logo{position:absolute;top:70px;left:50%;transform:translateX(-50%);width:200px;z-index:3}
.g{background:${GOLD};-webkit-background-clip:text;background-clip:text;color:transparent;font-weight:700;line-height:1.35}
.t{position:absolute;left:90px;right:90px;bottom:${TEXT_BOTTOM[size]}px;z-index:3}
.ft{position:absolute;left:0;right:0;bottom:62px;z-index:3}
.ai{position:absolute;z-index:5;left:60px;bottom:22px;font:400 16px "Plus Jakarta Sans",sans-serif;color:rgba(255,255,255,.55)}`;
  return `<!DOCTYPE html><html lang="${p.lang}"><meta charset="utf-8"><style>${css}</style>`
    + `<div class="s" dir="${rtl ? 'rtl' : 'ltr'}"><div class="bg" style="background-image:url(${p.photo})"></div><div class="fade"></div>`
    + (p.darkTop ? '<div class="top"></div>' : '')
    + `<div class="band"></div><img class="logo" src="${LOGO}">`
    + `<div class="t"><div class="g" style="${latin}font-size:${fz}px">${esc(title)}</div>`
    + (sub ? `<div style="${latin}font-size:${sz}px;line-height:1.45;opacity:.92;margin-top:${Math.round(30 * k)}px">${esc(sub)}</div>` : '')
    + `</div><div class="ft">${SLOGAN_HTML}</div>`
    + (p.aiNote === false ? '' : '<div class="ai" dir="ltr">KI-generiertes Bild</div>')
    + '</div></html>';
}

const renderPhotoSlide = (p, size) => renderToJpeg(photoSlideHtml(p, size), size);

// ---------------- offer slide (navy, one offer, approved 2026-12-24) ----------------
const NAVY_BG = 'radial-gradient(110% 80% at 50% 40%,#0F2359,#0a1838 60%,#060f24)';
const TRIP = { ar: ['ذهاب وعودة', 'ذهاب فقط'], ckb: ['چوون و هاتن', 'تنێ چوون'], de: ['Hin- und Rückflug', 'Nur Hinflug'] };
const PRICE_NOTE = 'Preise pro Person, freibleibend, Verfügbarkeit vorbehalten.';
const PLANE = 'M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z';
const GRAD_DEF = '<defs><linearGradient id="mg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8c6a1c"/><stop offset=".35" stop-color="#fff1b8"/><stop offset=".6" stop-color="#c99a2e"/><stop offset="1" stop-color="#f3d77a"/></linearGradient></defs>';
const plane = (x, y, rot) => `<g transform="translate(${x} ${y}) rotate(${rot}) translate(-14 -14) scale(1.17)"><path fill="url(#mg)" d="${PLANE}"/></g>`;
// Round trip = dashed oval with two opposite planes; one way = arc with one plane. Planes fly
// from the departure city (start side of the reading direction) to the destination.
function routeSvg(back, ltr) {
  const f = ltr ? -1 : 1;
  const dots = (y) => `<circle cx="248" cy="${y}" r="4" fill="#e3c268"/><circle cx="12" cy="${y}" r="4" fill="#e3c268"/>`;
  return back
    ? `<svg width="440" height="220" viewBox="0 0 260 130" style="overflow:visible">${GRAD_DEF}<ellipse cx="130" cy="65" rx="118" ry="50" fill="none" stroke="#e3c268" stroke-opacity=".85" stroke-width="1.6" stroke-dasharray="6 7"/>${plane(130, 15, -90 * f)}${plane(130, 115, 90 * f)}${dots(65)}</svg>`
    : `<svg width="440" height="120" viewBox="0 0 260 70" style="overflow:visible">${GRAD_DEF}<path d="M12 60 Q130 -18 248 60" fill="none" stroke="#e3c268" stroke-opacity=".85" stroke-width="1.6" stroke-dasharray="6 7"/>${plane(130, 21, -90 * f)}${dots(60)}</svg>`;
}
const DATE_RE = /^\d{2}\/\d{2}$/;
const mg = (html) => `<span style="background:${GOLD};-webkit-background-clip:text;background-clip:text;color:transparent">${html}</span>`;

/** One navy offer slide. `o` = { lang, slogan, from, to, go 'DD/MM', back 'DD/MM' or '', price number }. */
function offerSlideHtml(o, size) {
  if (!SIZES.includes(size)) throw new Error('unknown size');
  if (!LANGS.includes(o.lang)) throw new Error('unknown lang');
  if (!DATE_RE.test(o.go || '') || (o.back && !DATE_RE.test(o.back))) throw new Error('bad date');
  const n = Number(o.price);
  if (!Number.isFinite(n) || n <= 0 || n >= 100000) throw new Error('invalid price');
  const k = SCALE[size];
  const ltr = o.lang === 'de';
  const cf = ltr ? "font-family:'Plus Jakarta Sans',sans-serif;" : '';
  const price = (Number.isInteger(n) ? String(n) : n.toFixed(2).replace('.', ','));
  const sl = String(o.slogan || '');
  const city = (t) => `<span style="${cf}font-size:${Math.round((ltr ? 40 : 50) * Math.min(1, 9 / Math.max(9, String(t).length)) * k)}px;font-weight:700;width:270px;text-align:center;line-height:1.3">${esc(t)}</span>`;
  const css = `${fontCss()}${SLOGAN_CSS}*{box-sizing:border-box;margin:0}body{width:1080px;height:${HEIGHT[size]}px;overflow:hidden;--u:${k}px}
.s{position:relative;width:1080px;height:${HEIGHT[size]}px;color:#fff;font-family:"IBM Plex Sans Arabic",sans-serif;overflow:hidden;background:${NAVY_BG};text-align:center;display:flex;flex-direction:column;align-items:center}
.top{position:absolute;top:0;left:0;right:0;height:6px;background:#C9A227}
.logo{width:200px;margin-top:70px}
.sl{margin-top:${Math.round(48 * k)}px;font-size:${Math.round((sl.length > 20 ? 40 : 46) * k)}px;font-weight:700;line-height:1.4}
.rule{width:120px;height:3px;background:#C9A227;margin-top:18px}
.mid{flex:1;display:flex;flex-direction:column;justify-content:center;width:100%;padding:0 50px}
.ft{padding-bottom:62px}`;
  return `<!DOCTYPE html><html lang="${o.lang}"><meta charset="utf-8"><style>${css}</style>`
    + `<div class="s" dir="${ltr ? 'ltr' : 'rtl'}"><div class="top"></div><img class="logo" src="${LOGO}">`
    + `<div class="sl" style="${cf}">${mg(esc(sl))}</div><div class="rule"></div>`
    + `<div class="mid"><div dir="ltr" style="font:600 ${Math.round(48 * k)}px 'Plus Jakarta Sans',sans-serif;letter-spacing:3px">${mg(esc(o.back ? o.go + ' – ' + o.back : o.go))}</div>`
    + `<div style="display:flex;align-items:center;justify-content:center;margin-top:${Math.round(24 * k)}px">${city(o.from)}${routeSvg(!!o.back, ltr)}${city(o.to)}</div>`
    + `<div dir="ltr" style="font:700 ${Math.round(130 * k)}px 'Plus Jakarta Sans',sans-serif;margin-top:${Math.round(50 * k)}px;line-height:1.1">${mg('ab ' + esc(price) + ' €')}</div>`
    + `<div style="${cf}font-size:${Math.round(32 * k)}px;opacity:.85;margin-top:${Math.round(10 * k)}px">${esc(TRIP[o.lang][o.back ? 0 : 1])}</div>`
    + `<div dir="ltr" style="font:400 ${Math.round(20 * k)}px 'Plus Jakarta Sans',sans-serif;opacity:.7;margin-top:${Math.round(18 * k)}px">${PRICE_NOTE}</div></div>`
    + `<div class="ft">${SLOGAN_HTML}</div></div></html>`;
}
const renderOfferSlide = (o, size) => renderToJpeg(offerSlideHtml(o, size), size);

// ---------------- closing slide (approved 2026-12-24) ----------------
// The existing brand end slide of flight-simple (slide 3), read at render time; the template file
// is NOT changed. Differences for campaigns: the offer navy background, WhatsApp number 46 instead
// of 72 units, an e-mail line, no end-note sentence.
const fs = require('fs');
const path = require('path');
const EMAIL = 'info@media-travels.com';
const waNumber = () => { const n = (process.env.STUDIO_WHATSAPP || '').trim(); return /^\+?[0-9 ]{6,20}$/.test(n) ? n : ''; };
function closingSlideHtml(lang, size) {
  if (!SIZES.includes(size)) throw new Error('unknown size');
  if (!LANGS.includes(lang)) throw new Error('unknown lang');
  const tpl = fs.readFileSync(path.join(__dirname, 'templates', 'flight-simple.html'), 'utf8');
  const values = { lang, dir: lang === 'de' ? 'ltr' : 'rtl', size, slide: 3, logo: LOGO, waNumber: waNumber(), kind: 'flight' };
  let html = tpl.replace(/\{\{(\w+)\}\}/g, (_, key) => (key === 'fontCss' || key === 'photo' ? `{{${key}}}` : esc(values[key] == null ? '' : values[key])));
  const fixes = [
    ['radial-gradient(90% 60% at 50% 42%, #14213f 0%, #0a1328 50%, #05080f 100%)', NAVY_BG],
    ['font-size: calc(72 * var(--u)); direction', 'font-size: calc(46 * var(--u)); direction'],
    ['<small>{{endNote}}</small>'.replace('{{endNote}}', ''), ''],
    [`${esc(values.waNumber)}</span></div></div>`, `${esc(values.waNumber)}</span></div><div class="ewa" style="margin-top:40px"><small>E-MAIL</small><span class="foil" style="font-size:calc(40 * var(--u))">${EMAIL}</span></div></div>`],
  ];
  for (const [a, b] of fixes) {
    if (!html.includes(a)) throw new Error('closing slide: template changed, review campaign-render.js');
    html = html.replace(a, b);
  }
  return html.replace('<link rel="stylesheet" href="{{fontCss}}" />', `<style>${fontCss()}${SLOGAN_CSS}</style>`)
    .replace(/%%PRICE%%|%%SLOGAN%%|%%COVERLINES%%/g, '').replace(/\{\{photo\}\}/g, '')
    .replace('<style>', '<style>img[src=""]{visibility:hidden!important}');
}
const renderClosingSlide = (lang, size) => renderToJpeg(require('./closing').closingHtml(lang, size), size); // the one closing slide (client 2026-12-26)

module.exports = { photoSlideHtml, renderPhotoSlide, offerSlideHtml, renderOfferSlide, closingSlideHtml, renderClosingSlide, BAND, GOLD };
