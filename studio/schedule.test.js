const test = require('node:test');
const assert = require('node:assert');
const schedule = require('./schedule');

const NOW = Date.parse('2027-01-10T10:00:00Z');
const draft = () => ({
  id: 'abcdefabcdef', status: 'approved',
  versions: [{ lang: 'de', caption: 'Flüge nach Erbil\nab 299 €' }, { lang: 'ar', caption: 'رحلات' }],
});
const plan = (d, o = {}) => schedule.plan(d, { lang: 'de', platform: 'facebook', at: '2027-01-12T18:00:00.000Z', caption: 'Text', ...o }, NOW);

test('plan stores one entry per language and platform', () => {
  const d = draft();
  const e = plan(d);
  assert.deepStrictEqual({ at: e.at, state: e.state, caption: e.caption }, { at: '2027-01-12T18:00:00.000Z', state: 'planned', caption: 'Text' });
  plan(d, { platform: 'instagram' });
  assert.strictEqual(schedule.entries(d).length, 2);
});

test('plan refuses: not approved, past, too far ahead, published, bad platform, tiktok without options', () => {
  assert.throws(() => plan({ ...draft(), status: 'pending' }), /freigeben/);
  assert.throws(() => plan(draft(), { at: '2027-01-10T10:00:30Z' }), /Zukunft/);
  assert.throws(() => plan(draft(), { at: '2027-08-01T10:00:00Z' }), /Monate/);
  assert.throws(() => plan({ ...draft(), published: { de: { facebook: { id: '1' } } } }), /Schon/);
  assert.throws(() => plan(draft(), { platform: 'myspace' }), /platform/);
  assert.throws(() => plan(draft(), { platform: 'tiktok' }), /tiktok/);
  assert.throws(() => plan(draft(), { at: 'morgen' }), /time/);
  assert.throws(() => plan(draft(), { lang: 'fr' }), /lang/);
});

test('tiktok options are copied, title cut to 90', () => {
  const d = draft();
  const e = plan(d, { platform: 'tiktok', tiktok: { title: 'x'.repeat(200), privacy: 'SELF_ONLY', brandOrganic: true, extra: 'drop' } });
  assert.deepStrictEqual(e.tiktok, { title: 'x'.repeat(90), privacy: 'SELF_ONLY', allowComments: false, brandOrganic: true, brandContent: false });
});

test('cancel: one, one language, all', () => {
  const d = draft();
  plan(d); plan(d, { platform: 'instagram' }); plan(d, { lang: 'ar' });
  assert.strictEqual(schedule.cancel(d, 'de', 'facebook'), true);
  assert.strictEqual(schedule.entries(d).length, 2);
  schedule.cancel(d, 'de');
  assert.deepStrictEqual(schedule.entries(d).map((e) => e.lang), ['ar']);
  schedule.cancel(d);
  assert.deepStrictEqual(d.schedule, {});
  assert.strictEqual(schedule.cancel(d), false);
});

test('due: only planned entries whose time has come, oldest first; failed ones are not retried', () => {
  const a = draft(); plan(a, { at: '2027-01-11T09:00:00Z' }); plan(a, { platform: 'instagram', at: '2027-01-11T08:00:00Z' });
  const b = { ...draft(), id: 'bbbbbbbbbbbb' }; plan(b, { at: '2027-01-20T08:00:00Z' });
  const later = Date.parse('2027-01-11T12:00:00Z');
  assert.deepStrictEqual(schedule.due([a, b], later).map((e) => e.platform), ['instagram', 'facebook']);
  schedule.markFailed(a, 'de', 'instagram', 'TikTok: picture_size_check_failed');
  assert.deepStrictEqual(schedule.due([a, b], later).map((e) => e.platform), ['facebook']);
  assert.match(a.schedule.de.instagram.error, /picture_size/);
});

test('month view lists planned, failed and published posts of that month only', () => {
  const d = draft();
  plan(d); plan(d, { platform: 'instagram', at: '2027-02-02T18:00:00Z' });
  d.published = { ar: { facebook: { id: '9', url: 'https://f/9', at: '2027-01-05T18:00:00Z', late: true } } };
  const rows = schedule.month([d], '2027-01');
  assert.deepStrictEqual(rows.map((r) => [r.lang, r.platform, r.state]), [['ar', 'facebook', 'published'], ['de', 'facebook', 'planned']]);
  assert.strictEqual(rows[1].title, 'Flüge nach Erbil');
  assert.strictEqual(rows[0].late, true);
});
