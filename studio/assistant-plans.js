'use strict';
// Quarter content plans proposed by the assistant. A plan lists one topic per day for up to
// 14 weeks plus campaigns. The assistant may propose and edit only PROPOSED plans; only the
// client approves (route). Nothing is published or drafted from a plan by this module.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const FILE = path.join(__dirname, '..', 'cache', 'assistant-plans.json');
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
// Fixed week (constitution): the type of each weekday never changes.
const KIND = { mon: 'flight', tue: 'qa', wed: 'flight', thu: 'destination', fri: 'packages', sat: 'engagement', sun: 'qa' };
const TOPIC = 80;
const cut = (s) => String(s == null ? '' : s).trim();

function load() { try { const j = JSON.parse(fs.readFileSync(FILE, 'utf8')); return Array.isArray(j) ? j : []; } catch { return []; } }
function save(list) { fs.mkdirSync(path.dirname(FILE), { recursive: true }); fs.writeFileSync(FILE + '.tmp', JSON.stringify(list, null, 1)); fs.renameSync(FILE + '.tmp', FILE); }
const iso = (d) => d.toISOString().slice(0, 10);

function topic(v, where) {
  const t = cut(v);
  if (!t) throw new Error(`${where}: topic missing`);
  if (t.length > TOPIC) throw new Error(`${where}: topic too long (${t.length}/${TOPIC}), shorten it`);
  return t;
}

function buildWeeks(start, weeks) {
  const d0 = new Date(start + 'T00:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || isNaN(d0) || d0.getUTCDay() !== 1) throw new Error('start must be a Monday (YYYY-MM-DD)');
  if (!Array.isArray(weeks) || weeks.length < 1 || weeks.length > 14) throw new Error('1-14 weeks');
  return weeks.map((w, i) => {
    const from = new Date(d0.getTime() + i * 7 * 864e5);
    const days = {};
    for (const k of DAYS) days[k] = { kind: KIND[k], topic: topic(w && w[k], `week ${i + 1} ${k}`) };
    return { n: i + 1, from: iso(from), to: iso(new Date(from.getTime() + 6 * 864e5)), days };
  });
}

// A destination may repeat (popular ones get several posts and offers), but the same Thursday
// destination needs at least GAP weeks between its appearances (client, 2026-12-26).
const GAP = 4;
function checkGap(weeks) {
  const seen = {};
  for (const w of weeks) {
    const t = w.days.thu.topic.toLowerCase();
    if (seen[t] && w.n - seen[t] < GAP) throw new Error(`same Thursday destination in week ${seen[t]} and ${w.n}: at least ${GAP} weeks apart`);
    seen[t] = w.n;
  }
}

function campaigns(list) {
  if (list == null) return [];
  if (!Array.isArray(list) || list.length > 6) throw new Error('0-6 campaigns');
  return list.map((c, i) => {
    // The client names campaigns (constitution 8); the assistant gives only the occasion.
    const occasion = cut(c && (c.occasion || c.name)); if (!occasion || occasion.length > 60) throw new Error(`campaign ${i + 1}: occasion 1-60`);
    const name = cut(c && c.clientName).slice(0, 60);
    const from = cut(c.from), to = cut(c.to);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || to < from) throw new Error(`campaign ${i + 1}: from/to YYYY-MM-DD`);
    return { occasion, name, from, to, note: cut(c.note).slice(0, 200) };
  });
}

function propose(a) {
  const quarter = cut(a.quarter);
  if (!/^\d{4}-Q[1-4]$/.test(quarter)) throw new Error('quarter like 2027-Q2');
  const weeks = buildWeeks(cut(a.start), a.weeks);
  checkGap(weeks);
  const plan = {
    id: crypto.randomBytes(5).toString('hex'), quarter, start: weeks[0].from, end: weeks[weeks.length - 1].to,
    status: 'proposed', createdAt: new Date().toISOString(), weeks, campaigns: campaigns(a.campaigns),
    sources: (Array.isArray(a.sources) ? a.sources : []).map(cut).filter(Boolean).slice(0, 10), note: cut(a.note).slice(0, 400),
  };
  const list = load();
  for (const p of list) if (p.quarter === quarter && p.status === 'proposed') p.status = 'replaced';
  list.push(plan); save(list);
  return plan;
}

function edit(a) {
  const list = load(); const p = list.find((x) => x.id === cut(a.planId));
  if (!p) throw new Error('plan not found');
  if (p.status !== 'proposed') throw new Error('only a proposed plan can be edited; an approved plan is changed only with a new proposal');
  const changed = [];
  for (const c of Array.isArray(a.changes) ? a.changes : []) {
    const w = p.weeks[Number(c.week) - 1]; const k = cut(c.day);
    if (!w || !DAYS.includes(k)) throw new Error(`no week ${c.week} / day ${k}`);
    const t = topic(c.topic, `week ${c.week} ${k}`);

    if (t !== w.days[k].topic) { changed.push({ week: w.n, day: k, from: w.days[k].topic, to: t }); w.days[k].topic = t; }
  }
  if (a.campaigns !== undefined) { const next = campaigns(a.campaigns); if (JSON.stringify(next) !== JSON.stringify(p.campaigns)) { changed.push({ week: 0, day: 'campaigns', from: p.campaigns.map((x) => x.occasion).join(', '), to: next.map((x) => x.occasion).join(', ') }); p.campaigns = next; } }
  checkGap(p.weeks);
  if (changed.length) { p.updatedAt = new Date().toISOString(); save(list); }
  return { plan: p, changed };
}

function approve(id) {
  const list = load(); const p = list.find((x) => x.id === id);
  if (!p) throw Object.assign(new Error('Plan nicht gefunden'), { status: 404 });
  if (p.status !== 'proposed') throw Object.assign(new Error('Plan ist nicht offen'), { status: 409 });
  for (const q of list) if (q.quarter === p.quarter && q.status === 'approved') q.status = 'replaced';
  p.status = 'approved'; p.approvedAt = new Date().toISOString(); save(list);
  return p;
}

const get = (id) => load().find((x) => x.id === id) || null;
const summary = (p) => ({ planId: p.id, quarter: p.quarter, start: p.start, end: p.end, weeks: p.weeks.length, posts: p.weeks.length * 7, campaigns: p.campaigns.length, status: p.status });

module.exports = { propose, edit, approve, get, summary, list: load, DAYS, KIND, FILE };
