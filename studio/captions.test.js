const test = require('node:test');
const assert = require('node:assert');
const config = require('../config');
const { buildCaption, isSafeText } = require('./captions');

const flight = { kind: 'flight', from: { name: 'Düsseldorf', code: 'DUS' }, to: { name: 'Istanbul', code: 'IST' },
  departureDate: '2026-10-23', returnDate: '2026-11-07', price: 184.77 };

const fakeFetch = (answer) => async () => ({
  ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] } }] }),
});

test('uses the model words but code-written facts', async () => {
  config.GEMINI_API_KEY = 'test';
  const c = await buildCaption(flight, 'de', fakeFetch({ hook: 'Zwei Kontinente, ein Wochenende.', body: 'Basare, Bosporus und Baklava.', hashtags: ['#Istanbul', '#Reisen'] }));
  assert.equal(c.aiWritten, true);
  assert.match(c.text, /ab \u2066184,77 €\u2069 p\. P\./);
  assert.match(c.text, /23\.10\.2026–07\.11\.2026/);
  assert.match(c.text, /Preise schwanken täglich/);
  assert.ok(c.hashtags.length >= 15 && c.hashtags.includes('#Istanbul') && c.hashtags.includes('#MediaTravel'));
});

test('rejects model text with prices, links or free promises and falls back', async () => {
  config.GEMINI_API_KEY = 'test';
  for (const hook of ['Nur 99 € heute!', 'Kostenlos fliegen', 'Siehe www.x.de', 'سفر مجاني']) {
    const c = await buildCaption(flight, 'de', fakeFetch({ hook, body: 'ok', hashtags: [] }));
    assert.equal(c.aiWritten, false, hook);
  }
});

test('works without an API key (safe fixed caption) in ar and ckb', async () => {
  config.GEMINI_API_KEY = '';
  const ar = await buildCaption(flight, 'ar');
  assert.equal(ar.aiWritten, false);
  assert.match(ar.text, /ابتداءً من \u2066184,77 €\u2069/);
  assert.match(ar.text, /الأسعار تتغير باستمرار/);
  const ckb = await buildCaption(flight, 'ckb');
  assert.match(ckb.text, /بۆ هەر کەسەکی/);
});

test('hashtag filter drops numbers and markup', () => {
  assert.equal(isSafeText('<b>x</b>', 50), false);
});

test('captions: season hashtag follows the travel date', () => {
  const { seasonTag } = require('./captions');
  assert.equal(seasonTag('2027-02-10', 'de'), '#Winterurlaub');
  assert.equal(seasonTag('2027-04-10', 'de'), '#Frühlingsurlaub');
  assert.equal(seasonTag('2027-07-10', 'de'), '#Sommerurlaub');
  assert.equal(seasonTag('2027-10-10', 'de'), '#Herbsturlaub');
  assert.equal(seasonTag('2027-10-10', 'ar'), null);
});
