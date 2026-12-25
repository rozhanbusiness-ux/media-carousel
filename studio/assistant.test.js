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
