// ============================================================
//  studio/offers.js — live offers from specials.de (partner 993036)
//  Flight offer boxes + package top offers, parsed with strict
//  patterns. The provider HTML is untrusted: only plain values are
//  extracted and validated; no provider markup is ever rendered.
//  (Ported from the media-travels.com website, src/lib/offers/.)
// ============================================================

const PARTNER_ID = '993036';
const TOP_OFFERS_ENDPOINT = 'https://ibe.specials.de/';
const FLIGHT_BOX_BASE = 'https://api.specials.de/component/teaserFlights.html';
// One offer box per route, configured by Rozhan in the specials partner tools (date setting:
// "ohne Datum", otherwise boxes are often empty). `route` is what the box must return: a
// misconfigured box returns unrelated routes, which are dropped (see getFlightOffers).
const FLIGHT_BOXES = [
  { route: 'DUS-EBL', key: 'e8e7cf1b63e22aa4c9612b459eaa2c68' },
  { route: 'HAJ-EBL', key: 'e6b2c162eeb20f923740bbcf192a16eb' },
  { route: 'FRA-EBL', key: '5fbbe53dd88b336b361f11b5afb131ec' },
  { route: 'MUC-EBL', key: '37fc4ef27d12c7d59ba8540853f91a53' },
  { route: 'STR-EBL', key: '68247f0e6d8a5cc42969cd3542f17ff8' },
  { route: 'DUS-PMI', key: '7055812ff8fefdd0d85c5a2554d50de6' },
  { route: 'DUS-AYT', key: 'c7dedbd3150374df970ace74c2ed9a86' },
  { route: 'DUS-IST', key: 'ecd141163ae629bd021cc0c11ed1457f' },
  { route: 'DUS-LON', key: '8d0452e5babe17648c928a0ee04c9f98' },
  { route: 'DUS-DXB', key: 'a4f5c8b17cfc9a2b3e84f05b040dbe26' },
  { route: 'BER-BCN', key: '3062885b78edbf2980596f12b54e2e45' },
  { route: 'CGN-ROM', key: 'c99b2cc6ce07cdaaa8dcb36198a1beb3' },
  { route: 'HAJ-HER', key: 'd7049a28f0d4e0c60e6b2dc73bb5b475' },
  { route: 'HAM-ISU', key: 'c6ccd5e1a2e063d9f7b747a54c7f4b61' },
  { route: 'DUS-BGW', key: '6c6ead2d080b1c3383673b813c89741e' },
  { route: 'HAJ-PAR', key: '36724c7bcd6112f429ecfea7ba6e993c' },
  { route: 'BER-AMS', key: '57ee7b58cefafa420ab90dc277e7499e' },
  { route: 'DUS-TBS', key: '25d46f19e42ebac13436b0df4feb2a07' },
  { route: 'FRA-CAI', key: 'd84585f01f9065c153da4bfca092d2f7' },
  { route: 'FRA-BKK', key: 'b46010baf1f53416d4c63de91d81e17b' },
  { route: 'CGN-VIE', key: '853a4c597e0965b2bc44f04900ebcc34' },
  { route: 'MUC-LCA', key: '3be189cef24ff4725b80b2ab6834ff5e' },
  { route: 'FRA-ISU', key: '6ccb188fabd4d301fc5fcdcb39987295' },
  { route: 'BER-ISU', key: 'f8afc2ddbedeae3e3146c8a6bb56a84e' },
  { route: 'MUC-ISU', key: '775a781041511dd36a062b668b2c9e06' },
  { route: 'HAM-EBL', key: '0d537126b4a00477f2b5ddbcca852275' },
  { route: 'BER-BGW', key: '788df881d9d82d951a1ee1163f76f90b' },
  { route: 'STR-MAD', key: 'b1aa3971ad4e7e8a37b97b6116e9fda9' },
  { route: 'MUC-STO', key: 'b511e3f025662c39ff21904abe00cc34' }, // Stockholm (all airports)
  { route: 'FRA-OSL', key: 'a1e2aa05297b9f57c69bec500ce94da8' },
  { route: 'DUS-WAW', key: 'e912b5c64ec452dc9191cb81478e37e2' },
  { route: 'MUC-BGW', key: '3772d712efbe3bf035f2b4828a8e38c3' },
  { route: 'CGN-ATH', key: 'e6d88c2fbc92c8571dbd530ad3c301fc' },
  { route: 'FRA-BEY', key: '2d77d453241e806565108588b638eb4d' },
  { route: 'FRA-AMM', key: 'ca90e2d6363cfbd671846a59ac1214bb' },
  { route: 'DUS-AGA', key: 'f0661eaa41f4c8acb4f1316618994b65' },
];
// Package offer boxes, one per destination (specials partner tools, product Pauschalreise).
const PACKAGE_BOX_BASE = 'https://api.specials.de/component/teaserPackages.html';
const PACKAGE_BOXES = [
  { name: 'Mallorca', key: '62913817537b0f1151e87c45d826dad9' },
  { name: 'Hurghada', key: 'f200028aa4d93f1b7f84e6c9e27d09a9' },
  { name: 'Sharm el Sheikh', key: 'eda2f7a19e98902c6d4c32cda79cdb4b' },
  { name: 'Griechenland', key: '6c284942bfbe66bd6f28ef7781941eac' },
  { name: 'Kreta', key: '42c1567b4df2401b4edc5172579fdb88' },
  { name: 'Zypern', key: '4ed6f55e968b6d65d9adbc954490355d' },
  { name: 'Spanien', key: 'c956bf92d133af55f7313df7053c711c' },
  { name: 'Türkei', key: '01f0bcb46648dc9e3270677c5d176e08' },
  { name: 'Emirate', key: '12e0e2fe03cd683c5b0f8d68c570a1de' },
  { name: 'Portugal', key: '892b5dd5c29ce52fde62bb03c939e056' },
  { name: 'Kroatien', key: '772b24d0da5f81f02485a87aced19e46' },
  { name: 'Bulgarien', key: '23a4167018165766e643675763ec1a1f' },
  { name: 'Italien', key: '42271de45605f01fcfdc32de42482444' },
  { name: 'Rumänien', key: 'bacfe10e1e79ed445de64ccd066009d3' },
  { name: 'Albanien', key: '72ec531414bec30c3de3e2722fa3983e' },
  { name: 'Österreich', key: '10f3bada0c23d892986ca88f91ad4ef5' },
  { name: 'Schweiz', key: 'c46d88ba532ef1bfcba23e56a18ce2da' },
  { name: 'Frankreich', key: '1692036b541560dfb4e112826dcce21e' },
];
const MAX_OFFERS = 12;
const MAX_BYTES = 2000000;
const IMAGE_PREFIX = 'https://media.traffics-switch.de/service/imgdata?';

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'", nbsp: ' ', raquo: '»', euro: '€' };

/** Strip tags, decode the few entities the widgets use, collapse whitespace. */
function plainText(html) {
  return String(html || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#?\w+);/g, (m, name) => {
      if (ENTITIES[name]) return ENTITIES[name];
      const code = /^#(\d{1,6})$/.exec(name);
      return code ? String.fromCodePoint(Number(code[1])) : m;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

/** "1.234,56" or "283" -> number (EUR); null if not a sane price. */
function parseEuro(text) {
  const m = /(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d{1,2}))?/.exec(text);
  if (!m) return null;
  const value = Number(m[1].replace(/\./g, '') + '.' + (m[2] || '0'));
  return value > 0 && value < 100000 ? value : null;
}

const isText = (s, max) => typeof s === 'string' && s.length >= 1 && s.length <= max;
const isId = (s) => /^\d{1,12}$/.test(s);
const isIata = (s) => /^[A-Z]{3}$/.test(s);
const isIsoDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

/** Parse the offerListHtml of ibe.specials.de/?action=topoffer&rd_type=json. */
function parsePackageOffers(html) {
  const offers = [];
  for (const chunk of String(html).split('<div class="offer-item ').slice(1, MAX_OFFERS + 1)) {
    const attr = (name) => (new RegExp('data-' + name + '="(\\d*)"').exec(chunk) || [])[1] || '';
    const location = plainText((/<p[^>]*>([\s\S]*?)<\/p>/.exec(chunk) || [])[1])
      .split('»').map((s) => s.trim()).filter(Boolean);
    const category = (/class="category">([\s\S]*?)<\/div>/.exec(chunk) || [])[1] || '';
    const stars = (category.split('opacity')[0].match(/fa-sun/g) || []).length;
    const details = plainText((/class="descript"[^>]*>([\s\S]*?)<\/div>/.exec(chunk) || [])[1]);
    const price = parseEuro(plainText((/class="offer-item-price">([\s\S]*?)<\/button>/.exec(chunk) || [])[1])) || 0;
    const nights = (/(\d{1,2})\s*Nächte?/.exec(details) || [])[1];
    const imageRaw = (/data-src="([^"]+)"/.exec(chunk) || [])[1];
    const image = imageRaw ? imageRaw.replace(/&amp;/g, '&') : null;
    const offer = {
      kind: 'package',
      location,
      hotel: plainText((/<h5[^>]*>\s*<span>([\s\S]*?)<\/span>/.exec(chunk) || [])[1]),
      stars,
      details,
      nights: nights ? Number(nights) : null,
      price,
      cityId: attr('city-id'),
      regionId: attr('region-id'),
      giataId: attr('giata-id'),
      image: image && image.startsWith(IMAGE_PREFIX) && image.length <= 600 ? image : null,
    };
    const ok = location.length >= 1 && location.length <= 5 && location.every((l) => isText(l, 80))
      && isText(offer.hotel, 120) && stars <= 6 && details.length <= 200
      && price > 0 && isId(offer.cityId) && isId(offer.regionId) && isId(offer.giataId);
    if (ok) offers.push(offer);
  }
  return offers;
}

/** Parse the HTML of api.specials.de/component/teaserPackages.html?access=... (same offer shape as top offers). */
function parsePackageBox(html) {
  const offers = [];
  for (const chunk of String(html).split('<a class="teaser-small').slice(1, MAX_OFFERS + 1)) {
    const href = ((/href="\?([^"]*)"/.exec(chunk) || [])[1] || '').replace(/&amp;/g, '&');
    const q = new URLSearchParams(href);
    const lines = (/<p[^>]*>([\s\S]*?)<\/p>/.exec(chunk) || [])[1] || '';
    const parts = lines.split(/<br\s*\/?>/i).map(plainText).filter(Boolean);
    const location = (parts[0] || '').split(' - ').map((s) => s.trim()).filter(Boolean).reverse(); // country, region, city
    const details = parts.slice(1).join(', ');
    const category = (/class="category">([\s\S]*?)<\/div>/.exec(chunk) || [])[1] || '';
    const stars = (category.split('opacity')[0].match(/fa-star"/g) || []).length;
    const nights = (/(\d{1,2})\s*Nächte?/.exec(details) || [])[1];
    const imageRaw = (/background-image:\s*url\('([^']+)'\)/.exec(chunk) || [])[1];
    const image = imageRaw ? imageRaw.replace(/&amp;/g, '&') : null;
    const offer = {
      kind: 'package', location,
      hotel: plainText((/class="hotel-title">([\s\S]*?)<\/div>/.exec(chunk) || [])[1]),
      stars, details, nights: nights ? Number(nights) : null,
      price: parseEuro(plainText((/class="price">([\s\S]*?)<\/div>/.exec(chunk) || [])[1])) || 0,
      cityId: '', regionId: q.get('regionId') || '', giataId: q.get('giataId') || '',
      image: image && image.startsWith(IMAGE_PREFIX) && image.length <= 600 ? image : null,
    };
    const ok = location.length >= 1 && location.length <= 5 && location.every((l) => isText(l, 80))
      && isText(offer.hotel, 120) && stars <= 6 && details.length <= 200
      && offer.price > 0 && isId(offer.regionId) && isId(offer.giataId);
    if (ok) offers.push(offer);
  }
  return offers;
}

// Boxes added in the website's admin panel (client 2026-12-13: one list for site and studio, no
// code change per box). Read from the site's public JSON (keys and labels only), cached 10 minutes;
// on any error the built-in lists below are used alone.
const SITE_BOXES_URL = process.env.SITE_BOXES_URL || 'https://media-travels.com/api/offer-boxes';
const BOX_KEY = /^[a-f0-9]{32}$/;
const ROUTE = /^[A-Z]{3}-[A-Z]{3}$/;
let siteBoxes = { at: 0, flight: [], package: [] };
async function boxesFromSite() {
  if (Date.now() - siteBoxes.at < 10 * 60 * 1000) return siteBoxes;
  try {
    const res = await fetch(SITE_BOXES_URL, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    const list = (rows) => (Array.isArray(rows) ? rows : []).filter((b) => b && BOX_KEY.test(b.key) && typeof b.label === 'string');
    siteBoxes = {
      at: Date.now(),
      // A flight box label is "DUS-EBL" (or several routes); the first route filters the box.
      flight: list(data.flight).map((b) => ({ route: b.label.split(',')[0].trim(), key: b.key })).filter((b) => ROUTE.test(b.route)),
      package: list(data.package).map((b) => ({ name: b.label.slice(0, 60), key: b.key })),
    };
  } catch (err) {
    console.error('studio site boxes:', err.message);
    siteBoxes = { ...siteBoxes, at: Date.now() };
  }
  return siteBoxes;
}
const merge = (builtIn, extra) => [...builtIn, ...extra.filter((b) => !builtIn.some((x) => x.key === b.key))];

/** Live offers of all package boxes (cheapest first). */
async function getPackageBoxOffers() {
  const boxes = merge(PACKAGE_BOXES, (await boxesFromSite()).package);
  const pages = await Promise.all(boxes.map((b) => fetchText(PACKAGE_BOX_BASE + '?access=' + b.key)));
  return pages.flatMap((html) => (html ? parsePackageBox(html) : [])).sort((a, b) => a.price - b.price);
}

/** Parse the HTML of api.specials.de/component/teaserFlights.html?access=... */
function parseFlightOffers(html) {
  const offers = [];
  const anchors = String(html).matchAll(/<a href="\?([^"]*)"[^>]*class="[^"]*teaser-flights[^"]*">([\s\S]*?)<\/a>/g);
  for (const [, query, body] of anchors) {
    if (offers.length >= MAX_OFFERS) break;
    const params = new URLSearchParams(query.replace(/&amp;/g, '&'));
    const place = (cls) => plainText((new RegExp('class="' + cls + '">([\\s\\S]*?)</div>').exec(body) || [])[1])
      .replace(/\s*\([A-Z]{3}\)\s*$/, '');
    const offer = {
      kind: 'flight',
      from: { name: place('departure'), code: params.get('depapt1') || '' },
      to: { name: place('destination'), code: params.get('dstapt1') || '' },
      departureDate: params.get('depdate1') || '',
      returnDate: params.get('retdate1') || null,
      airline: (/aria-label="([^"]{1,80})"/.exec(body) || [])[1] || null,
      price: parseEuro(plainText((/class="price">([\s\S]*?)<\/span>/.exec(body) || [])[1])) || 0,
    };
    const ok = isText(offer.from.name, 80) && isIata(offer.from.code)
      && isText(offer.to.name, 80) && isIata(offer.to.code)
      && isIsoDate(offer.departureDate) && (offer.returnDate === null || isIsoDate(offer.returnDate))
      && offer.price > 0;
    if (ok) offers.push(offer);
  }
  return offers;
}

/** One offer per route (departure -> destination), the cheapest. */
function cheapestPerRoute(offers) {
  const best = new Map();
  for (const o of offers) {
    const route = o.from.code + '-' + o.to.code;
    const cur = best.get(route);
    if (!cur || o.price < cur.price) best.set(route, o);
  }
  return [...best.values()];
}

/** GET a provider URL with timeout and size limit; null on any failure. */
async function fetchText(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { accept: 'application/json, text/html' } });
    if (!res.ok) return null;
    const text = await res.text();
    return text.length <= MAX_BYTES ? text : null;
  } catch {
    return null;
  }
}

/** Live flight offers: cheapest per route over all offer boxes, future departures only. */
/** `month` ('YYYY-MM', optional): only departures in that month, cheapest date per route inside it. */
async function getFlightOffers(month = '') {
  const boxes = merge(FLIGHT_BOXES, (await boxesFromSite()).flight);
  const pages = await Promise.all(boxes.map((b) => fetchText(FLIGHT_BOX_BASE + '?access=' + b.key)));
  const today = new Date().toISOString().slice(0, 10);
  const all = pages.flatMap((html, i) => (html ? parseFlightOffers(html) : [])
    .filter((o) => o.from.code + '-' + o.to.code === boxes[i].route)); // only the box's own route
  return cheapestPerRoute(all.filter((o) => o.departureDate > today && (!month || o.departureDate.startsWith(month)))).sort((a, b) => a.price - b.price);
}

/** Live package top offers ('package' or 'lastminute'). */
async function getPackageOffers(kind = 'package') {
  const query = kind === 'lastminute' ? 'product=package&mask=lastminute' : 'product=package';
  const text = await fetchText(TOP_OFFERS_ENDPOINT + '?action=topoffer&rd_type=json&' + query + '&agent=' + PARTNER_ID);
  if (!text) return [];
  try {
    const html = ((JSON.parse(text) || {}).data || {}).offerListHtml;
    return typeof html === 'string' ? parsePackageOffers(html).map((o) => ({ ...o, kind })) : [];
  } catch {
    return [];
  }
}

module.exports = { FLIGHT_BOXES, PACKAGE_BOXES, getFlightOffers, getPackageOffers, getPackageBoxOffers, parsePackageBox, parseFlightOffers, parsePackageOffers, parseEuro, plainText, cheapestPerRoute };
