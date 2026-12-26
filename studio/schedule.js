// ============================================================
//  studio/schedule.js — planned posts (date/time per language and
//  platform), stored inside each draft as
//    draft.schedule[lang][platform] = { at, caption, tiktok?, state, error?, setAt }
//  state: 'planned' (waiting) or 'failed' (tried once, reason kept).
//  A minute timer in routes.js publishes due entries with the same
//  code as the "publish now" button. Nothing here talks to a network.
// ============================================================

const PLATFORMS = ['facebook', 'instagram', 'igstory', 'fbstory', 'tiktok', 'google']; // *story = 9:16 slides as stories
const MAX_AHEAD_MS = 185 * 24 * 3600 * 1000; // up to about 6 months ahead (campaigns)
const LATE_MS = 10 * 60 * 1000; // published more than 10 min after the planned time = late

function entries(draft) {
  const out = [];
  for (const [lang, byPlatform] of Object.entries((draft && draft.schedule) || {})) {
    for (const [platform, e] of Object.entries(byPlatform || {})) if (e && e.at) out.push({ lang, platform, ...e });
  }
  return out;
}

/** Validate and add one planned entry (mutates the draft). Returns the entry. */
function plan(draft, { lang, platform, at, caption, tiktok }, now = Date.now()) {
  if (!PLATFORMS.includes(platform)) throw new Error('bad platform');
  if (!draft || draft.status !== 'approved') throw new Error('Erst freigeben, dann planen');
  if (!(draft.versions || []).some((v) => v.lang === lang)) throw new Error('bad lang');
  if (((draft.published || {})[lang] || {})[platform]) throw new Error('Schon veröffentlicht');
  const t = Date.parse(at);
  if (!Number.isFinite(t) || typeof at !== 'string' || at.length > 40) throw new Error('bad time');
  if (t < now + 60 * 1000) throw new Error('Zeitpunkt muss in der Zukunft liegen');
  if (t > now + MAX_AHEAD_MS) throw new Error('Höchstens 6 Monate im Voraus');
  if (typeof caption !== 'string' || !caption.trim() || caption.length > 4000) throw new Error('bad caption');
  if (platform === 'tiktok' && !(tiktok && typeof tiktok === 'object' && typeof tiktok.privacy === 'string')) throw new Error('bad tiktok options');
  const e = { at: new Date(t).toISOString(), caption, state: 'planned', setAt: new Date(now).toISOString() };
  if (platform === 'tiktok') {
    e.tiktok = {
      title: String(tiktok.title || '').slice(0, 90), privacy: tiktok.privacy, allowComments: !!tiktok.allowComments,
      brandOrganic: !!tiktok.brandOrganic, brandContent: !!tiktok.brandContent,
    };
  }
  draft.schedule = draft.schedule || {};
  draft.schedule[lang] = { ...(draft.schedule[lang] || {}), [platform]: e };
  return e;
}

/** Remove one entry, or every entry of a language (platform omitted), or all (lang omitted). */
function cancel(draft, lang, platform) {
  if (!draft || !draft.schedule) return false;
  let changed = false;
  for (const l of Object.keys(draft.schedule)) {
    if (lang && l !== lang) continue;
    for (const p of Object.keys(draft.schedule[l] || {})) {
      if (platform && p !== platform) continue;
      delete draft.schedule[l][p];
      changed = true;
    }
    if (!Object.keys(draft.schedule[l] || {}).length) delete draft.schedule[l];
  }
  return changed;
}

/** Entries whose time has come, oldest first. */
function due(drafts, now = Date.now()) {
  const out = [];
  for (const d of drafts) for (const e of entries(d)) if (e.state === 'planned' && Date.parse(e.at) <= now) out.push({ id: d.id, ...e });
  return out.sort((a, b) => a.at.localeCompare(b.at));
}

function markFailed(draft, lang, platform, error) {
  const e = ((draft.schedule || {})[lang] || {})[platform];
  if (!e) return false;
  e.state = 'failed';
  e.error = String(error || 'Fehler').slice(0, 300);
  e.triedAt = new Date().toISOString();
  return true;
}

/** Calendar rows for one month ("YYYY-MM"): planned, failed and published posts. */
function month(drafts, ym) {
  const rows = [];
  const label = (d, lang) => {
    const v = (d.versions || []).find((x) => x.lang === lang) || {};
    return String(v.caption || '').split('\n').map((s) => s.trim()).find(Boolean)?.slice(0, 60) || d.id;
  };
  for (const d of drafts) {
    for (const e of entries(d)) {
      if (e.at.slice(0, 7) === ym) rows.push({ id: d.id, lang: e.lang, platform: e.platform, at: e.at, state: e.state, error: e.error || '', title: label(d, e.lang) });
    }
    for (const [lang, byPlatform] of Object.entries(d.published || {})) {
      for (const [platform, p] of Object.entries(byPlatform || {})) {
        if (p && p.at && p.at.slice(0, 7) === ym) {
          rows.push({ id: d.id, lang, platform, at: p.at, state: 'published', url: p.url || '', late: !!p.late, privacy: p.privacy || '', title: label(d, lang) });
        }
      }
    }
  }
  return rows.sort((a, b) => a.at.localeCompare(b.at));
}

module.exports = { PLATFORMS, LATE_MS, entries, plan, cancel, due, markFailed, month };
