'use strict';
// The ONE closing slide of every studio post (client approved 2026-12-26): the brand end slide
// (blue, gold corners, logo, "find your next YOU") with WhatsApp prominent, then e-mail and website.
// Built on the campaign closing slide so the look stays identical.
const { closingSlideHtml } = require('./campaign-render');

const EMAIL = 'info@media-travels.com';
const waNumber = () => { const n = (process.env.STUDIO_WHATSAPP || '').trim(); return /^\+?[0-9 ]{6,20}$/.test(n) ? n : ''; };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const CSS = '.ewa{display:none!important}.eft>b{display:none!important}.eft{bottom:calc(130*var(--u))!important}.story .eft{bottom:230px!important}'
  + '.ct{direction:ltr}.ct .n{font-family:"DM Serif Display",serif!important;font-size:calc(52*var(--u));color:#fff1b8}'
  + '.ct .l{font:600 calc(17*var(--u))/1 "Plus Jakarta Sans",sans-serif;letter-spacing:.5em;color:#c9a227;margin-bottom:calc(12*var(--u))}'
  + '.ct .r{width:calc(90*var(--u));height:1px;background:#c9a227;margin:calc(30*var(--u)) auto}'
  + '.ct .s{font:500 calc(24*var(--u))/1.9 "Plus Jakarta Sans",sans-serif;letter-spacing:.12em;color:rgba(255,241,184,.85)}'
  + '.ct .w{letter-spacing:.42em;color:#c9a227}'
  + '.story .ct .n{font-size:58px}.story .ct .s{font-size:28px}.story .ct .l{font-size:20px}';

function closingHtml(lang, size) {
  const wa = waNumber();
  const block = `<div class="ct">${wa ? `<div class="l">WHATSAPP</div><div class="n">${esc(wa)}</div><div class="r"></div>` : ''}<div class="s">${EMAIL}</div><div class="s w">MEDIA-TRAVELS.COM</div></div>`;
  const html = closingSlideHtml(lang, size);
  if (!html.includes('<div class="eft">') || !html.includes('</head>')) throw new Error('closing slide: template changed, review closing.js');
  return html.replace('<div class="eft">', '<div class="eft">' + block).replace('</head>', `<style>${CSS}</style></head>`);
}

module.exports = { closingHtml };
