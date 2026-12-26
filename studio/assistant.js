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
const memory = require('./assistant-memory');

// Strongest text model available (client 2026-12-26). It is a preview model, so when it fails or
// disappears the stable FALLBACK answers instead and the client sees no error.
const MODEL = process.env.STUDIO_ASSISTANT_MODEL || 'gemini-3.1-pro-preview';
const FALLBACK = 'gemini-3.8-flash';
const CONSTITUTION = path.join(__dirname, 'assistant', 'CONSTITUTION.md');
const FILE = path.join(__dirname, '..', 'cache', 'assistant-chat.json');
const MAX_MSG = 4000;          // characters per client message
const HISTORY = 40;            // messages sent to the model

// The detailed Q1 plan and dated decisions (CONTENT_STRATEGY.md): read-only background so the
// assistant knows what is planned and decided. The constitution wins on any conflict.
const PLAN = path.join(__dirname, 'CONTENT_STRATEGY.md');
function planText() {
  let t = ''; try { t = fs.readFileSync(PLAN, 'utf8'); } catch { return ''; }
  return 'CONTENT PLAN AND DATED DECISIONS (background; Q1 2027 weekly topics are already planned here - do not repeat them in later plans; '
    + 'on any conflict the constitution above and the newer dated decision win):\n' + t;
}

const stepNote = () => [
  'YOUR NAME: "Media Assistent". You talk to the client in GERMAN only, no Arabic word (the app interface is German only; client 2026-12-26). Post content keeps its own language.',
  'CURRENT APP STATE (step 5): tools list_photos, generate_images, create_draft, edit_draft, propose_time, draft_status, propose_rule, create_flight_draft, edit_flight_draft (Monday/Wednesday flight carousel, prices only from the client), propose_plan, edit_plan, get_plan (quarter plan; before propose_plan check the Foreign Office advice of EVERY destination in it, Gulf states included, with web_search; after propose_plan reply SHORT (what you checked with sources, the main themes, open questions) and do not list the days in the chat, the client sees them on the plan screen; to change a plan use edit_plan with its id, never propose a new one unless asked; plan 3 months ahead, content posts can be made ahead from the approved plan, offer posts only with the client prices on the day), web_search (current facts with sources), create_sat_draft, edit_sat_draft (Saturday guess / this-or-that), create_fri_draft, edit_fri_draft (Friday package offers), create_thu_draft, edit_thu_draft (Thursday destination carousel), create_qa_draft, edit_qa_draft (Tuesday/Sunday question-and-answer template, constitution section 6).',
  `Today is ${new Date().toISOString().slice(0, 10)}. After create_draft, propose a time with propose_time (constitution section 5).`,
  'Use the client\'s texts EXACTLY as given (badges included); never reword them. If the photo he asked for does not exist in list_photos, say so and ask, never pick another one silently.',
    'Use draft_status before editing a draft or saying anything about its state. TikTok is never published from the app.',
  'Photos: library first (list_photos). For a completely NEW image follow constitution 9a exactly:',
  '3 scene ideas -> client picks -> Arabic description of what will and will NOT appear (incl. dark',
  'empty top for the logo and bottom for the headline) -> his approval -> generate_images. Then he picks',
  'a candidate in the app; you receive a message with its photo id; only then create_draft.',
  'create_draft makes ONE single-image post (fixed campaign/greeting template). You cannot schedule or',
  'publish: the client approves and schedules in the preview himself. Never claim otherwise.',
  'For text edits use edit_draft with ONLY the asked field, then tell exactly what changed.',
  'Offers and carousels come in later build steps.',
  'Never suggest outside tools or websites to make images or to publish (red line); the app will do it.',
  'Never show draft ids, photo ids, file names or other technical codes to the client; the app shows cards.',
  'Reply in the language the client writes in (Arabic, German or Kurdish); quoted post texts stay in the post language. Keep replies short.',
  'The photo must clearly express the post topic and the event (e.g. flight delay -> airport or departure board, never an unrelated landscape). Check the photo description in list_photos; if none fits, say so and propose 3 ideas for a new image (section 9a).',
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
  if (!config.STUDIO_ASSISTANT_KEY) throw Object.assign(new Error('Kein KI-Schlüssel'), { status: 503 });
  const list = load();
  list.push({ role: 'user', text, at: new Date().toISOString() });
  const contents = list.slice(-HISTORY).map((m) => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: m.text + (m.drafts && m.drafts.length ? `\n[drafts: ${m.drafts.map((d) => d.draftId).join(', ')}]` : '') + (m.plans && m.plans.length ? `\n[plans: ${m.plans.map((d) => d.planId).join(', ')}]` : '') }] }));
  const system = { parts: [{ text: fs.readFileSync(CONSTITUTION, 'utf8') + '\n\n' + planText() + '\n\n' + stepNote() + '\n\n' + memory.promptText() }] };
  const drafts = [];
  const cands = [];
  const rules = [];
  const plansOut = [];
  let reply = '';
  for (let round = 0; round < 8; round++) {
    const ask = (model) => fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': config.STUDIO_ASSISTANT_KEY },
      body: JSON.stringify({ systemInstruction: system, contents, tools: [{ functionDeclarations: tools.DECLS }], generationConfig: { maxOutputTokens: 16384 } }),
      signal: AbortSignal.timeout(120000),
    });
    let res;
    try { res = await ask(MODEL); } catch (e) { res = { ok: false, status: 'timeout' }; }
    if (!res.ok && MODEL !== FALLBACK) { console.error('studio assistant: model', MODEL, 'HTTP', res.status, '- using', FALLBACK); res = await ask(FALLBACK); }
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
      if (response && response.draftId) {
        const prev = drafts.find((x) => x.draftId === response.draftId);
        if (!prev) drafts.push({ draftId: response.draftId, changed: response.changed || null });
        else if (response.changed) prev.changed = [...(prev.changed || []), ...response.changed];
      }
      if (response && response.candidates) cands.push(...response.candidates);
      if (response && response.planId && !response.error) { const i = plansOut.findIndex((x) => x.planId === response.planId); const e = { planId: response.planId, changed: response.changed || null }; if (i < 0) plansOut.push(e); else plansOut[i] = { ...e, changed: [...(plansOut[i].changed || []), ...(response.changed || [])] }; }
      if (response && response.ruleId) rules.push({ id: response.ruleId, text: response.ruleText });
      answers.push({ functionResponse: { name: p.functionCall.name, response } });
    }
    contents.push({ role: 'user', parts: answers });
  }
  reply = reply.replace(/\[(drafts|plans):[^\]]*\]/g, '').trim();
  if (!reply && cands.length) reply = 'Hier sind die vorgeschlagenen Bilder. Wähl eins aus.';
  if (!reply && drafts.length) reply = 'Der Entwurf ist fertig. Öffne die Vorschau.';
  if (!reply) throw Object.assign(new Error('Leere KI-Antwort'), { status: 502 });
  list.push({ role: 'assistant', text: reply, drafts, cands, rules, plans: plansOut, at: new Date().toISOString() });
  save(list);
  return { reply, messages: list };
}

module.exports = { send, history, clear, MODEL, FILE };
