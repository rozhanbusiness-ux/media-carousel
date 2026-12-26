const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const config = require('../config');
const a = require('./assistant');

test('assistant: sends constitution, stores both messages, rejects bad input', async () => {
  const backup = fs.existsSync(a.FILE) ? fs.readFileSync(a.FILE) : null;
  const key = config.GEMINI_API_KEY; config.GEMINI_API_KEY = 'test';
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
    config.GEMINI_API_KEY = key;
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
