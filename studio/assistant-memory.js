// ============================================================
//  studio/assistant-memory.js - what the assistant learns (step 5, constitution 12).
//  Events: the client's decisions (approved / rejected + reason, text corrections,
//  rejected images + reason). Rules: lessons the assistant PROPOSES; only rules the
//  client approved are given to the model, and they never override the constitution.
//  Stored in cache/assistant-memory.json (mounted volume, not in git).
// ============================================================
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const FILE = path.join(__dirname, '..', 'cache', 'assistant-memory.json');
const KINDS = ['approved', 'rejected', 'text_corrected', 'image_rejected', 'image_kept'];
const cut = (s, n) => String(s == null ? '' : s).trim().slice(0, n);

function load() {
  try { const j = JSON.parse(fs.readFileSync(FILE, 'utf8')); return { events: j.events || [], rules: j.rules || [] }; } catch { return { events: [], rules: [] }; }
}
function save(m) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  m.events = m.events.slice(-1000);
  fs.writeFileSync(FILE + '.tmp', JSON.stringify(m)); fs.renameSync(FILE + '.tmp', FILE);
}

function record(kind, data = {}) {
  if (!KINDS.includes(kind)) throw new Error('bad kind');
  const m = load();
  m.events.push({ kind, at: new Date().toISOString(), draftId: cut(data.draftId, 20) || undefined, title: cut(data.title, 120) || undefined,
    reason: cut(data.reason, 300) || undefined, from: cut(data.from, 600) || undefined, to: cut(data.to, 600) || undefined, image: cut(data.image, 300) || undefined });
  save(m);
}

/** The assistant proposes a lesson; it is only a proposal until the client approves it. */
function proposeRule(text, why) {
  const t = cut(text, 300); if (t.length < 8) throw new Error('rule text too short');
  const m = load();
  if (m.rules.some((r) => r.text === t && r.status !== 'declined')) throw new Error('rule already exists or is proposed');
  const r = { id: crypto.randomBytes(5).toString('hex'), text: t, why: cut(why, 300), status: 'proposed', at: new Date().toISOString() };
  m.rules.push(r); save(m);
  return r;
}

function decideRule(id, approve) {
  const m = load(); const r = m.rules.find((x) => x.id === id);
  if (!r) throw new Error('not found');
  if (r.status !== 'proposed') throw new Error('already decided');
  r.status = approve ? 'approved' : 'declined'; r.decidedAt = new Date().toISOString();
  save(m); return r;
}

/** Text for the system instruction: approved rules + the latest decisions. */
function promptText() {
  const m = load();
  const rules = m.rules.filter((r) => r.status === 'approved');
  const ev = m.events.slice(-40);
  if (!rules.length && !ev.length) return '';
  const line = (e) => `- ${e.at.slice(0, 10)} ${e.kind}${e.title ? ` "${e.title}"` : ''}${e.reason ? ` reason: ${e.reason}` : ''}${e.from ? ` from: "${e.from}"` : ''}${e.to ? ` to: "${e.to}"` : ''}${e.image ? ` image: ${e.image}` : ''}`;
  return ['APP MEMORY (read before every task; never overrides the constitution or its red lines):',
    rules.length ? 'Client-approved learned rules:\n' + rules.map((r) => `- ${r.text}`).join('\n') : 'No learned rules yet.',
    ev.length ? 'Latest client decisions:\n' + ev.map(line).join('\n') : '',
    'When the same correction or rejection reason repeats (2+ times), propose ONE short rule with propose_rule. Never treat a proposal as approved.'].filter(Boolean).join('\n');
}

const list = () => load();
module.exports = { record, proposeRule, decideRule, promptText, list, FILE };
