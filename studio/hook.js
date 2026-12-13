// ============================================================
//  studio/hook.js — the cover hook of a bundle post, written by
//  Gemini for each post (client 2026-12-13: no fixed sentences, no
//  tables per occasion or destination; the AI writes a creative hook,
//  the client can edit it). No price stamp on the cover.
// ============================================================

const config = require('../config');
// A stronger model than the caption model: one short call per post, quality matters more here.
const HOOK_MODEL = 'gemini-3.5-flash';

const LANGS = ['de', 'ar', 'ckb'];
const MAX_LEN = 34;
const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
// False urgency and empty clichés are never allowed (UWG; client: honest marketing).
const FORBIDDEN = /letzte[rn]? (plätze|sitze|chance)|nur heute|nur noch|ausverkauft|last (seats|chance)|only today|آخر (مقعد|فرصة)|اليوم فقط|!{2,}/i;

function buildHookPrompt(draft) {
  const offers = draft.offers || [];
  const pkg = draft.bundleKind === 'package';
  const routes = offers.map((o) => (pkg ? `${o.hotel || ''} in ${o.to.name}` : `${o.from ? o.from.name : '?'} -> ${o.to.name}`)).join('; ');
  const cheapest = Math.min(...offers.map((o) => o.price));
  const month = draft.month ? MONTHS_EN[Number(draft.month.slice(5)) - 1] : MONTHS_EN[new Date().getMonth()];
  return [
    'You are the best social media copywriter of a travel agency in Halle, Germany. Most followers are Kurdish (Badini) and Arab expats in Germany who fly home to visit family, plus Germans looking for holidays.',
    `Write the HOOK for the cover of an Instagram/WhatsApp story post: the big headline that makes people stop scrolling in the first second. Post: ${pkg ? 'package holidays' : 'flight offers'}; routes: ${routes}; cheapest price ${cheapest} EUR per person; travel month: ${month}.`,
    `Year: ${draft.month ? draft.month.slice(0, 4) : new Date().getFullYear()}. Occasions you may use, ONLY if they really fall in the travel month: Christmas holidays and New Year (December, early January), Newroz on 21 March (very important for Kurds), Easter holidays (March/April), Ramadan, Eid al-Fitr and Eid al-Adha (their dates move every year: mention them only if you are certain they fall in this month of this year), German summer school holidays (July, August), autumn holidays (October). Otherwise use the season or the place itself.`,
    'Be creative and specific to THIS post. First think of three very different ideas (emotion such as family, home, longing; curiosity; a vivid image of the place; a clear benefit), then give only the strongest one. Vary the style; do not always write a question; do not just repeat the destination name.',
    `Rules: at most ${MAX_LEN} characters per language; no price and no numbers (the price is printed below the hook); no airline names; no emojis; no hashtags; no false urgency or scarcity (never "last seats", "only today", "almost sold out"); no clichés like "Traumurlaub", "Jetzt buchen", "Don't miss"; everything must be true for these offers.`,
    'Languages: "de" natural, modern German; "ar" simple Modern Standard Arabic; "ckb" Badini Kurdish (Duhok dialect, Kurmanji) in Arabic script, e.g. "وەلات" (homeland), "خێزان" (family), "بۆ" (to); never Sorani words; if unsure, keep the Badini short and simple. Each language its own natural wording, not a literal translation.',
    'Answer ONLY with JSON: {"de": "...", "ar": "...", "ckb": "..."}',
  ].join('\n');
}

const clean = (s) => String(s || '').replace(/[\r\n]+/g, ' ').replace(/[#*"<>]/g, '').trim().slice(0, MAX_LEN + 6);

/** { de, ar, ckb } hooks, or null when the model is unavailable or the answer breaks the rules. */
async function writeHooks(draft, fetchImpl = fetch) {
  if (!config.GEMINI_API_KEY || !(draft.offers || []).length) return null;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${HOOK_MODEL}:generateContent`;
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': config.GEMINI_API_KEY },
      body: JSON.stringify({ contents: [{ parts: [{ text: buildHookPrompt(draft) }] }], generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 2048, thinkingConfig: { thinkingLevel: 'low' } } }),
      signal: AbortSignal.timeout(30000),
    });
    require('./ai-status').report(res.status);
    if (!res.ok) { console.error('studio hook: HTTP', res.status); return null; }
    const json = await res.json();
    const text = (json?.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
    const data = JSON.parse(text.replace(/```json|```/g, '').trim());
    const hooks = {};
    for (const l of LANGS) {
      const h = clean(data[l]);
      if (h && !FORBIDDEN.test(h) && !/\d/.test(h)) hooks[l] = h;
    }
    return Object.keys(hooks).length ? hooks : null;
  } catch (err) {
    console.error('studio hook:', err.message);
    return null;
  }
}

/** Hooks typed by the client: trimmed plain text, at most MAX_LEN + 6 characters each. */
function cleanHooks(value) {
  const hooks = {};
  for (const l of LANGS) if (value && typeof value[l] === 'string' && clean(value[l])) hooks[l] = clean(value[l]);
  return hooks;
}

module.exports = { writeHooks, cleanHooks, buildHookPrompt, FORBIDDEN, MAX_LEN };
