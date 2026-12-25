const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const AUTH = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gg-')), 'auth.json');
process.env.GOOGLE_AUTH_FILE = AUTH;
const google = require('./google');

const ID = '123456789-abcdefghij.apps.googleusercontent.com';
const SECRET = 'GOCSPX-' + 's'.repeat(28);
const SCOPE = 'https://www.googleapis.com/auth/business.manage';
const URL1 = 'https://carousel.media-travels.com/pub/' + 'a'.repeat(64) + '.jpg';

test.after(() => fs.rmSync(path.dirname(AUTH), { recursive: true, force: true }));
test.beforeEach(async () => {
  process.env.GOOGLE_CLIENT_ID = ID; process.env.GOOGLE_CLIENT_SECRET = SECRET;
  await google.disconnect({ fetchFn: async () => ({ ok: true }) }); google._states.clear();
});

// Fake Google: records calls, answers by URL.
function fake(answers) {
  const calls = [];
  const fetchFn = async (url, opts) => {
    calls.push({ url, opts });
    const hit = answers.find(([re]) => re.test(url));
    const body = hit ? (typeof hit[1] === 'function' ? hit[1](opts) : hit[1]) : { error: { message: 'no fake for ' + url } };
    return { ok: !body.error, status: body.error ? 400 : 200, json: async () => body };
  };
  return { calls, fetchFn };
}
const tokenOk = [/oauth2\.googleapis\.com\/token/, { access_token: 'ya29.' + 'a'.repeat(40), expires_in: 3599, refresh_token: '1//' + 'r'.repeat(40), scope: SCOPE }];
const accountsOk = [/accountmanagement.*\/accounts$/, { accounts: [{ name: 'accounts/111', accountName: 'Media Travel' }] }];
const locationsOk = [/businessinformation.*accounts\/111\/locations/, { locations: [{ name: 'locations/222', title: 'Media Travel & Tourism' }] }];

async function connect(extra = []) {
  const state = new URL(google.authorizeUrl()).searchParams.get('state');
  const f = fake([tokenOk, accountsOk, locationsOk, ...extra]);
  await google.handleCallback({ code: 'c0de', state }, { fetchFn: f.fetchFn });
  return f;
}

test('authorize URL asks for business.manage only, offline, with a one-time state', () => {
  const u = new URL(google.authorizeUrl());
  assert.strictEqual(u.searchParams.get('scope'), SCOPE);
  assert.strictEqual(u.searchParams.get('access_type'), 'offline');
  assert.strictEqual(u.searchParams.get('redirect_uri'), 'https://carousel.media-travels.com/api/studio/google/callback');
  assert.match(u.searchParams.get('state'), /^[a-f0-9]{48}$/);
  assert.ok(!u.toString().includes(SECRET));
});

test('not configured without proper keys', () => {
  process.env.GOOGLE_CLIENT_ID = 'x';
  assert.strictEqual(google.configured(), false);
  assert.throws(() => google.authorizeUrl(), /nicht eingerichtet/);
});

test('callback rejects an unknown or reused state', async () => {
  await assert.rejects(google.handleCallback({ code: 'c', state: 'nope' }, { fetchFn: fake([]).fetchFn }), /abgelaufen/);
  const state = new URL(google.authorizeUrl()).searchParams.get('state');
  await google.handleCallback({ code: 'c', state }, { fetchFn: fake([tokenOk, accountsOk, locationsOk]).fetchFn });
  await assert.rejects(google.handleCallback({ code: 'c', state }, { fetchFn: fake([tokenOk]).fetchFn }), /abgelaufen/);
});

test('connect stores tokens + ids in a private file and reports the profile name', async () => {
  await connect();
  const st = google.status();
  assert.deepStrictEqual(st, { configured: true, connected: true, name: 'Media Travel & Tourism' });
  const a = JSON.parse(fs.readFileSync(AUTH, 'utf8'));
  assert.strictEqual(a.account, 'accounts/111'); assert.strictEqual(a.location, 'locations/222');
  assert.strictEqual(fs.statSync(AUTH).mode & 0o777, 0o600);
});

test('connect fails without the scope, without a refresh token or with several locations', async () => {
  let state = new URL(google.authorizeUrl()).searchParams.get('state');
  await assert.rejects(google.handleCallback({ code: 'c', state }, { fetchFn: fake([[tokenOk[0], { ...tokenOk[1], scope: 'openid' }]]).fetchFn }), /Berechtigung/);
  state = new URL(google.authorizeUrl()).searchParams.get('state');
  await assert.rejects(google.handleCallback({ code: 'c', state }, { fetchFn: fake([[tokenOk[0], { ...tokenOk[1], refresh_token: undefined }]]).fetchFn }), /dauerhafte/);
  state = new URL(google.authorizeUrl()).searchParams.get('state');
  const two = [locationsOk[0], { locations: [{ name: 'locations/1' }, { name: 'locations/2' }] }];
  await assert.rejects(google.handleCallback({ code: 'c', state }, { fetchFn: fake([tokenOk, accountsOk, two]).fetchFn }), /2 Standorte/);
  assert.strictEqual(google.status().connected, false);
});

test('publish sends one photo, German text and the CALL button to the stored location', async () => {
  await connect();
  const f = fake([[/mybusiness\.googleapis\.com\/v4\/accounts\/111\/locations\/222\/localPosts$/, { name: 'accounts/111/locations/222/localPosts/9', searchUrl: 'https://local.google.com/place?x', state: 'LIVE' }]]);
  const r = await google.publishPost(URL1, 'Flüge nach Erbil ab 299 € – 14.01.2027', { fetchFn: f.fetchFn });
  assert.deepStrictEqual(r, { id: 'accounts/111/locations/222/localPosts/9', url: 'https://local.google.com/place?x', state: 'LIVE' });
  const body = JSON.parse(f.calls[0].opts.body);
  assert.deepStrictEqual(body, { languageCode: 'de', summary: 'Flüge nach Erbil ab 299 € – 14.01.2027', topicType: 'STANDARD', media: [{ mediaFormat: 'PHOTO', sourceUrl: URL1 }], callToAction: { actionType: 'CALL' } });
  assert.match(f.calls[0].opts.headers.Authorization, /^Bearer ya29\./);
});

test('publish refuses phone numbers, long texts, bad links and a missing connection', async () => {
  await assert.rejects(google.publishPost(URL1, 'Hallo'), /nicht verbunden/);
  await connect();
  for (const t of ['Ruf an: +49 176 58866999', 'Tel. 05201 123456', 'Tel 0176/5886-6999']) await assert.rejects(google.publishPost(URL1, t), /Telefonnummern/);
  await assert.rejects(google.publishPost(URL1, 'x'.repeat(1501)), /1500/);
  await assert.rejects(google.publishPost('https://evil.example/a.jpg', 'Hallo'), /bad public link/);
  assert.strictEqual(google.hasPhone('ab 299 € · 14.01.-28.01.2027 · 7 Nächte'), false);
});

test('expired access token is refreshed; invalid_grant asks to reconnect; errors hide tokens', async () => {
  await connect();
  const later = Date.now() + 2 * 3600 * 1000;
  const post = [/localPosts$/, { name: 'p' }];
  const f = fake([tokenOk, post]);
  await google.publishPost(URL1, 'Hallo', { fetchFn: f.fetchFn, now: later });
  assert.ok(f.calls[0].url.includes('oauth2.googleapis.com/token'));
  assert.ok(f.calls[0].opts.body.includes('grant_type=refresh_token'));
  const bad = fake([[/token/, { error: 'invalid_grant', error_description: 'Token has been expired or revoked.' }]]);
  await assert.rejects(google.publishPost(URL1, 'Hallo', { fetchFn: bad.fetchFn, now: later + 7200 * 1000 }), /neu verbinden/);
  const leak = fake([[/localPosts$/, { error: { message: 'bad token=ya29.secretvalue and 1//refreshsecret' } }]]);
  await assert.rejects(google.publishPost(URL1, 'Hallo', { fetchFn: leak.fetchFn }), (err) => !/secretvalue|refreshsecret/.test(err.message));
});

test('disconnect deletes the file and revokes the refresh token at Google', async () => {
  await connect();
  const f = fake([[/revoke/, {}]]);
  await google.disconnect({ fetchFn: f.fetchFn });
  assert.strictEqual(fs.existsSync(AUTH), false);
  assert.ok(f.calls[0].opts.body.startsWith('token=1%2F%2F'));
});

test('with a WhatsApp number the post carries a WhatsApp button (wa.me, digits only)', async () => {
  await connect();
  process.env.STUDIO_WHATSAPP = '+49 123 4567890';
  try {
    const f = fake([[/localPosts$/, { name: 'accounts/111/locations/222/localPosts/10', state: 'LIVE' }]]);
    await google.publishPost(URL1, 'Test', { fetchFn: f.fetchFn });
    assert.deepStrictEqual(JSON.parse(f.calls[0].opts.body).callToAction, { actionType: 'LEARN_MORE', url: 'https://wa.me/491234567890' });
  } finally { delete process.env.STUDIO_WHATSAPP; }
});
