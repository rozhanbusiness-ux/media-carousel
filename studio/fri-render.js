// ============================================================
//  studio/fri-render.js - the fixed Friday package template (client
//  2026-12-23, Madeira test): 2 slides, no hotel photos.
//   1 photo of the destination (one of Thursday's images, not the cover)
//     with a strong hook that names the MONTH
//   2 blue offer table: 1-4 offers, one row each: hotel (stars + name),
//     departure airport, nights, board, price "ab"; the fixed notice
//     "Preise pro Person, freibleibend, Verfuegbarkeit vorbehalten." and WhatsApp.
//  Offer data comes ONLY from the client (partner portal). Nothing is cut silently.
// ============================================================
const { renderToJpeg } = require('./browser');
const { esc } = require('./render');
const { kit, tsize, LANGS, validPhoto } = require('./qa-render');

const L = { badge: 24, hook: 70, title: 60, hotel: 40, airport: 24, board: 24, line: 80 };
// The legal notice is fixed text per language (never written by the AI).
const NOTICE = {
  de: 'Preise pro Person, freibleibend, Verfügbarkeit vorbehalten.',
  ar: 'الأسعار للشخص الواحد، غير ملزمة، وحسب التوفر.',
  ckb: 'نرخ بۆ هەر کەسەکێ نە، نە یێن نەگۆڕن، و ل دیڤ هەبوونا جهان.', // Badini, client-corrected 2026-12-26 (price = نرخ); native check pending
};
const FROM = { de: 'ab', ar: 'ابتداءً من', ckb: 'ژ' };
const NIGHTS = { de: 'Nächte', ar: 'ليالٍ', ckb: 'شەڤ' };
function chk(v, key, name, req) {
  const s = String(v == null ? '' : v).trim();
  if (req && !s) throw new Error(`${name} missing`);
  if (s.length > L[key]) throw new Error(`${name} too long (max ${L[key]})`);
  return s;
}

function normalise(p) {
  if (!LANGS.includes(p && p.lang)) throw new Error('unknown lang');
  if (!validPhoto(p.photo)) throw new Error('invalid photo');
  const o = p.offers;
  if (!Array.isArray(o) || o.length < 1 || o.length > 4) throw new Error('1 to 4 offers');
  const offers = o.map((x, i) => {
    const n = `offer ${i + 1}`;
    const stars = Number(x && x.stars), nights = Number(x && x.nights), price = Number(x && x.price);
    if (!Number.isInteger(stars) || stars < 1 || stars > 5) throw new Error(`${n} stars 1-5`);
    if (!Number.isInteger(nights) || nights < 1 || nights > 30) throw new Error(`${n} nights 1-30`);
    if (!Number.isInteger(price) || price < 50 || price > 20000) throw new Error(`${n} price (whole euros)`);
    return { hotel: chk(x.hotel, 'hotel', `${n} hotel`, true), stars, airport: chk(x.airport, 'airport', `${n} airport`, true), nights, board: chk(x.board, 'board', `${n} board`, true), price };
  });
  return {
    lang: p.lang, photo: p.photo, aiNote: p.aiNote !== false,
    hook: { badge: chk(p.hook && p.hook.badge, 'badge', 'hook badge', true), title: chk(p.hook && p.hook.title, 'hook', 'hook title', true) },
    table: { badge: chk(p.table && p.table.badge, 'badge', 'table badge', true), title: chk(p.table && p.table.title, 'title', 'table title', true) },
    offers, line: chk(p.line, 'line', 'line', true),
  };
}

function slideHtml(data, n, size) {
  const p = normalise(data);
  const { u, frame, blue } = kit(p.lang, size, p.aiNote);
  if (n === 1) return frame(`<div class="lo"><span class="badge">${esc(p.hook.badge)}</span><div class="g" style="font-size:${u(tsize(p.hook.title, 90))}px;line-height:1.25;margin-top:${u(18)}px">${esc(p.hook.title)}</div></div>`, p.photo);
  if (n === 2) {
    const fs = (p.offers.length > 3 ? 0.88 : 1) * (size === 'story' ? 0.8 : 1);
    // One grid for all offers: the info column and the price column line up in every row and language.
    const grid = `display:grid;grid-template-columns:1fr auto;column-gap:0;align-items:stretch;text-align:start`;
    const cell = `padding:${u(22 * fs)}px 0;border-bottom:1px solid rgba(230,194,90,.35)`;
    const row = (o, i) => { const last = i === p.offers.length - 1 ? ';border-bottom:0' : '';
      return `<div style="${cell}${last}"><div style="font-weight:700;font-size:${u(36 * fs)}px"><span style="color:#E6C25A">${'★'.repeat(o.stars)}</span> <bdi>${esc(o.hotel)}</bdi></div><div style="font-size:${u(28 * fs)}px;opacity:.8;margin-top:${u(6)}px"><bdi>${esc(o.airport)}</bdi> · ${o.nights} ${NIGHTS[p.lang]} · <bdi>${esc(o.board)}</bdi></div></div>`
        + `<div style="${cell}${last};text-align:end;color:#E6C25A;font-weight:700;white-space:nowrap;padding-inline-start:${u(28)}px"><div style="font-size:${u(36 * fs)}px;line-height:inherit"><span style="font-size:${u(24 * fs)}px;font-weight:400;opacity:.85">${FROM[p.lang]}</span> <span dir="ltr">${o.price} €</span></div></div>`; };
    const list = `<div style="${grid}">${p.offers.map(row).join('')}</div>`;
    return blue(p.table, list + `<p style="font-size:${u(24)}px;opacity:.75;margin-top:${u(22)}px">${esc(NOTICE[p.lang])}</p><p style="margin-top:${u(10)}px">${esc(p.line)}</p>`);
  }
  throw new Error('slide 1 to 2');
}

async function renderFri(data, size) {
  return [await renderToJpeg(slideHtml(data, 1, size), size), await renderToJpeg(slideHtml(data, 2, size), size)];
}

module.exports = { slideHtml, renderFri, normalise, NOTICE, LIMITS: L };
