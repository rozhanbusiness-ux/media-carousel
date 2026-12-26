const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const config = require('../config');
const a = require('./assistant');

test('assistant: sends constitution, stores both messages, rejects bad input', async () => {
  const backup = fs.existsSync(a.FILE) ? fs.readFileSync(a.FILE) : null;
  const key = config.STUDIO_ASSISTANT_KEY; config.STUDIO_ASSISTANT_KEY = 'test';
  try {
    a.clear();
    let body;
    const fake = async (url, o) => { body = JSON.parse(o.body); return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: 'أهلًا' }] } }] }) }; };
    const r = await a.send('مرحبا', fake);
    assert.equal(r.reply, 'أهلًا');
    assert.match(body.systemInstruction.parts[0].text, /Assistant constitution/);
    assert.equal(a.history().length, 2);
    await assert.rejects(a.send('  ', fake), /Leere/);
    await assert.rejects(a.send('x'.repeat(5000), fake), /zu lang/);
    await assert.rejects(a.send('hi', async () => ({ ok: false, status: 500 })), /nicht erreichbar/);
    assert.equal(a.history().length, 2); // a failed send stores nothing
  } finally {
    config.STUDIO_ASSISTANT_KEY = key;
    if (backup) fs.writeFileSync(a.FILE, backup); else fs.rmSync(a.FILE, { force: true });
  }
});

test('assistant tools: edit changes only the asked field, keeps photo, refuses approved drafts', async () => {
  const store = require('./store');
  const tools = require('./assistant-tools');
  const path = require('path');
  const backup = fs.readFileSync(path.join(__dirname, '..', 'cache', 'studio-store.txt'));
  const made = [];
  try {
    const photo = tools.photos()[0].id;
    const r = await tools.createDraft({ lang: 'ar', photo, title: 'سنة جديدة', sub: 'كل عام', caption: 'نص\n\n#MediaTravel' });
    const d = store.getDraft(r.draftId); made.push(d);
    assert.equal(d.status, 'pending'); assert.equal(d.source, 'assistant'); assert.equal(d.versions[0].files.length, 3);
    const e = await tools.editDraft({ draftId: d.id, sub: 'كل عام وأنتم بخير' });
    assert.deepEqual(e.changed.map((c) => c.field), ['sub']);
    const d2 = store.getDraft(d.id); made.push(d2);
    assert.equal(d2.assistant.photo, photo); assert.equal(d2.assistant.title, 'سنة جديدة'); assert.equal(d2.versions[0].caption, 'نص\n\n#MediaTravel');
    await assert.rejects(tools.createDraft({ lang: 'ar', photo: '../../etc/passwd', title: 'x', caption: '' }), /unknown photo/);
    await assert.rejects(tools.createDraft({ lang: 'xx', photo, title: 'x' }), /lang/);
    d2.status = 'approved'; store.upsertDraft(d2);
    await assert.rejects(tools.editDraft({ draftId: d.id, title: 'y' }), /only pending/);
  } finally {
    for (const d of made) for (const f of d.versions[0].files) fs.rmSync(path.join(__dirname, '..', f.url), { force: true });
    fs.writeFileSync(path.join(__dirname, '..', 'cache', 'studio-store.txt'), backup);
  }
});

test('assistant tools: new images need approval, rules are always appended, day limit', async () => {
  const tools = require('./assistant-tools');
  const path = require('path');
  await assert.rejects(tools.generateImages({ scene_prompt: 'x'.repeat(40) }), /approve/);
  await assert.rejects(tools.generateImages({ scene_prompt: 'short', client_approved_description: true }), /too short/);
  let sent = '';
  const fake = async (u, o) => { sent = JSON.parse(o.body).contents[0].parts[0].text; return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ inlineData: { data: Buffer.from('img').toString('base64') } }] } }] }) }; };
  const r = await tools.generateImages({ scene_prompt: 'A traveller at a big airport window at night, seen from behind', count: 1, client_approved_description: true }, fake);
  assert.equal(r.candidates.length, 1);
  assert.ok(sent.includes(tools.IMAGE_RULES));
  assert.match(tools.IMAGE_RULES, /No headscarves/); assert.match(tools.IMAGE_RULES, /TOP fifth and the BOTTOM fifth/);
  assert.equal(tools.candFile('../x'), null);
  fs.rmSync(path.join(__dirname, '..', 'cache', 'assistant-candidates'), { recursive: true, force: true });
});

test('assistant tools: propose_time writes only a proposal, checks range; draft_status', async () => {
  const store = require('./store');
  const tools = require('./assistant-tools');
  const path = require('path');
  const sp = path.join(__dirname, '..', 'cache', 'studio-store.txt');
  const backup = fs.readFileSync(sp);
  try {
    store.upsertDraft({ id: 'aaaaaaaaaaaa', createdAt: '2026-12-26T00:00:00Z', status: 'pending', source: 'assistant', assistant: { photo: 'x', title: 't', sub: '' }, langs: ['ar'], versions: [{ lang: 'ar', caption: '', files: [] }] });
    const now = new Date('2026-12-26T10:00:00');
    const r = tools.proposeTime({ draftId: 'aaaaaaaaaaaa', at: '2026-12-31T20:00' }, now);
    assert.equal(r.proposedTime, '2026-12-31T20:00');
    const d = store.getDraft('aaaaaaaaaaaa');
    assert.equal(d.planAt, '2026-12-31T20:00'); assert.ok(!d.schedule || !Object.keys(d.schedule).length);
    assert.throws(() => tools.proposeTime({ draftId: 'aaaaaaaaaaaa', at: '2026-12-01T20:00' }, now), /future/);
    assert.throws(() => tools.proposeTime({ draftId: 'aaaaaaaaaaaa', at: '2027-12-31T20:00' }, now), /6 months/);
    assert.throws(() => tools.proposeTime({ draftId: 'aaaaaaaaaaaa', at: '31.12. 20 Uhr' }, now), /YYYY/);
    assert.equal(tools.draftStatus({ draftId: 'aaaaaaaaaaaa' }).drafts[0].status, 'pending');
  } finally { fs.writeFileSync(sp, backup); }
});

test('assistant memory: rules apply only after approval; decisions recorded', () => {
  const mem = require('./assistant-memory');
  const backup = fs.existsSync(mem.FILE) ? fs.readFileSync(mem.FILE) : null;
  try {
    fs.rmSync(mem.FILE, { force: true });
    mem.record('rejected', { draftId: 'x', title: 'سنة', reason: 'الجملة طويلة' });
    assert.match(mem.promptText(), /الجملة طويلة/);
    const r = mem.proposeRule('جمل التهاني 5 كلمات على الأكثر', 'رفضان');
    assert.doesNotMatch(mem.promptText(), /5 كلمات/);
    mem.decideRule(r.id, true);
    assert.match(mem.promptText(), /Client-approved learned rules:\n- جمل التهاني 5 كلمات/);
    assert.throws(() => mem.decideRule(r.id, false), /already decided/);
    assert.throws(() => mem.proposeRule('جمل التهاني 5 كلمات على الأكثر', ''), /exists/);
    assert.throws(() => mem.record('hack', {}), /bad kind/);
  } finally { if (backup) fs.writeFileSync(mem.FILE, backup); else fs.rmSync(mem.FILE, { force: true }); }
});

test('question-and-answer template: limits enforced, nothing cut', () => {
  const qa = require('./qa-render');
  const base = { lang: 'ar', photo: 'data:image/jpeg;base64,AAAA', q: { badge: 'سؤال', title: 'سؤال؟' },
    a: { badge: 'الجواب', title: 'نعم', rows: [['أ', '1'], ['ب', '2']] }, b: { badge: 'انتبه', title: 'متى؟', rows: [['أ', '1'], ['ب', '2']] }, end: { title: 'غدًا', line: 'واتس اب' } };
  assert.ok(qa.slideHtml(base, 2, 'portrait').includes('الجواب'));
  assert.throws(() => qa.normalise({ ...base, q: { badge: 'x', title: 'س'.repeat(71) } }), /too long/);
  assert.throws(() => qa.normalise({ ...base, a: { ...base.a, rows: [['أ', '1']] } }), /2 to 4 rows/);
  assert.throws(() => qa.normalise({ ...base, a: { ...base.a, rows: [1, 2, 3, 4, 5].map(() => ['أ', '1']) } }), /2 to 4 rows/);
  assert.ok(!qa.slideHtml({ ...base, q: { badge: '<b>', title: '<script>' } }, 1, 'square').includes('<script>'));
});

test('Thursday template: exactly 3 places, 4 valid photos, limits enforced', () => {
  const thu = require('./thu-render');
  const ph = 'data:image/jpeg;base64,AAAA';
  const pl = { photo: ph, name: 'A', title: 'T', text: 'x' };
  const base = { lang: 'de', cover: { photo: ph, badge: 'B', title: 'Madeira' }, why: { badge: 'W', title: 'T', rows: [['a', '1'], ['b', '2']] },
    places: [pl, pl, pl], practical: [['a', '1'], ['b', '2']], end: { title: 'E', line: 'L' } };
  assert.ok(thu.slideHtml(base, 9, 'story').includes('E'));
  assert.throws(() => thu.normalise({ ...base, places: [pl, pl] }), /exactly 3 places/);
  assert.throws(() => thu.normalise({ ...base, places: [pl, pl, { ...pl, photo: 'x' }] }), /place 3 photo invalid/);
  assert.throws(() => thu.normalise({ ...base, places: [pl, pl, { ...pl, text: 'x'.repeat(261) }] }), /too long/);
  assert.throws(() => thu.slideHtml(base, 10, 'portrait'), /slide 1 to 9/);
});

test('Friday template: offers only from the client, prices validated, fixed notice', async () => {
  const fri = require('./fri-render');
  const tools = require('./assistant-tools');
  const o = { hotel: 'H', stars: 4, airport: 'ab D', nights: 7, board: 'F', price: 699 };
  const base = { lang: 'de', photo: 'data:image/jpeg;base64,AAAA', hook: { badge: 'B', title: 'T' }, table: { badge: 'M', title: 'T' }, offers: [o], line: 'WA' };
  assert.ok(fri.slideHtml(base, 2, 'portrait').includes('Preise pro Person, freibleibend'));
  assert.throws(() => fri.normalise({ ...base, offers: [] }), /1 to 4 offers/);
  assert.throws(() => fri.normalise({ ...base, offers: [o, o, o, o, o] }), /1 to 4 offers/);
  assert.throws(() => fri.normalise({ ...base, offers: [{ ...o, price: 699.5 }] }), /price/);
  assert.throws(() => fri.normalise({ ...base, offers: [{ ...o, stars: 6 }] }), /stars/);
  await assert.rejects(() => tools.createFriDraft({ ...base, photo: 'x' }), /must come from the client/);
});

test('Saturday template: guess needs one photo, choice exactly two', () => {
  const sat = require('./sat-render');
  const ph = 'data:image/jpeg;base64,AAAA';
  const g = { lang: 'de', kind: 'guess', photo: ph, badge: 'B', title: 'Wo?', line: 'L' };
  assert.ok(sat.slideHtml(g, 'portrait').includes('Wo?'));
  assert.throws(() => sat.normalise({ ...g, kind: 'quiz' }), /kind/);
  assert.throws(() => sat.normalise({ ...g, photo: 'x' }), /invalid photo/);
  const c = { lang: 'ar', kind: 'choice', options: [{ photo: ph, label: 'أ' }, { photo: ph, label: 'ب' }], badge: 'B', title: 'أم؟', line: 'L' };
  assert.ok(sat.slideHtml(c, 'story').includes('KI-generiertes Bild'));
  assert.throws(() => sat.normalise({ ...c, options: [c.options[0]] }), /exactly 2/);
});

test('web_search: validates the query, returns answer and sources, reports missing sources', async () => {
  const { webSearch } = require('./assistant-tools');
  await assert.rejects(() => webSearch({ query: 'x' }), /5-300/);
  const fake = async () => ({ ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: 'Antwort' }] }, groundingMetadata: { groundingChunks: [{ web: { title: 'auswaertiges-amt.de', uri: 'https://example.org/x' } }] } }] }) });
  const r = await webSearch({ query: 'Reisewarnung Test' }, fake);
  assert.equal(r.answer, 'Antwort'); assert.equal(r.sources[0].title, 'auswaertiges-amt.de');
  const none = async () => ({ ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: 'A' }] } }] }) });
  assert.match((await webSearch({ query: 'ohne Quellen' }, none)).note, /NO SOURCES/);
});

test('quarter plan: propose validates, edit changes only asked days, approve by client only', () => {
  const plans = require('./assistant-plans');
  const fs = require('fs'); const bak = fs.existsSync(plans.FILE) ? fs.readFileSync(plans.FILE) : null;
  try {
    const wk = { mon: 'a', tue: 'b', wed: 'c', thu: 'd', fri: 'e', sat: 'f', sun: 'g' };
    assert.throws(() => plans.propose({ quarter: '2027-Q2', start: '2027-04-06', weeks: [wk] }), /Monday/);
    assert.throws(() => plans.propose({ quarter: '2027-Q2', start: '2027-04-05', weeks: [{ ...wk, thu: 'x'.repeat(81) }] }), /too long/);
    const p = plans.propose({ quarter: '2027-Q2', start: '2027-04-05', weeks: [wk, { ...wk, thu: 'd2' }], campaigns: [{ occasion: 'Ostern', from: '2027-03-22', to: '2027-04-03' }] });
    assert.equal(p.weeks[1].from, '2027-04-12'); assert.equal(p.weeks[0].days.fri.kind, 'packages');
    const r = plans.edit({ planId: p.id, changes: [{ week: 1, day: 'thu', topic: 'Istanbul' }] });
    assert.deepEqual(r.changed, [{ week: 1, day: 'thu', from: 'd', to: 'Istanbul' }]);
    assert.equal(r.plan.weeks[1].days.thu.topic, 'd2');
    assert.throws(() => plans.edit({ planId: p.id, changes: [{ week: 1, day: 'thu', topic: 'd2' }] }), /4 weeks/);
    assert.throws(() => plans.propose({ quarter: '2027-Q3', start: '2027-07-05', weeks: [wk, wk] }), /4 weeks/);
    assert.equal(plans.approve(p.id).status, 'approved');
    assert.throws(() => plans.edit({ planId: p.id, changes: [{ week: 1, day: 'thu', topic: 'x' }] }), /only a proposed/);
  } finally { if (bak) fs.writeFileSync(plans.FILE, bak); else fs.rmSync(plans.FILE, { force: true }); }
});

test('flight carousel: client prices only, 2-6 offers, no repeat', async () => {
  const t = require('./assistant-tools');
  const o = (to, code) => ({ from: { city: 'Düsseldorf', code: 'DUS' }, to: { city: to, code }, depart: '2027-01-12', price: 300, photo: 'x' });
  await assert.rejects(() => t.createFlightDraft({ lang: 'ar', client_gave_offers: false, offers: [o('Erbil', 'EBL'), o('Baghdad', 'BGW')] }), /from the client/);
  await assert.rejects(() => t.createFlightDraft({ lang: 'ar', client_gave_offers: true, offers: [o('Erbil', 'EBL')] }), /2-6/);
  await assert.rejects(() => t.createFlightDraft({ lang: 'ar', client_gave_offers: true, offers: [o('Erbil', 'EBL'), o('Erbil', 'EBL')] }), /repeated/);
});

test('assistant: falls back to the stable model when the main model fails', async () => {
  const backup = fs.existsSync(a.FILE) ? fs.readFileSync(a.FILE) : null;
  const key = config.STUDIO_ASSISTANT_KEY; config.STUDIO_ASSISTANT_KEY = 'test';
  try {
    a.clear();
    const urls = [];
    const fake = async (url) => { urls.push(url); return urls.length === 1 ? { ok: false, status: 404 } : { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }) }; };
    const r = await a.send('مرحبا', fake);
    assert.equal(r.reply, 'ok');
    assert.match(urls[0], /gemini-3\.1-pro-preview/); assert.match(urls[1], /gemini-3\.8-flash/);
  } finally {
    config.STUDIO_ASSISTANT_KEY = key;
    if (backup) fs.writeFileSync(a.FILE, backup); else fs.rmSync(a.FILE, { force: true });
  }
});
