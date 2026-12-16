const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const AUTH = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tt-')), 'auth.json');
process.env.TIKTOK_AUTH_FILE = AUTH;
const tiktok = require('./tiktok');

const OUT = path.join(__dirname, '..', 'output');
const FILES = ['tttest_a.jpg', 'tttest_b.jpg'];
const URLS = FILES.map((_, i) => `https://carousel.media-travels.com/pub/${String(i).repeat(64)}.jpg`);
const KEY = 'awtestkey123';
const SECRET = 's'.repeat(32);

test.before(() => { fs.mkdirSync(OUT, { recursive: true }); for (const f of FILES) fs.writeFileSync(path.join(OUT, f), Buffer.from([0xff, 0xd8, 0xff, 0xd9])); });
test.after(() => { for (const f of FILES) fs.rmSync(path.join(OUT, f), { force: true }); fs.rmSync(path.dirname(AUTH), { recursive: true, force: true }); });
test.beforeEach(() => { process.env.TIKTOK_CLIENT_KEY = KEY; process.env.TIKTOK_CLIENT_SECRET = SECRET; tiktok.disconnect(); tiktok._states.clear(); });

// Fake TikTok API: records calls, answers by path.
function fake(answers) {
  const calls = [];
  const fetchFn = async (url, opts) => {
    calls.push({ url, opts });
    const p = new URL(url).pathname.replace(/^\/v2\//, '');
    const hit = answers.find(([re]) => re.test(p));
    const body = hit ? (typeof hit[1] === 'function' ? hit[1](opts) : hit[1]) : { error: { code: 'not_found', message: 'no fake for ' + p } };
    const bad = body.error && body.error.code && body.error.code !== 'ok';
    return { ok: !bad, status: bad ? 400 : 200, json: async () => body };
  };
  return { calls, fetchFn };
}
const tokenOk = [/^oauth\/token\/$/, { open_id: 'o1', access_token: 'act.' + 'a'.repeat(40), expires_in: 86400, refresh_token: 'rft.' + 'r'.repeat(40), refresh_expires_in: 31536000, scope: 'user.info.basic,video.publish' }];
const userOk = [/^user\/info\/$/, { data: { user: { display_name: 'Media Travel', avatar_url: 'https://x/a.jpg' } }, error: { code: 'ok' } }];
const creator = (opts = {}) => [/^post\/publish\/creator_info\/query\/$/, { data: { creator_nickname: 'Media Travel', creator_username: 'mediatravel', privacy_level_options: ['SELF_ONLY'], comment_disabled: false, ...opts }, error: { code: 'ok' } }];

async function connect(extra = []) {
  const url = new URL(tiktok.authorizeUrl());
  const { fetchFn } = fake([tokenOk, userOk, ...extra]);
  await tiktok.handleCallback({ code: 'c0de', state: url.searchParams.get('state') }, { fetchFn });
}

test('configured only with key and secret; login URL carries scopes and our redirect', () => {
  assert.strictEqual(tiktok.configured(), true);
  const u = new URL(tiktok.authorizeUrl());
  assert.strictEqual(u.searchParams.get('client_key'), KEY);
  assert.strictEqual(u.searchParams.get('redirect_uri'), 'https://carousel.media-travels.com/api/studio/tiktok/callback');
  assert.match(u.searchParams.get('scope'), /video\.publish/);
  assert.ok(!u.toString().includes(SECRET));
  process.env.TIKTOK_CLIENT_SECRET = '';
  assert.strictEqual(tiktok.configured(), false);
  assert.throws(() => tiktok.authorizeUrl());
});

test('callback: unknown or reused state is refused', async () => {
  const { fetchFn, calls } = fake([tokenOk]);
  await assert.rejects(tiktok.handleCallback({ code: 'x', state: 'f'.repeat(48) }, { fetchFn }), /abgelaufen/);
  assert.strictEqual(calls.length, 0);
  const state = new URL(tiktok.authorizeUrl()).searchParams.get('state');
  await tiktok.handleCallback({ code: 'x', state }, { fetchFn: fake([tokenOk, userOk]).fetchFn });
  await assert.rejects(tiktok.handleCallback({ code: 'x', state }, { fetchFn }), /abgelaufen/);
});

test('connect stores tokens with mode 600 and the account name; status shows no secret', async () => {
  await connect();
  const st = tiktok.status();
  assert.deepStrictEqual(st, { configured: true, connected: true, name: 'Media Travel' });
  assert.strictEqual(fs.statSync(AUTH).mode & 0o777, 0o600);
  assert.ok(!JSON.stringify(st).includes('act.'));
});

test('expired access token is refreshed before a call', async () => {
  await connect();
  const a = JSON.parse(fs.readFileSync(AUTH, 'utf8'));
  a.accessExpires = Date.now() - 1000;
  fs.writeFileSync(AUTH, JSON.stringify(a));
  const { fetchFn, calls } = fake([[/^oauth\/token\/$/, { ...tokenOk[1], access_token: 'act.' + 'n'.repeat(40) }], creator()]);
  await tiktok.creatorInfo({ fetchFn });
  assert.match(calls[0].opts.body, /grant_type=refresh_token/);
  assert.strictEqual(calls[1].opts.headers.Authorization, 'Bearer act.' + 'n'.repeat(40));
});

test('photo post: creator info, direct post from our links, waits for completion', async () => {
  await connect();
  let n = 0;
  const { fetchFn, calls } = fake([
    creator(),
    [/^post\/publish\/content\/init\/$/, { data: { publish_id: 'p_1' }, error: { code: 'ok' } }],
    [/^post\/publish\/status\/fetch\/$/, () => ({ data: n++ ? { status: 'PUBLISH_COMPLETE', publicaly_available_post_id: [] } : { status: 'PROCESSING_DOWNLOAD' }, error: { code: 'ok' } })],
  ]);
  const r = await tiktok.publishPhotos(FILES, URLS, { title: 'Erbil', description: 'Flüge ab 199 €', privacy: 'SELF_ONLY', allowComments: true }, { fetchFn, wait: async () => {} });
  assert.deepStrictEqual(r, { id: 'p_1', url: '', privacy: 'SELF_ONLY' });
  const init = JSON.parse(calls.find((c) => /content\/init/.test(c.url)).opts.body);
  assert.strictEqual(init.post_mode, 'DIRECT_POST');
  assert.strictEqual(init.media_type, 'PHOTO');
  assert.deepStrictEqual(init.source_info.photo_images, URLS);
  assert.strictEqual(init.post_info.privacy_level, 'SELF_ONLY');
  assert.strictEqual(init.post_info.disable_comment, false);
  for (const c of calls) assert.ok(!/access_token|act\./.test(c.url));
});

test('refuses: privacy not offered by TikTok, missing choice, paid partnership as private, foreign links', async () => {
  await connect();
  const { fetchFn } = fake([creator()]);
  const post = { title: '', description: 'x', privacy: 'SELF_ONLY' };
  await assert.rejects(tiktok.publishPhotos(FILES, URLS, { ...post, privacy: 'PUBLIC_TO_EVERYONE' }, { fetchFn }), /Sichtbarkeit/);
  await assert.rejects(tiktok.publishPhotos(FILES, URLS, { ...post, privacy: '' }, { fetchFn }), /Sichtbarkeit/);
  await assert.rejects(tiktok.publishPhotos(FILES, URLS, { ...post, brandContent: true }, { fetchFn }), /privat/);
  await assert.rejects(tiktok.publishPhotos(FILES, ['https://evil.example/a.jpg', URLS[1]], post, { fetchFn }), /links/);
  await assert.rejects(tiktok.publishPhotos(['../x.jpg'], [URLS[0]], post, { fetchFn }), /image/);
});

test('failed post reports TikTok reason; errors hide tokens', async () => {
  await connect();
  const { fetchFn } = fake([creator(), [/content\/init/, { data: { publish_id: 'p_2' }, error: { code: 'ok' } }], [/status\/fetch/, { data: { status: 'FAILED', fail_reason: 'picture_size_check_failed' }, error: { code: 'ok' } }]]);
  await assert.rejects(tiktok.publishPhotos(FILES, URLS, { title: '', description: 'x', privacy: 'SELF_ONLY' }, { fetchFn, wait: async () => {} }), /picture_size_check_failed/);
  const e = tiktok.apiError({ error: 'invalid_grant', error_description: 'bad code=abc123&client_secret=zzz' }, 400);
  assert.ok(!/abc123|zzz/.test(e.message));
});

test('not connected: clear message, no request sent', async () => {
  const { fetchFn, calls } = fake([creator()]);
  await assert.rejects(tiktok.creatorInfo({ fetchFn }), /nicht verbunden/);
  assert.strictEqual(calls.length, 0);
});
