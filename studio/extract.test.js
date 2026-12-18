const test = require('node:test');
const assert = require('node:assert');
const { clean, extractOffer } = require('./extract');

test('unknown type is "other" with no offers', () => {
  assert.deepStrictEqual(clean({ type: 'hotel', offers: [{ fields: { price: 99 } }] }), { type: 'other', offers: [] });
  assert.deepStrictEqual(clean(null), { type: 'other', offers: [] });
});

test('flight fields are checked, nothing guessed', () => {
  const r = clean({ type: 'flight', offers: [{ fields: { fromName: 'Düsseldorf', fromCode: 'dus', toName: 'Erbil', toCode: 'EBL',
    departureDate: '2027-02-10', returnDate: '2027-02-01', price: '189,90', airline: 'X' }, unsure: ['price', 'airline', 'hack'] }] });
  assert.deepStrictEqual(r.offers[0].fields, { fromName: 'Düsseldorf', fromCode: '', toName: 'Erbil', toCode: 'EBL',
    departureDate: '2027-02-10', returnDate: '', price: 189.9 });
  assert.deepStrictEqual(r.offers[0].unsure, ['price']);
});

test('bad price and html are dropped; empty offers removed', () => {
  const r = clean({ type: 'cruise', offers: [{ fields: { ship: '<b>x</b>', price: -5, board: 'luxury', nights: 7 } }, { fields: {} }] });
  assert.strictEqual(r.offers.length, 1);
  assert.deepStrictEqual(r.offers[0].fields, { ship: '', river: '', route: '', nights: 7, startDate: '', board: '', price: null });
});

test('home features only from the known list', () => {
  const r = clean({ type: 'home', offers: [{ fields: { home: 'Villa Sol', features: ['pool', 'sauna', 'pool'], persons: 6 } }] });
  assert.deepStrictEqual(r.offers[0].fields.features, ['pool']);
});

test('at most 10 offers', () => {
  const offers = Array.from({ length: 15 }, () => ({ fields: { toName: 'Rom' } }));
  assert.strictEqual(clean({ type: 'flight', offers }).offers.length, 10);
});

test('only images and PDFs are sent', async () => {
  await assert.rejects(extractOffer('data:text/html;base64,AAAA', async () => { throw new Error('no call'); }), /Nur JPG/);
});
