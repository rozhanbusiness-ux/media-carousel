// ============================================================
//  studio/sat-render.js - the fixed Saturday engagement post (approved
//  2026-12-23): ONE slide, two kinds.
//   guess:  one photo of the place (no names or signs on it), badge,
//           question "where is this?", line "answer in the comments,
//           answer tomorrow". The answer never goes on a second slide.
//   choice: "this or that" - two photos side by side, each with a short
//           label, and the question "which one?" (vote in the comments).
//  Same brand blocks as the other templates. Nothing is cut silently.
// ============================================================
const { renderToJpeg } = require('./browser');
const { esc } = require('./render');
const { kit, tsize, LANGS, validPhoto } = require('./qa-render');

const L = { badge: 24, title: 70, line: 90, label: 22 };
function chk(v, key, name, req) {
  const s = String(v == null ? '' : v).trim();
  if (req && !s) throw new Error(`${name} missing`);
  if (s.length > L[key]) throw new Error(`${name} too long (max ${L[key]})`);
  return s;
}

function normalise(p) {
  if (!LANGS.includes(p && p.lang)) throw new Error('unknown lang');
  if (!['guess', 'choice'].includes(p.kind)) throw new Error('kind must be guess or choice');
  const base = { lang: p.lang, kind: p.kind, aiNote: p.aiNote !== false, badge: chk(p.badge, 'badge', 'badge', true), title: chk(p.title, 'title', 'title', true), line: chk(p.line, 'line', 'line', true) };
  if (p.kind === 'guess') {
    if (!validPhoto(p.photo)) throw new Error('invalid photo');
    return { ...base, photo: p.photo };
  }
  if (!Array.isArray(p.options) || p.options.length !== 2) throw new Error('choice needs exactly 2 options');
  return { ...base, options: p.options.map((o, i) => {
    if (!validPhoto(o && o.photo)) throw new Error(`option ${i + 1} photo invalid`);
    return { photo: o.photo, label: chk(o.label, 'label', `option ${i + 1} label`, true) };
  }) };
}

function slideHtml(data, size) {
  const p = normalise(data);
  const { u, frame } = kit(p.lang, size, p.aiNote);
  const text = `<div class="lo"><span class="badge">${esc(p.badge)}</span><div class="g" style="font-size:${u(tsize(p.title, 88))}px;line-height:1.25;margin-top:${u(18)}px">${esc(p.title)}</div><p style="margin-top:${u(14)}px">${esc(p.line)}</p></div>`;
  if (p.kind === 'guess') return frame(text, p.photo);
  // Two photos side by side (left/right in swipe order, also for Arabic), a thin gold seam,
  // the label on each half, the shared dark fade at the bottom for the question.
  const half = (o, side) => `<div style="position:absolute;top:0;bottom:0;${side}:0;width:50%;background:url(${o.photo}) center/cover"></div>`;
  const lab = (o, side) => `<div style="position:absolute;z-index:2;top:${u(250)}px;${side}:0;width:50%;text-align:center"><span class="badge" style="background:rgba(5,10,31,.75);color:#fff;font-size:${u(38)}px">${esc(o.label)}</span></div>`;
  const photos = `<div style="position:absolute;inset:0">${half(p.options[0], 'left')}${half(p.options[1], 'right')}<div style="position:absolute;top:0;bottom:0;left:50%;width:4px;margin-left:-2px;background:#C9A227"></div></div><div class="sh"></div>`;
  const ai = p.aiNote ? '<div class="ai" dir="ltr">KI-generiertes Bild</div>' : '';
  return frame(photos + lab(p.options[0], 'left') + lab(p.options[1], 'right') + text + ai);
}

const renderSat = async (data, size) => [await renderToJpeg(slideHtml(data, size), size)];
module.exports = { slideHtml, renderSat, normalise, LIMITS: L };
