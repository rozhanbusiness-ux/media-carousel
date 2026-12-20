// ============================================================
//  studio/extract.js — read an offer from a supplier's screenshot or
//  PDF for the new studio app ("Foto oder PDF").
//  One Gemini call: the model names the offer TYPE and copies the
//  fields it can see. Everything is checked here in code: unknown
//  values are dropped (never guessed), and every field the model is
//  not sure about is listed in `unsure` so the page shows it yellow.
//  Nothing is created here: the client confirms the fields first
//  ("Stimmt das?") and the page then calls /manual or /manual-extra.
//  Types the studio can build today: flight, cruise (river), sea (sea cruise),
//  hotel (hotel without flight), package (hotel with flight = Pauschalreise), home.
//  Anything else comes back as type "other" (shown as not supported).
// ============================================================

const config = require('../config');
const { BOARD_KEYS, FEATURES } = require('./packages');

const MODEL = 'gemini-3.5-flash';
const TYPES = ['flight', 'cruise', 'sea', 'hotel', 'package', 'home'];
const MAX_OFFERS = 10;

const FIELDS = {
  flight: ['fromName', 'fromCode', 'toName', 'toCode', 'departureDate', 'returnDate', 'price'],
  cruise: ['ship', 'river', 'route', 'nights', 'startDate', 'board', 'price'],
  sea: ['ship', 'sea', 'route', 'nights', 'startDate', 'board', 'price'],
  hotel: ['hotel', 'city', 'country', 'stars', 'nights', 'board', 'price'],
  package: ['hotel', 'city', 'country', 'stars', 'nights', 'board', 'price'],
  home: ['home', 'place', 'country', 'persons', 'bedrooms', 'nights', 'features', 'priceNight', 'priceTotal'],
};

function buildPrompt(todayIso) {
  return [
    'You read travel offers for a travel agency from a screenshot or PDF of a supplier.',
    'First decide the TYPE of the offers in the document:',
    '- "flight": flight tickets (from a city/airport to a city/airport).',
    '- "cruise": RIVER cruises (a ship on a river, e.g. Rhein, Donau, Nil).',
    '- "sea": SEA / ocean cruises (a cruise ship on a sea, e.g. Mittelmeer, Nordsee, Karibik).',
    '- "hotel": hotel stays (a hotel with nights and board) WITHOUT flight.',
    '- "package": package holidays (Pauschalreise): a hotel stay WITH the flight included in the price.',
    '- "home": holiday homes / holiday flats / villas rented as a whole.',
    '- "other": anything else (cars, airport parking, notices, ...).',
    'Then copy every offer of that type (at most 10), with these fields:',
    '- flight: fromName, fromCode (IATA, 3 capital letters), toName, toCode, departureDate, returnDate, price',
    '- cruise: ship, river, route (e.g. "Köln – Amsterdam – Köln"), nights, startDate, board, price (per person)',
    '- sea: ship, sea (sea or region, e.g. "Mittelmeer"), route, nights, startDate, board, price (per person)',
    '- hotel and package: hotel (name), city, country, stars (0-6), nights, board, price (per person)',
    '- home: home (name), place, country, persons (max), bedrooms, nights, features, priceNight, priceTotal',
    'Rules:',
    `- Today is ${todayIso}. Dates are in the future; output YYYY-MM-DD. A date without a year: this year if not past, else next year.`,
    '- City and country names in GERMAN (Köln, not Cologne).',
    '- Prices: the number only (e.g. 189.99), no currency. If several prices, the lowest per person for flights/cruises.',
    `- board: one of ${Object.keys(BOARD_KEYS).join(', ')} or "".`,
    `- features: a list using only ${Object.keys(FEATURES).join(', ')}.`,
    '- NEVER guess. A value you cannot see: "" (or null for numbers). Never write airline names anywhere.',
    '- "unsure": the names of fields you filled but are not sure about (hard to read, ambiguous).',
    'Answer ONLY with JSON: {"type":"flight|cruise|sea|hotel|package|home|other","offers":[{"fields":{...},"unsure":["..."]}]}',
  ].join('\n');
}

const str = (v, max) => (typeof v === 'string' && v.trim() && v.length <= max && !/[<>{}]/.test(v) ? v.trim() : '');
const iso = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : '');
const int = (v, min, max) => { const n = Number(v); return Number.isInteger(n) && n >= min && n <= max ? n : null; };
const money = (v) => { const n = Number(String(v == null ? '' : v).replace(',', '.')); return n > 0 && n < 100000 ? Math.round(n * 100) / 100 : null; };

/** Model answer -> { type, offers: [{ fields, unsure }] }; pure, every value checked. */
function clean(answer) {
  const type = answer && TYPES.includes(answer.type) ? answer.type : 'other';
  if (type === 'other') return { type, offers: [] };
  const list = Array.isArray(answer.offers) ? answer.offers.slice(0, MAX_OFFERS) : [];
  const offers = list.map((o) => {
    const f = (o && o.fields) || {};
    let fields;
    if (type === 'flight') {
      const code = (v) => (typeof v === 'string' && /^[A-Z]{3}$/.test(v.trim()) ? v.trim() : '');
      fields = { fromName: str(f.fromName, 60), fromCode: code(f.fromCode), toName: str(f.toName, 60), toCode: code(f.toCode),
        departureDate: iso(f.departureDate), returnDate: iso(f.returnDate), price: money(f.price) };
      if (fields.returnDate && fields.departureDate && fields.returnDate < fields.departureDate) fields.returnDate = '';
    } else if (type === 'cruise' || type === 'sea') {
      const water = type === 'sea' ? 'sea' : 'river';
      fields = { ship: str(f.ship, 80), [water]: str(f[water], 60), route: str(f.route, 120), nights: int(f.nights, 1, 60),
        startDate: iso(f.startDate), board: Object.hasOwn(BOARD_KEYS, f.board) ? f.board : '', price: money(f.price) };
    } else if (type === 'hotel' || type === 'package') {
      fields = { hotel: str(f.hotel, 120), city: str(f.city, 60), country: str(f.country, 60), stars: int(f.stars, 0, 6), nights: int(f.nights, 1, 60),
        board: Object.hasOwn(BOARD_KEYS, f.board) ? f.board : '', price: money(f.price) };
    } else {
      const feats = Array.isArray(f.features) ? [...new Set(f.features.filter((x) => Object.hasOwn(FEATURES, x)))].slice(0, 6) : [];
      fields = { home: str(f.home, 80), place: str(f.place, 60), country: str(f.country, 60), persons: int(f.persons, 1, 40),
        bedrooms: int(f.bedrooms, 0, 20), nights: int(f.nights, 1, 60), features: feats, priceNight: money(f.priceNight), priceTotal: money(f.priceTotal) };
    }
    const names = FIELDS[type];
    const unsure = Array.isArray(o && o.unsure) ? [...new Set(o.unsure.filter((n) => names.includes(n)))] : [];
    return { fields, unsure };
  }).filter((o) => Object.values(o.fields).some((v) => (Array.isArray(v) ? v.length : v !== '' && v !== null)));
  return { type, offers };
}

/** Read one file (data URI of a JPEG/PNG/WebP image or a PDF). */
async function extractOffer(dataUri, fetchImpl = fetch, today = new Date()) {
  const m = /^data:(image\/(?:jpeg|png|webp)|application\/pdf);base64,([A-Za-z0-9+/=]+)$/.exec(dataUri || '');
  if (!m) throw new Error('Nur JPG, PNG, WebP oder PDF.');
  if (!config.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY fehlt.');
  const res = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': config.GEMINI_API_KEY },
    body: JSON.stringify({
      contents: [{ parts: [{ text: buildPrompt(today.toISOString().slice(0, 10)) }, { inlineData: { mimeType: m[1], data: m[2] } }] }],
      generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 8192, thinkingConfig: { thinkingLevel: 'low' } },
    }),
  });
  if (!res.ok) throw new Error(`Lesen fehlgeschlagen (${res.status}).`);
  const json = await res.json();
  const text = ((json.candidates || [])[0]?.content?.parts || []).map((p) => p.text || '').join('');
  let answer;
  try { answer = JSON.parse(text.replace(/```json|```/g, '').trim()); } catch { throw new Error('Die Antwort war unlesbar – bitte noch einmal versuchen.'); }
  return clean(answer);
}

module.exports = { extractOffer, clean, buildPrompt, FIELDS, TYPES };
