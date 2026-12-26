// ============================================================
//  studio/assistant.js - in-app assistant chat (step 1: talk only).
//  The approved constitution (studio/assistant/CONSTITUTION.md) is the
//  system instruction of every request. This step has NO tools: the
//  assistant cannot create images, drafts or schedules yet.
//  Conversation is stored in cache/assistant-chat.json (mounted volume).
// ============================================================
const fs = require('fs');
const path = require('path');
const config = require('../config');
const tools = require('./assistant-tools');

const MODEL = process.env.STUDIO_ASSISTANT_MODEL || 'gemini-3.8-flash';
const CONSTITUTION = path.join(__dirname, 'assistant', 'CONSTITUTION.md');
const FILE = path.join(__dirname, '..', 'cache', 'assistant-chat.json');
const MAX_MSG = 4000;          // characters per client message
const HISTORY = 40;            // messages sent to the model

const STEP_NOTE = [
  'CURRENT APP STATE (step 2): you can talk and use the tools list_photos, create_draft, edit_draft.',
  'create_draft makes ONE single-image post (fixed campaign/greeting template, photo from list_photos).',
  'Before create_draft, agree text and photo with the client. You cannot make new images, schedule',
  'or publish: the client sees the preview card and approves and schedules there himself. Never claim',
  'something was published or scheduled. For text edits use edit_draft with ONLY the asked field, then',
  'tell exactly what changed. Offers, carousels and new images come in later build steps.',
  'Never suggest outside tools or websites to make images or to publish (red line); the app will do it.',
  'Never show draft ids, photo ids, file names or other technical codes to the client; the app shows the draft card.',
  'Reply in Arabic only (quoted post texts may be in the post language). Keep replies short.',
].join('\n');

function load() {
  try { const j = JSON.parse(fs.readFileSync(FILE, 'utf8')); return Array.isArray(j) ? j : []; } catch { return []; }
}
function save(list) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(list.slice(-500)));
  fs.renameSync(tmp, FILE);
}

function history() { return load(); }
function clear() { save([]); }

async function send(text, fetchImpl = fetch) {
  text = String(text || '').trim();
  if (!text) throw Object.assign(new Error('Leere Nachricht'), { status: 400 });
  if (text.length > MAX_MSG) throw Object.assign(new Error('Nachricht zu lang'), { status: 400 });
  if (!config.GEMINI_API_KEY) throw Object.assign(new Error('Kein KI-Schlüssel'), { status: 503 });
  const list = load();
  list.push({ role: 'user', text, at: new Date().toISOString() });
  const contents = list.slice(-HISTORY).map((m) => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: m.text + (m.drafts && m.drafts.length ? `\n[drafts: ${m.drafts.map((d) => d.draftId).join(', ')}]` : '') }] }));
  const system = { parts: [{ text: fs.readFileSync(CONSTITUTION, 'utf8') + '\n\n' + STEP_NOTE }] };
  const drafts = [];
  let reply = '';
  for (let round = 0; round < 5; round++) {
    const res = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': config.GEMINI_API_KEY },
      body: JSON.stringify({ systemInstruction: system, contents, tools: [{ functionDeclarations: tools.DECLS }], generationConfig: { maxOutputTokens: 4096 } }),
      signal: AbortSignal.timeout(90000),
    });
    if (!res.ok) { console.error('studio assistant: HTTP', res.status); throw Object.assign(new Error('KI nicht erreichbar'), { status: 502 }); }
    const json = await res.json();
    const content = json?.candidates?.[0]?.content || { parts: [] };
    const parts = content.parts || [];
    const callsHere = parts.filter((p) => p.functionCall);
    if (!callsHere.length) { reply = parts.filter((p) => !p.thought).map((p) => p.text || '').join('').trim(); break; }
    contents.push({ role: 'model', parts });
    const answers = [];
    for (const p of callsHere) {
      let response;
      try { response = await tools.call(p.functionCall.name, p.functionCall.args); }
      catch (e) { response = { error: e.message }; }
      if (response && response.draftId) drafts.push({ draftId: response.draftId, changed: response.changed || null });
      answers.push({ functionResponse: { name: p.functionCall.name, response } });
    }
    contents.push({ role: 'user', parts: answers });
  }
  reply = reply.replace(/\[drafts:[^\]]*\]/g, '').trim();
  if (!reply && drafts.length) reply = 'جهّزت المسودة. افتح المعاينة لتراها.';
  if (!reply) throw Object.assign(new Error('Leere KI-Antwort'), { status: 502 });
  list.push({ role: 'assistant', text: reply, drafts, at: new Date().toISOString() });
  save(list);
  return { reply, messages: list };
}

module.exports = { send, history, clear, MODEL, FILE };
