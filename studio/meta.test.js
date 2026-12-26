const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const meta = require('./meta');
const pub = require('./pub');

const OUT = path.join(__dirname, '..', 'output');
const FILES = ['metatest_a.jpg', 'metatest_b.jpg'];
const TOKEN = 'EAA' + 'x'.repeat(60);
const PAGE_TOKEN = 'PAGE' + 'y'.repeat(60);

test.before(() => { fs.mkdirSync(OUT, { recursive: true }); for (const f of FILES) fs.writeFileSync(path.join(OUT, f), Buffer.from([0xff, 0xd8, 0xff, 0xd9])); });
test.after(() => { for (const f of FILES) fs.rmSync(path.join(OUT, f), { force: true }); });
test.beforeEach(() => { process.env.META_PAGE_TOKEN = TOKEN; delete process.env.META_PAGE_ID; meta._reset(); });

// Fake Graph API: records calls, answers by path.
function fakeGraph(answers) {
  const calls = [];
  const fetchFn = async (url, opts) => {
    calls.push({ url, opts });
    const p = new URL(url).pathname.replace(/^\/v[\d.]+\//, '');
    const hit = answers.find(([re]) => re.test(p + new URL(url).search));
    const body = hit ? (typeof hit[1] === 'function' ? hit[1](opts) : hit[1]) : { error: { type: 'Test', code: 1, message: 'no fake for ' + p } };
    return { ok: !body.error, status: body.error ? 400 : 200, json: async () => body };
  };
  return { calls, fetchFn };
}
const accounts = [/^me\/accounts/, { data: [{ id: '111', name: 'Media Travel', access_token: PAGE_TOKEN, instagram_business_account: { id: '222' } }] }];

test('configured only with a plausible token', () => {
  assert.strictEqual(meta.configured(), true);
  process.env.META_PAGE_TOKEN = '';
  assert.strictEqual(meta.configured(), false);
  process.env.META_PAGE_TOKEN = 'short';
  assert.strictEqual(meta.configured(), false);
});

test('facebook: unpublished photos, then one post; token never in a URL', async () => {
  let n = 0;
  const g = fakeGraph([accounts, [/^111\/photos/, () => ({ id: 'p' + ++n })], [/^111\/feed/, { id: '111_999' }]]);
  const r = await meta.publishFacebook(FILES, 'Hallo', { fetchFn: g.fetchFn });
  assert.deepStrictEqual(r, { id: '111_999', url: 'https://www.facebook.com/111_999' });
  const feed = g.calls.find((c) => c.url.includes('/feed')).opts.body;
  assert.strictEqual(feed.get('message'), 'Hallo');
  assert.strictEqual(feed.get('attached_media[1]'), JSON.stringify({ media_fbid: 'p2' }));
  assert.strictEqual(g.calls.filter((c) => c.url.includes('/photos')).length, 2);
  for (const c of g.calls) {
    assert.ok(!c.url.includes(TOKEN) && !c.url.includes(PAGE_TOKEN));
    assert.ok(!c.url.includes('access_token='));
  }
  // System token only for the page lookup; the page token for publishing.
  assert.strictEqual(g.calls[0].opts.headers.Authorization, `Bearer ${TOKEN}`);
  assert.ok(g.calls.slice(1).every((c) => c.opts.headers.Authorization === `Bearer ${PAGE_TOKEN}`));
});

test('instagram carousel: children, wait until ready, publish', async () => {
  let n = 0, polls = 0;
  const g = fakeGraph([accounts,
    [/^222\/media_publish/, { id: 'm1' }],
    [/^222\/media$/, (o) => ({ id: o.body.get('media_type') === 'CAROUSEL' ? 'car' : 'c' + ++n })],
    [/status_code/, () => ({ status_code: ++polls < 2 ? 'IN_PROGRESS' : 'FINISHED' })],
    [/^m1\?fields=permalink/, { permalink: 'https://www.instagram.com/p/x/' }]]);
  const urls = FILES.map(() => `https://carousel.media-travels.com/pub/${'a'.repeat(64)}.jpg`);
  const r = await meta.publishInstagram(FILES, urls, 'Text', { fetchFn: g.fetchFn, wait: async () => {} });
  assert.deepStrictEqual(r, { id: 'm1', url: 'https://www.instagram.com/p/x/' });
  const car = g.calls.find((c) => c.opts.body && c.opts.body.get && c.opts.body.get('media_type') === 'CAROUSEL').opts.body;
  assert.strictEqual(car.get('children'), 'c1,c2');
  assert.strictEqual(car.get('caption'), 'Text');
});

test('instagram refuses links that are not studio public links', async () => {
  const g = fakeGraph([accounts]);
  await assert.rejects(meta.publishInstagram(FILES, ['https://evil.example/x.jpg', 'https://evil.example/y.jpg'], 'T', { fetchFn: g.fetchFn }), /bad public links/);
  assert.strictEqual(g.calls.length, 0);
});

test('bad input is refused before any call', async () => {
  const g = fakeGraph([accounts]);
  await assert.rejects(meta.publishFacebook(['../config.js'], 'T', { fetchFn: g.fetchFn }), /image not found/);
  await assert.rejects(meta.publishFacebook(FILES, 'x'.repeat(2201), { fetchFn: g.fetchFn }), /bad caption/);
  assert.strictEqual(g.calls.length, 0);
});

test('graph errors never carry a token', () => {
  const e = meta.graphError({ error: { type: 'OAuthException', code: 190, message: `bad access_token=${TOKEN} here` } }, 400);
  assert.ok(!e.message.includes(TOKEN));
  assert.match(e.message, /OAuthException 190/);
});

test('public links: one file, random, expire after one hour', () => {
  const now = 1_000_000;
  const t = pub.create(FILES[0], now);
  assert.match(t, /^[a-f0-9]{64}$/);
  assert.notStrictEqual(pub.create(FILES[0], now), t);
  assert.ok(pub.resolve(t, now + pub.TTL_MS - 1).endsWith(FILES[0]));
  assert.strictEqual(pub.resolve(t, now + pub.TTL_MS), null);
  assert.strictEqual(pub.resolve('../../etc/passwd'), null);
  assert.throws(() => pub.create('../config.js'), /image not found/);
  assert.throws(() => pub.create('server.js'), /image not found/);
  const t2 = pub.create(FILES[1]);
  pub.revoke([t2]);
  assert.strictEqual(pub.resolve(t2), null);
});

test('instagram story: one STORIES container per slide, each published', async () => {
  let n = 0, p = 0;
  const g = fakeGraph([accounts, [/^222\/media_publish/, () => ({ id: 's' + ++p })], [/^222\/media$/, () => ({ id: 'c' + ++n })], [/status_code/, { status_code: 'FINISHED' }]]);
  const urls = FILES.map(() => `https://carousel.media-travels.com/pub/${'b'.repeat(64)}.jpg`);
  const r = await meta.publishInstagramStory(FILES, urls, { fetchFn: g.fetchFn, wait: async () => {} });
  assert.deepStrictEqual(r, { id: 's2', url: '', stories: 2 });
  assert.deepStrictEqual(g.calls.filter((c) => /\/222\/media$/.test(new URL(c.url).pathname)).map((c) => c.opts.body.get('media_type')), ['STORIES', 'STORIES']);
  await assert.rejects(meta.publishInstagramStory(FILES, ['https://evil.example/x.jpg', 'https://evil.example/y.jpg'], { fetchFn: g.fetchFn }), /bad public links/);
});

test('facebook story: unpublished photo, then photo_stories per slide', async () => {
  let n = 0;
  const g = fakeGraph([accounts, [/^111\/photos/, () => ({ id: 'ph' + ++n })], [/^111\/photo_stories/, (o) => ({ success: true, post_id: 'st_' + o.body.get('photo_id') })]]);
  const r = await meta.publishFacebookStory(FILES, { fetchFn: g.fetchFn });
  assert.deepStrictEqual(r, { id: 'st_ph2', url: '', stories: 2 });
  assert.ok(g.calls.filter((c) => c.url.includes('/photos')).every((c) => c.opts.body.get('published') === 'false'));
  assert.ok(g.calls.every((c) => !c.url.includes('access_token=')));
});
