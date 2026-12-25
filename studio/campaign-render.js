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
  const fz = Math.round((title.length > 22 ? 72 : title.length > 14 ? 86 : 96) * k);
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

module.exports = { photoSlideHtml, renderPhotoSlide, BAND, GOLD };
