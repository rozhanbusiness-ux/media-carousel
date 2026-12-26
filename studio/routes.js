// ============================================================
//  studio/routes.js — studio API + page (added to the existing app
//  with one line in server.js). Protected by the same Nginx login as
//  the rest of Carousel. Inputs are validated; publishing to the
//  company's Facebook Page / Instagram happens only on the client's
//  click + confirmation (studio/meta.js); everything else is manual.
// ============================================================

const path = require('path');
const express = require('express');
const store = require('./store');
const music = require('./music');
const ownOffers = require('./own-offers');
const covers = require('./covers');
const bank = require('./bank');
const { FEATURES, BOARD_KEYS } = require('./packages');
const { createBundleDraft, createPickedDraft, offerChoices, createPackageDraft, saveToLibrary, deleteDraft, createDailyDraft, createManualDraft, regenerate } = require('./planner');
const { STYLES } = require('./render');
const { getFlightOffers } = require('./offers');
const meta = require('./meta');
const tiktok = require('./tiktok');
const google = require('./google');
const pub = require('./pub');
const schedule = require('./schedule');
const { downscaleJpeg } = require('../src/render');

// 1080 px wide copies of output/ images for TikTok (made once, then reused).
async function tiktokCopies(files) {
  const fsx = require('fs');
  const out = path.join(__dirname, '..', 'output');
  const copies = [];
  for (const f of files) {
    const name = f.replace(/\.jpe?g$/i, '') + '-tt1080.jpg';
    const target = path.join(out, name);
    if (!fsx.existsSync(target)) {
      const buf = await downscaleJpeg(fsx.readFileSync(path.join(out, f)), 1080);
      fsx.writeFileSync(target, buf);
    }
    copies.push(name);
  }
  return copies;
}

const ID = /^[a-f0-9]{12}$/;
const LANG_SET = ['de', 'ar', 'ckb'];
const cleanMonth = (v) => (typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v) ? v : '');
const cleanLangs = (v) => (Array.isArray(v) && v.length && v.length <= 3 && v.every((l) => LANG_SET.includes(l)) ? [...new Set(v)] : null);
let generating = false;
let publishing = false;
let bundleJob = { running: false, error: null, id: null };
let aiJob = { running: false, error: null, done: 0, total: 0, id: null };

module.exports = function mountStudio(app) {
  const router = express.Router();

  // ?all=1 for the archive (every post, newest first); the default list stays short.
  router.get('/drafts', (req, res) => res.json(req.query.all === '1' ? store.listDrafts() : store.listDrafts().slice(0, 30)));
  router.get('/ai-status', (req, res) => res.json(require('./ai-status').get()));
  // Output format for the whole studio: 'story' (status/stories only) or 'feed' (+ square post).
  router.get('/format', (req, res) => res.json({ format: require('./format').get() }));
  router.put('/format', (req, res) => {
    try { res.json({ format: require('./format').set((req.body || {}).format) }); }
    catch { res.status(400).json({ error: 'bad format' }); }
  });

  router.get('/offers', async (req, res) => {
    try { res.json(await getFlightOffers()); } catch { res.status(502).json({ error: 'offers unavailable' }); }
  });

  // Today's offers of one kind for the "choose offer" list: [{ key, label, price }].
  router.get('/offer-choices', async (req, res) => {
    try { res.json(await offerChoices(req.query.kind === 'package' ? 'package' : 'flight', cleanMonth(req.query.month))); }
    catch { res.status(502).json({ error: 'offers unavailable' }); }
  });

  // New app "Foto oder PDF": read the offer type and fields; nothing is created (the client confirms first).
  router.post('/extract', async (req, res) => {
    const file = (req.body || {}).file;
    if (typeof file !== 'string' || file.length > 14000000) return res.status(400).json({ error: 'Datei fehlt oder zu groß.' });
    try { res.json(await require('./extract').extractOffer(file)); }
    catch (err) { console.error('studio extract:', err.message); res.status(500).json({ error: err.message }); }
  });

  // "Mehrere Angebote": 2-6 offers of ONE kind (flight or package) in one post.
  router.post('/drafts/bundle', async (req, res) => {
    const { kind, keys, langs, style, theme, month, coverKeyword } = req.body || {};
    if (!['flight', 'package'].includes(kind)) return res.status(400).json({ error: 'bad kind' });
    if (!Array.isArray(keys) || keys.length < 2 || keys.length > 6 || !keys.every((k) => typeof k === 'string' && /^[A-Za-z0-9-]{3,40}$/.test(k)) || new Set(keys).size !== keys.length) {
      return res.status(400).json({ error: 'Bitte 2 bis 6 verschiedene Angebote wählen.' });
    }
    if (generating) return res.status(429).json({ error: 'already generating' });
    // Runs in the background: 6 offers can take longer than the Nginx
    // timeout (180 s), so the page polls /drafts/bundle/status instead.
    generating = true;
    bundleJob = { running: true, error: null, id: null };
    createBundleDraft({ kind, keys, style: typeof style === 'string' ? style : undefined, theme: typeof theme === 'string' ? theme : undefined, coverKeyword: typeof coverKeyword === 'string' ? coverKeyword : '', month: cleanMonth(month), langs: cleanLangs(langs) })
      .then((draft) => { bundleJob = { running: false, error: null, id: draft && draft.id }; })
      .catch((err) => { console.error('studio bundle:', err.message); bundleJob = { running: false, error: err.message, id: null }; })
      .finally(() => { generating = false; });
    res.status(202).json({ started: true });
  });

  router.get('/drafts/bundle/status', (req, res) => res.json(bundleJob));
  router.get('/drafts/ai-photos/status', (req, res) => res.json(aiJob));
  // City library (client 2026-11-21): photos of each city by subject, filled once and reused.
  let libJob = { running: false, error: null, key: null, subject: null };
  // City library (client 2026-11-24: simpler screen): cities as buttons with counts, photos per
  // subject with place name and delete; one style only; 'TRAVEL' holds the covers of mixed posts.
  router.get('/city-library', (req, res) => {
    const lib = require('./ai-library'); const img = require('./image'); const subj = require('./subjects');
    const counts = lib.counts();
    const cities = [{ key: 'TRAVEL', name: '✈️ Cover (mehrere Ziele)', ids: ['cover'] }, ...subj.CITIES.map((c) => ({ key: c.key, name: c.name, ids: img.subjectIds() }))];
    res.json({ job: libJob, cities: cities.map((c) => ({ key: c.key, name: c.name, count: counts[c.key] || 0,
      subjects: c.ids.map((id) => ({ id, files: lib.list(c.key, id).map((x) => ({ file: x.file, place: x.place })) })) })) });
  });
  router.post('/city-library/generate', (req, res) => {
    const { key, subject } = req.body || {};
    const city = require('./subjects').CITIES.find((c) => c.key === key);
    const travel = key === 'TRAVEL' && subject === 'cover';
    if (!travel && (!city || !require('./image').subjectIds().includes(subject))) return res.status(400).json({ error: 'bad request' });
    if (libJob.running) return res.status(429).json({ error: 'Es wird schon ein Foto erzeugt.' });
    libJob = { running: true, error: null, key, subject };
    const lib = require('./ai-library'); const img = require('./image');
    (travel ? img.generateTravelCover(lib.list('TRAVEL').length).then((dataUri) => ({ dataUri, place: null }))
      : img.generateSubjectPhoto({ kind: 'flight', to: city.place, country: city.country }, undefined, subject))
      .then(({ dataUri, place }) => { lib.save(key, dataUri, subject, place); libJob = { ...libJob, running: false }; })
      .catch((err) => { console.error('studio city library:', err.message); libJob = { ...libJob, running: false, error: err.message }; });
    res.status(202).json({ started: true });
  });
  router.post('/city-library/purge-old', (req, res) => {
    try { require('./places').clear(); res.json({ deleted: require('./ai-library').purgeOld() }); } catch (err) { res.status(500).json({ error: err.message }); }
  });
  router.delete('/library/:file', (req, res) => {
    try { require('./ai-library').remove(req.params.file); res.json({ ok: true }); } catch (err) { res.status(400).json({ error: err.message }); }
  });
  // Saved library photo (file name validated against the library pattern; no paths).
  router.get('/library/:file', (req, res) => {
    const p = require('./ai-library').fileOf(req.params.file);
    if (!p) return res.status(400).end();
    res.set('Cache-Control', 'private, max-age=86400').sendFile(p, (err) => { if (err && !res.headersSent) res.status(404).end(); });
  });

  // One chosen offer of one kind (key from /offer-choices).
  router.post('/drafts/pick', async (req, res) => {
    const { kind, key, langs, month } = req.body || {};
    if (!['flight', 'package'].includes(kind) || typeof key !== 'string' || !/^[A-Za-z0-9-]{3,40}$/.test(key)) return res.status(400).json({ error: 'bad request' });
    if (generating) return res.status(429).json({ error: 'already generating' });
    generating = true;
    try { res.json(await createPickedDraft({ kind, key, month: cleanMonth(month), langs: cleanLangs(langs) })); }
    catch (err) { console.error('studio pick draft:', err.message); res.status(500).json({ error: err.message }); }
    finally { generating = false; }
  });

  // Package draft (hotel + flight), on demand.
  router.post('/drafts/package', async (req, res) => {
    if (generating) return res.status(429).json({ error: 'already generating' });
    generating = true;
    try { res.json(await createPackageDraft({ langs: cleanLangs((req.body || {}).langs) })); }
    catch (err) { console.error('studio package draft:', err.message); res.status(500).json({ error: err.message }); }
    finally { generating = false; }
  });

  // Create today's (or a given day's) draft. One generation at a time.
  router.post('/drafts', async (req, res) => {
    if (generating) return res.status(429).json({ error: 'already generating' });
    const day = typeof req.body.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.date) ? new Date(req.body.date + 'T12:00:00') : new Date();
    generating = true;
    try {
      const langs = cleanLangs(req.body.langs);
      // Only the flight draft: packages are chosen explicitly ("Art: Paket"), and every draft costs AI photos.
      res.json(await createDailyDraft({ date: day, langs, month: cleanMonth(req.body.month) }));
    } catch (err) {
      console.error('studio draft:', err.message);
      res.status(500).json({ error: err.message });
    } finally {
      generating = false;
    }
  });

  // Manual river/sea cruise, holiday home or hotel (entered by hand or read from a file in the new app).
  router.post('/manual-extra', async (req, res) => {
    const b = req.body || {};
    const text = (v, min, max) => typeof v === 'string' && v.trim().length >= min && v.length <= max && !/[<>{}]/.test(v);
    const int = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
    const money = (v) => v === null || v === undefined || v === '' || (Number(v) > 0 && Number(v) < 100000);
    const iso = (v) => v === '' || v === undefined || (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)));
    const photoOk = !b.photo || (typeof b.photo === 'string' && b.photo.length < 12000000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(b.photo));
    const id = require('crypto').randomBytes(4).toString('hex');
    let offer = null;
    if (b.kind === 'cruise' && text(b.ship, 2, 80) && text(b.river, 2, 60) && text(b.route, 2, 120) && int(b.nights, 1, 60)
      && iso(b.startDate) && (b.board === '' || Object.hasOwn(BOARD_KEYS, b.board)) && Number(b.price) > 0 && Number(b.price) < 100000) {
      offer = { kind: 'cruise', key: 'c-' + id, to: { code: '', name: b.river.trim() }, ship: b.ship.trim(), route: b.route.trim(),
        nights: b.nights, startDate: b.startDate || '', board: b.board, price: Number(b.price), country: '', sea: b.sea === true };
    }
    // Hotel without flight (new app): the package card, written by code like the specials packages.
    if (b.kind === 'hotel' && text(b.hotel, 2, 120) && text(b.city, 2, 60) && text(b.country, 2, 60) && int(b.stars, 0, 6) && int(b.nights, 1, 60)
      && (b.board === '' || Object.hasOwn(BOARD_KEYS, b.board)) && Number(b.price) > 0 && Number(b.price) < 100000) {
      const BOARD_DE = { none: 'Nur Übernachtung', breakfast: 'Frühstück', half: 'Halbpension', full: 'Vollpension', all: 'All Inclusive' };
      offer = { kind: 'package', key: 'mh-' + id, to: { code: '', name: b.city.trim() }, region: '', country: b.country.trim(), hotel: b.hotel.trim(),
        stars: b.stars, nights: b.nights, details: BOARD_DE[b.board] || '', price: Number(b.price), image: null };
    }
    const feats = Array.isArray(b.features) ? b.features : [];
    if (b.kind === 'home' && text(b.home, 2, 80) && text(b.place, 2, 60) && (b.country === '' || text(b.country, 2, 60))
      && int(b.persons, 1, 40) && int(b.bedrooms, 0, 20) && (b.nights === null || int(b.nights, 1, 60))
      && feats.length <= 6 && feats.every((f) => typeof f === 'string' && Object.hasOwn(FEATURES, f)) && money(b.priceNight) && money(b.priceTotal)
      && (Number(b.priceNight) > 0 || (Number(b.priceTotal) > 0 && b.nights))) {
      offer = { kind: 'home', key: 'h-' + id, to: { code: '', name: b.place.trim() }, country: (b.country || '').trim(), home: b.home.trim(),
        persons: b.persons, bedrooms: b.bedrooms, nights: b.nights || null, features: [...new Set(feats)],
        priceNight: Number(b.priceNight) || 0, priceTotal: Number(b.priceTotal) || 0, price: Number(b.priceNight) || Number(b.priceTotal) };
    }
    if (!offer || !photoOk) return res.status(400).json({ error: 'invalid offer data' });
    if (generating) return res.status(429).json({ error: 'already generating' });
    generating = true;
    try { res.json(await createManualDraft({ offer, style: 'flight', photo: b.photo || null, langs: cleanLangs(b.langs) })); }
    catch (err) { console.error('studio manual extra:', err.message); res.status(500).json({ error: err.message }); }
    finally { generating = false; }
  });

  // Manual offer (typed in, or extracted from a screenshot/PDF in the page first).
  router.post('/manual', async (req, res) => {
    const b = req.body || {};
    const name = (v) => typeof v === 'string' && v.trim().length >= 2 && v.length <= 60 && !/[<>{}]/.test(v);
    const code = (v) => v === undefined || v === '' || /^[A-Z]{3}$/.test(v);
    const iso = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
    const price = Number(b.price);
    const photoOk = b.photo === undefined || b.photo === null || b.photo === ''
      || (typeof b.photo === 'string' && b.photo.length < 12000000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(b.photo));
    if (!name(b.fromName) || !name(b.toName) || !code(b.fromCode) || !code(b.toCode) || !iso(b.departureDate)
      || !(b.returnDate === '' || iso(b.returnDate)) || !(price > 0 && price < 100000)
      || !(b.airline === undefined || b.airline === '' || name(b.airline)) || !(b.style === undefined || b.style === '' || STYLES.includes(b.style)) || !photoOk) {
      return res.status(400).json({ error: 'invalid offer data' });
    }
    if (generating) return res.status(429).json({ error: 'already generating' });
    generating = true;
    try {
      const offer = {
        kind: 'flight',
        from: { name: b.fromName.trim(), code: b.fromCode || '' }, to: { name: b.toName.trim(), code: b.toCode || '' },
        departureDate: b.departureDate, returnDate: b.returnDate || null, airline: b.airline || null, price,
      };
      res.json(await createManualDraft({ offer, style: b.style || null, photo: b.photo || null, langs: cleanLangs(b.langs) }));
    } catch (err) {
      console.error('studio manual:', err.message);
      res.status(500).json({ error: err.message });
    } finally {
      generating = false;
    }
  });

  // Regenerate one part: { what: 'photo'|'text'|'all'|'style'|'langs'|'photo-upload', value }
  router.post('/drafts/:id/regenerate', async (req, res) => {
    if (!ID.test(req.params.id)) return res.status(400).json({ error: 'bad id' });
    const draft = store.getDraft(req.params.id);
    if (!draft) return res.status(404).json({ error: 'not found' });
    const { what, value } = req.body || {};
    if (!['offer-next', 'offer-pick', 'photo', 'photo-pick', 'photo-auto', 'photo-ai', 'text', 'all', 'style', 'langs', 'photo-upload', 'bundle-photos', 'bundle-photo-pick', 'bundle-photo-upload', 'bundle-photo-ai', 'bundle-photo-ai-all', 'bundle-lib-save', 'bundle-lib-list', 'bundle-lib-pick', 'bundle-hook-ai', 'bundle-hook-set'].includes(what)) return res.status(400).json({ error: 'bad request' });
    if (what === 'bundle-hook-set' && !(value && typeof value === 'object' && Object.values(value).every((v) => typeof v === 'string' && v.length <= 80))) return res.status(400).json({ error: 'bad hook' });
    if (what.startsWith('bundle-hook') && !draft.bundle) return res.status(400).json({ error: 'bad request' });
    if (what === 'photo-upload' && !(typeof value === 'string' && value.length < 12000000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(value))) {
      return res.status(400).json({ error: 'bad image' });
    }
    if (what === 'offer-pick' && !(typeof value === 'string' && /^[A-Za-z0-9-]{3,40}$/.test(value))) return res.status(400).json({ error: 'bad offer' });
    const pid = (id) => (Number.isInteger(id) && id > 0 && id < 1e12) || (typeof id === 'string' && /^pb:\d{1,12}$/.test(id));
    if (what === 'photo-pick' && !pid(value)) return res.status(400).json({ error: 'bad photo' });
    const slot = (n) => Number.isInteger(n) && n >= -1 && n < 6;
    if (what === 'bundle-photos' && !slot(value)) return res.status(400).json({ error: 'bad slide' });
    if (['bundle-lib-save', 'bundle-lib-list'].includes(what) && !slot(value)) return res.status(400).json({ error: 'bad slide' });
    if (what === 'bundle-lib-pick' && !(value && slot(value.n) && typeof value.file === 'string' && require('./ai-library').FILE.test(value.file))) return res.status(400).json({ error: 'bad photo' });
    if (what === 'bundle-photo-ai' && !slot(value)) return res.status(400).json({ error: 'bad slide' });
    if (what === 'bundle-photo-pick' && !(value && slot(value.n) && pid(value.id))) return res.status(400).json({ error: 'bad photo' });
    if (what === 'bundle-photo-upload' && !(value && slot(value.n) && typeof value.data === 'string' && value.data.length < 12000000
      && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(value.data))) return res.status(400).json({ error: 'bad image' });
    if (generating) return res.status(429).json({ error: 'already generating' });
    // Any change to the post cancels its plans: nothing is published that was not reviewed.
    if (!['bundle-lib-list', 'bundle-lib-save'].includes(what) && schedule.cancel(draft)) store.upsertDraft(draft);
    generating = true;
    if (what === 'bundle-photo-ai-all') {
      if (!draft.bundle) { generating = false; return res.status(400).json({ error: 'bad request' }); }
      // Background job (6 AI photos take minutes, longer than the Nginx timeout); the page polls.
      aiJob = { running: true, error: null, done: 0, total: draft.offers.length + 1, id: draft.id };
      regenerate(draft, what, (done, total) => { aiJob = { ...aiJob, done, total }; })
        .then(() => { aiJob = { ...aiJob, running: false }; })
        .catch((err) => { console.error('studio bundle ai:', err.message); aiJob = { ...aiJob, running: false, error: err.message }; })
        .finally(() => { generating = false; });
      return res.status(202).json({ started: true });
    }
    try { res.json(await regenerate(draft, what, value)); }
    catch (err) { console.error('studio regenerate:', err.message); res.status(500).json({ error: err.message }); }
    finally { generating = false; }
  });

  // Approve / reject / edit a caption.
  router.patch('/drafts/:id', (req, res) => {
    if (!ID.test(req.params.id)) return res.status(400).json({ error: 'bad id' });
    const draft = store.getDraft(req.params.id);
    if (!draft) return res.status(404).json({ error: 'not found' });
    const { status, lang, caption } = req.body || {};
    if (status !== undefined) {
      if (!['pending', 'approved', 'rejected'].includes(status)) return res.status(400).json({ error: 'bad status' });
      draft.status = status;
      draft.decidedAt = new Date().toISOString();
      if (draft.source === 'assistant' && status !== 'pending') require('./assistant-memory').record(status, { draftId: draft.id, title: draft.assistant && draft.assistant.title, reason: (req.body || {}).reason });
      if (status !== 'approved') schedule.cancel(draft); // only approved posts stay planned
      if (status === 'approved') {
        try { saveToLibrary(draft); } catch (err) { console.error('studio library:', err.message); }
      }
    }
    if (caption !== undefined) {
      const v = draft.versions.find((x) => x.lang === lang);
      if (!v || typeof caption !== 'string' || caption.length > 2200) return res.status(400).json({ error: 'bad caption' });
      if (v.caption !== caption) schedule.cancel(draft, lang); // changed text: plan again after review
      if (v.caption !== caption && draft.source === 'assistant') require('./assistant-memory').record('text_corrected', { draftId: draft.id, title: draft.assistant && draft.assistant.title, reason: 'client edited the caption in the preview', from: v.caption, to: caption });
      v.caption = caption;
      if (draft.texts && draft.texts[lang]) draft.texts[lang].caption = caption;
    }
    res.json(store.upsertDraft(draft));
  });

  // Publish one language version to the company's Facebook Page or Instagram account.
  // Only on the client's click + confirmation; only approved drafts; never twice.
  router.get('/meta-status', (req, res) => res.json({ configured: meta.configured() }));

  // TikTok (studio/tiktok.js): connect the company account once, then post photo carousels.
  router.get('/tiktok/status', (req, res) => res.json(tiktok.status()));
  router.get('/tiktok/connect', (req, res) => {
    try { res.redirect(tiktok.authorizeUrl()); } catch (err) { res.status(503).send(err.message); }
  });
  router.get('/tiktok/callback', async (req, res) => {
    const back = (msg) => res.redirect('/studio?tiktok=' + encodeURIComponent(msg));
    if (req.query.error) return back('abgebrochen');
    try { await tiktok.handleCallback({ code: req.query.code, state: req.query.state }); back('verbunden'); } catch (err) {
      console.error('studio tiktok login:', err.message);
      back('fehler');
    }
  });
  // Google Business Profile (studio/google.js): connect the company account once.
  router.get('/google/status', (req, res) => res.json(google.status()));
  router.get('/google/connect', (req, res) => {
    try { res.redirect(google.authorizeUrl()); } catch (err) { res.status(503).send(err.message); }
  });
  router.get('/google/callback', async (req, res) => {
    const back = (msg) => res.redirect('/studio/app?google=' + encodeURIComponent(msg) + '#konten');
    if (req.query.error) return back('abgebrochen');
    try { await google.handleCallback({ code: req.query.code, state: req.query.state }); back('verbunden'); } catch (err) {
      console.error('studio google login:', err.message);
      back('fehler');
    }
  });
  router.post('/google/disconnect', async (req, res) => { await google.disconnect(); res.json({ ok: true }); });
  router.post('/tiktok/disconnect', (req, res) => { tiktok.disconnect(); res.json({ ok: true }); });
  router.get('/tiktok/creator', async (req, res) => {
    try { res.json(await tiktok.creatorInfo()); } catch (err) { res.status(502).json({ error: err.message }); }
  });
  // One publish, used by the button ("now") and by the schedule timer. Throws with a
  // status code on refusals; checks approval, readiness and "never twice" every time.
  const PLATFORM_NAME = { facebook: 'Facebook', instagram: 'Instagram', igstory: 'Instagram-Story', fbstory: 'Facebook-Story', tiktok: 'TikTok', google: 'Google' };
  const platformReady = (p) => (p === 'tiktok' ? tiktok.status().connected : p === 'google' ? google.status().connected : meta.configured());
  const publicBase = () => (process.env.STUDIO_PUBLIC_URL || 'https://carousel.media-travels.com').replace(/\/+$/, '');
  // Google: the post text without hashtags (they have no use there).
  const googleText = (t) => (typeof t === 'string' ? t.replace(/(^|\s)#\p{L}[\p{L}\p{N}_]*/gu, '$1').replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim() : t);
  const refuse = (status, error, extra) => Object.assign(new Error(error), { status, extra });
  async function publishVersion(id, lang, platform, caption, tt) {
    if (!LANG_SET.includes(lang) || !schedule.PLATFORMS.includes(platform)) throw refuse(400, 'bad request');
    if (platform === 'google' && lang !== 'de') throw refuse(400, 'Google-Beiträge nur auf Deutsch');
    const max = platform === 'tiktok' ? tiktok.DESC_MAX : platform === 'google' ? google.SUMMARY_MAX : meta.CAPTION_MAX;
    if (typeof caption !== 'string' || !caption.trim()) throw refuse(400, 'bad caption');
    const text = platform === 'google' ? googleText(caption) : caption; // what the platform receives
    if (!text || text.length > max) throw refuse(400, 'bad caption');
    if (!platformReady(platform)) throw refuse(503, `${PLATFORM_NAME[platform]} ist nicht eingerichtet`);
    if (platform === 'tiktok' && (!tt || typeof tt !== 'object')) throw refuse(400, 'bad request');
    const draft = store.getDraft(id);
    if (!draft) throw refuse(404, 'not found');
    if (draft.status !== 'approved') throw refuse(409, 'Erst freigeben, dann veröffentlichen');
    const v = draft.versions.find((x) => x.lang === lang);
    if (!v) throw refuse(404, 'not found');
    const done = ((draft.published || {})[lang] || {})[platform];
    if (done) throw refuse(409, 'Schon veröffentlicht', done);
    const isStory = platform === 'igstory' || platform === 'fbstory';
    const size = isStory ? 'story' : v.files.some((f) => f.size === 'square') ? 'square' : 'portrait';
    const files = v.files.filter((f) => f.size === size).sort((a, b) => a.slide - b.slide).map((f) => path.basename(f.url));
    if (!files.length) throw refuse(400, isStory ? 'Keine Story-Bilder' : 'Kein Beitragsbild (nur Story)');
    if (publishing) throw refuse(429, 'busy');
    publishing = true;
    const tokens = [];
    try {
      let result;
      if (platform === 'facebook') result = await meta.publishFacebook(files, caption);
      else if (platform === 'fbstory') result = await meta.publishFacebookStory(files);
      else if (platform === 'google') { // one image only (the first slide) until its own template exists
        tokens.push(pub.create(files[0]));
        result = await google.publishPost(`${publicBase()}/pub/${tokens[0]}.jpg`, text);
        tokens.length = 0; // Google may fetch the image after answering: let the one-hour link expire by itself
      }
      else {
        const base = publicBase();
        // TikTok accepts photos up to 1080 px wide; our slides are rendered at 2x.
        const sent = platform === 'tiktok' ? await tiktokCopies(files) : files;
        for (const f of sent) tokens.push(pub.create(f));
        const urls = tokens.map((t) => `${base}/pub/${t}.jpg`);
        if (platform === 'instagram') result = await meta.publishInstagram(files, urls, caption);
        else if (platform === 'igstory') result = await meta.publishInstagramStory(files, urls);
        else {
          result = await tiktok.publishPhotos(sent, urls, {
            title: String(tt.title || '').slice(0, tiktok.TITLE_MAX), description: caption, privacy: tt.privacy,
            allowComments: !!tt.allowComments, brandOrganic: !!tt.brandOrganic, brandContent: !!tt.brandContent,
          });
          // TikTok may still be fetching the images: keep the one-hour links alive in that case.
          if (result.pending) tokens.length = 0;
        }
      }
      const fresh = store.getDraft(draft.id) || draft;
      fresh.published = fresh.published || {};
      fresh.published[lang] = { ...(fresh.published[lang] || {}), [platform]: { ...result, at: new Date().toISOString() } };
      schedule.cancel(fresh, lang, platform); // a plan for this post is done
      const fv = fresh.versions.find((x) => x.lang === lang);
      if (fv) fv.caption = caption;
      store.upsertDraft(fresh);
      return fresh.published[lang][platform];
    } finally {
      pub.revoke(tokens);
      publishing = false;
    }
  }

  router.post('/drafts/:id/publish', async (req, res) => {
    if (!ID.test(req.params.id)) return res.status(400).json({ error: 'bad id' });
    const { lang, platform, caption, tiktok: tt } = req.body || {};
    try { res.json(await publishVersion(req.params.id, lang, platform, caption, tt)); } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message, ...(err.extra || {}) });
      console.error('studio publish:', platform, err.message);
      res.status(502).json({ error: err.message });
    }
  });

  // ---- Campaigns (studio/campaigns.js): a campaign post becomes a normal draft in one language ----
  const campaigns = require('./campaigns');
  const assistant = require('./assistant');
  let assistantBusy = false;
  router.get('/assistant/messages', (req, res) => res.json({ messages: assistant.history() }));
  router.post('/assistant/messages', async (req, res) => {
    if (assistantBusy) return res.status(429).json({ error: 'Der Assistent antwortet noch' });
    assistantBusy = true;
    try { const r = await assistant.send(req.body && req.body.text); res.json(r); }
    catch (e) { res.status(e.status || 500).json({ error: e.status ? e.message : 'Fehler' }); }
    finally { assistantBusy = false; }
  });
  router.get('/assistant/candidates/:id.jpg', (req, res) => {
    const f = require('./assistant-tools').candFile(req.params.id);
    if (!f || !require('fs').existsSync(f)) return res.status(404).end();
    res.sendFile(f);
  });
  router.post('/assistant/candidates/:id/keep', (req, res) => {
    try { res.json(require('./assistant-tools').keepCandidate(req.params.id)); }
    catch (e) { res.status(e.message === 'not found' ? 404 : 400).json({ error: e.message }); }
  });
  router.post('/assistant/candidates/:id/reject', (req, res) => {
    try { res.json(require('./assistant-tools').rejectCandidate(req.params.id, (req.body || {}).reason)); }
    catch (e) { res.status(e.message === 'not found' ? 404 : 400).json({ error: e.message }); }
  });
  router.get('/assistant/plans/:id', (req, res) => { const p = require('./assistant-plans').get(req.params.id); if (!p) return res.status(404).json({ error: 'Plan nicht gefunden' }); res.json(p); });
  router.post('/assistant/plans/:id/approve', (req, res) => {
    try { res.json(require('./assistant-plans').approve(req.params.id)); } catch (e) { res.status(e.status || 400).json({ error: e.message }); }
  });
  router.get('/assistant/memory', (req, res) => res.json(require('./assistant-memory').list()));
  router.post('/assistant/rules/:id', (req, res) => {
    try { res.json(require('./assistant-memory').decideRule(req.params.id, (req.body || {}).approve === true)); }
    catch (e) { res.status(e.message === 'not found' ? 404 : 400).json({ error: e.message }); }
  });
  router.delete('/assistant/messages', (req, res) => { assistant.clear(); res.json({ ok: true }); });
  router.get('/campaigns', (req, res) => res.json(campaigns.list()));
  router.get('/campaigns/:cid/photo/:file', (req, res) => {
    const f = campaigns.photoFile(req.params.cid, req.params.file);
    if (!f) return res.status(400).end();
    res.sendFile(f, (err) => { if (err && !res.headersSent) res.status(404).end(); });
  });
  router.post('/campaigns/:cid/posts/:n/draft', async (req, res) => {
    const n = Number(req.params.n), lang = (req.body || {}).lang;
    if (!/^[a-z0-9-]{3,40}$/.test(req.params.cid) || !Number.isInteger(n) || n < 1 || n > 99 || !LANG_SET.includes(lang)) return res.status(400).json({ error: 'bad request' });
    if (generating) return res.status(429).json({ error: 'already generating' });
    generating = true;
    try { res.json(await campaigns.createDraft(req.params.cid, n, lang)); }
    catch (err) { console.error('studio campaign:', err.message); res.status(err.message === 'not found' ? 404 : 500).json({ error: err.message }); }
    finally { generating = false; }
  });

  // ---- Scheduling (studio/schedule.js): plan, cancel, publish a planned post now, calendar ----
  router.post('/drafts/:id/schedule', (req, res) => {
    if (!ID.test(req.params.id)) return res.status(400).json({ error: 'bad id' });
    const { lang, platform, at, caption, tiktok: tt } = req.body || {};
    if (!LANG_SET.includes(lang)) return res.status(400).json({ error: 'bad request' });
    if (!platformReady(platform)) return res.status(503).json({ error: 'Plattform ist nicht eingerichtet' });
    if (platform === 'google' && lang !== 'de') return res.status(400).json({ error: 'Google-Beiträge nur auf Deutsch' });
    const draft = store.getDraft(req.params.id);
    if (!draft) return res.status(404).json({ error: 'not found' });
    try { schedule.plan(draft, { lang, platform, at, caption, tiktok: tt }); } catch (err) { return res.status(400).json({ error: err.message }); }
    store.upsertDraft(draft);
    res.json(draft.schedule);
  });
  router.delete('/drafts/:id/schedule/:lang/:platform', (req, res) => {
    const { id, lang, platform } = req.params;
    if (!ID.test(id) || !LANG_SET.includes(lang) || !schedule.PLATFORMS.includes(platform)) return res.status(400).json({ error: 'bad request' });
    const draft = store.getDraft(id);
    if (!draft) return res.status(404).json({ error: 'not found' });
    if (schedule.cancel(draft, lang, platform)) store.upsertDraft(draft);
    res.json(draft.schedule || {});
  });
  router.post('/drafts/:id/schedule/:lang/:platform/now', async (req, res) => {
    const { id, lang, platform } = req.params;
    if (!ID.test(id) || !LANG_SET.includes(lang) || !schedule.PLATFORMS.includes(platform)) return res.status(400).json({ error: 'bad request' });
    const draft = store.getDraft(id);
    const e = draft && ((draft.schedule || {})[lang] || {})[platform];
    if (!e) return res.status(404).json({ error: 'not found' });
    try { res.json(await publishVersion(id, lang, platform, e.caption, e.tiktok)); } catch (err) {
      const fresh = store.getDraft(id);
      if (fresh && err.status !== 429 && schedule.markFailed(fresh, lang, platform, err.message)) store.upsertDraft(fresh);
      if (err.status) return res.status(err.status).json({ error: err.message });
      console.error('studio publish now:', platform, err.message);
      res.status(502).json({ error: err.message });
    }
  });
  router.get('/schedule', (req, res) => {
    const ym = String(req.query.month || '');
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(ym)) return res.status(400).json({ error: 'bad month' });
    res.json(schedule.month(store.listDrafts(), ym));
  });

  // The timer: once a minute, publish every planned post whose time has come (one at a time).
  // A failure is kept on the entry (state "failed", reason) and never retried automatically.
  async function runDue() {
    if (publishing) return;
    for (const e of schedule.due(store.listDrafts())) {
      try {
        const r = await publishVersion(e.id, e.lang, e.platform, e.caption, e.tiktok);
        if (Date.now() - Date.parse(e.at) > schedule.LATE_MS) {
          const d = store.getDraft(e.id);
          if (d && d.published && d.published[e.lang] && d.published[e.lang][e.platform]) { d.published[e.lang][e.platform].late = true; store.upsertDraft(d); }
        }
        console.log('studio schedule: published', e.id, e.lang, e.platform, r.id || '');
      } catch (err) {
        if (err.status === 429) return; // a manual publish is running; try again next minute
        console.error('studio schedule:', e.id, e.lang, e.platform, err.message);
        const d = store.getDraft(e.id);
        if (d && schedule.markFailed(d, e.lang, e.platform, err.message)) store.upsertDraft(d);
      }
    }
  }
  if (process.env.NODE_ENV !== 'test') {
    setTimeout(() => runDue().catch((err) => console.error('studio schedule:', err.message)), 15000).unref();
    setInterval(() => runDue().catch((err) => console.error('studio schedule:', err.message)), 60000).unref();
  }

  // Delete a draft; only rejected drafts can be deleted.
  router.delete('/drafts/:id', (req, res) => {
    if (!ID.test(req.params.id)) return res.status(400).json({ error: 'bad id' });
    const draft = store.getDraft(req.params.id);
    if (!draft) return res.status(404).json({ error: 'not found' });
    if (draft.status !== 'rejected') return res.status(409).json({ error: 'only rejected drafts can be deleted' });
    if (generating) return res.status(429).json({ error: 'busy' });
    deleteDraft(draft);
    res.json({ ok: true });
  });

  // "Eigene Angebote": the client's own offers (studio/own-offers.js).
  router.get('/own-offers', (req, res) => res.json(ownOffers.list()));
  router.post('/own-offers', (req, res) => {
    try { res.json(ownOffers.add(req.body)); }
    catch (err) { res.status(400).json({ error: err.message === 'full' ? `Maximal ${ownOffers.MAX} eigene Angebote.` : 'Bitte alle Pflichtfelder korrekt ausfüllen.' }); }
  });
  // Fly Erbil daily prices: several flights to Erbil in one go (client 2026-11-05).
  router.post('/own-offers/batch', (req, res) => {
    try { res.json(ownOffers.addMany((req.body || {}).offers)); }
    catch (err) { res.status(400).json({ error: err.message === 'full' ? `Maximal ${ownOffers.MAX} eigene Angebote.` : 'Bitte in jeder ausgefüllten Zeile Hinflug und Preis korrekt eingeben.' }); }
  });
  // Extra departure airports for the Erbil form (client adds them when a route opens).
  const feCities = require('./fe-cities');
  router.get('/fe-cities', (req, res) => res.json(feCities.list()));
  router.post('/fe-cities', (req, res) => {
    try { res.json(feCities.add(req.body)); }
    catch (err) { res.status(400).json({ error: err.message === 'full' ? `Maximal ${feCities.MAX} Städte.` : 'Bitte Stadt und 3-stelligen Flughafen-Code eingeben (z. B. Nürnberg, NUE).' }); }
  });
  router.delete('/fe-cities/:code', (req, res) => {
    if (!/^[A-Z]{3}$/.test(req.params.code)) return res.status(400).json({ error: 'bad code' });
    feCities.remove(req.params.code); res.json({});
  });
  router.delete('/own-offers/:key', (req, res) => {
    if (!ownOffers.isOwnKey(req.params.key)) return res.status(400).json({ error: 'bad key' });
    res.status(ownOffers.remove(req.params.key) ? 200 : 404).json({});
  });

  // Cover photos per offer type for multi-offer posts (studio/covers.js).
  const coverKind = (k) => covers.KINDS.includes(k);
  router.get('/covers', (req, res) => res.json(coverKind(req.query.kind) ? covers.list(req.query.kind) : []));
  router.post('/covers/suggest', async (req, res) => {
    if (!coverKind((req.body || {}).kind)) return res.status(400).json({ error: 'bad kind' });
    try { res.json(await covers.suggest(req.body.kind)); } catch (err) { console.error('studio covers:', err.message); res.status(502).json({ error: 'Keine Vorschläge verfügbar.' }); }
  });
  router.post('/covers', async (req, res) => {
    const { kind, id } = req.body || {};
    if (!coverKind(kind) || !Number.isInteger(id)) return res.status(400).json({ error: 'bad request' });
    try { await covers.save(kind, id); res.json({ ok: true }); }
    catch (err) { res.status(400).json({ error: err.message === 'full' ? `Maximal ${covers.MAX_PER_KIND} Cover-Fotos pro Art.` : 'Foto nicht verfügbar – bitte Vorschläge neu laden.' }); }
  });
  router.get('/covers/:kind/:id', (req, res) => {
    const uri = coverKind(req.params.kind) && /^\d{1,12}$/.test(req.params.id) ? covers.read(req.params.kind, Number(req.params.id)) : null;
    const m = uri && /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(uri);
    if (!m) return res.status(404).end();
    res.type(m[1]).send(Buffer.from(m[2], 'base64'));
  });
  router.delete('/covers/:kind/:id', (req, res) => {
    const ok = coverKind(req.params.kind) && /^\d{1,12}$/.test(req.params.id) && covers.remove(req.params.kind, Number(req.params.id));
    res.status(ok ? 200 : 404).json({});
  });

  // Reel music: the client's own licensed MP3s (studio/music.js).
  router.get('/music', (req, res) => res.json({ tracks: music.list(), recent: music.history() }));
  router.post('/music', express.raw({ type: 'audio/mpeg', limit: music.MAX_BYTES }), (req, res) => {
    let name = '';
    try { name = decodeURIComponent(String(req.get('X-Track-Name') || '')); } catch { /* keep default */ }
    try { res.json(music.add(req.body, name, req.get('X-Track-Kind') || 'all', req.get('X-Track-Mood') || 'calm')); } catch (err) { res.status(400).json({ error: err.message === 'too many tracks' ? 'too many tracks' : 'only mp3 files up to 10 MB' }); }
  });
  router.get('/music/:id', (req, res) => {
    if (!music.ID.test(req.params.id)) return res.status(400).json({ error: 'bad id' });
    res.type('audio/mpeg').sendFile(music.file(req.params.id), (err) => { if (err && !res.headersSent) res.status(404).end(); });
  });
  router.patch('/music/:id', (req, res) => {
    const { kind, mood } = req.body || {};
    res.status(music.tag(req.params.id, kind, mood) ? 200 : 400).json({});
  });
  router.post('/music/:id/used', (req, res) => res.status(music.used(req.params.id) ? 200 : 404).json({}));
  router.delete('/music/:id', (req, res) => res.status(music.remove(req.params.id) ? 200 : 404).json({}));

  // "Ideen des Tages" (news-ideas.js): collected and written once a day; nothing is published.
  let newsBusy = false;
  const news = require('./news-ideas');
  const newsRun = async (req, res, force) => {
    if (newsBusy) return res.status(429).json({ error: 'Ideen werden gerade erstellt …' });
    newsBusy = true;
    try { res.json(await news.today({ force })); }
    catch (err) { console.error('studio news:', err.message); res.status(500).json({ error: 'Ideen nicht verfügbar' }); }
    finally { newsBusy = false; }
  };
  router.get('/news', (req, res) => newsRun(req, res, false));
  router.post('/news/refresh', (req, res) => newsRun(req, res, true));
  router.post('/news/:id/status', (req, res) => {
    const { status } = req.body || {};
    if (!ID.test(req.params.id) || !['pending', 'approved', 'rejected'].includes(status)) return res.status(400).json({ error: 'bad request' });
    const idea = news.setStatus(req.params.id, status);
    res.status(idea ? 200 : 404).json(idea || {});
  });
  // Real photos for an idea: search + rank (about a minute), then the client picks one.
  const newsPhotos = require('./news-photos');
  router.post('/news/:id/photos', async (req, res) => {
    if (!ID.test(req.params.id)) return res.status(400).json({ error: 'bad id' });
    const idea = news.getIdea(req.params.id);
    if (!idea) return res.status(404).json({ error: 'not found' });
    if (newsBusy) return res.status(429).json({ error: 'Bitte warten …' });
    newsBusy = true;
    try {
      const cands = await newsPhotos.search(idea);
      news.updateIdea(idea.id, (i) => { i.photoCandidates = cands; });
      res.json(cands);
    } catch (err) { console.error('studio news photos:', err.message); res.status(500).json({ error: 'Fotosuche fehlgeschlagen' }); }
    finally { newsBusy = false; }
  });
  router.post('/news/:id/photo', async (req, res) => {
    const { cand } = req.body || {};
    if (!ID.test(req.params.id) || typeof cand !== 'string' || cand.length > 80) return res.status(400).json({ error: 'bad request' });
    const idea = news.getIdea(req.params.id);
    const c = idea && (idea.photoCandidates || []).find((x) => x.id === cand); // only candidates found by the search
    if (!c) return res.status(404).json({ error: 'not found' });
    try {
      const photo = await newsPhotos.choose(idea.id, c);
      res.json(news.updateIdea(idea.id, (i) => { i.photo = photo; }));
    } catch (err) { console.error('studio news photo:', err.message); res.status(500).json({ error: 'Download fehlgeschlagen' }); }
  });
  router.get('/news/:id/photo.jpg', (req, res) => {
    if (!ID.test(req.params.id)) return res.status(400).end();
    res.type('image/jpeg').sendFile(newsPhotos.fileOf(req.params.id), (err) => { if (err && !res.headersSent) res.status(404).end(); });
  });
  // "Magazin" slides for an idea (3 slides per language, from the chosen photo).
  const magazin = require('./magazin');
  const fs = require('fs');
  const SLIDE_LANG = /^(de|ar|kmr|ckb)$/;
  const slideFile = (id, lang, n) => path.join(path.dirname(newsPhotos.fileOf(id)), `${id}-${lang}-${n}.jpg`);
  router.post('/news/:id/slides', async (req, res) => {
    const lang = (req.body || {}).lang;
    if (!ID.test(req.params.id) || !SLIDE_LANG.test(lang || '')) return res.status(400).json({ error: 'bad request' });
    const idea = news.getIdea(req.params.id);
    if (!idea || !idea.texts[lang]) return res.status(404).json({ error: 'not found' });
    if (!idea.photo) return res.status(400).json({ error: 'Bitte zuerst ein Foto wählen.' });
    let photo;
    try {
      const file = idea.photo.own ? newsPhotos.fileOf(idea.id) : path.join(bank.entryDir(idea.photo.key), idea.photo.file);
      photo = 'data:image/jpeg;base64,' + fs.readFileSync(file).toString('base64');
    } catch { return res.status(400).json({ error: 'Foto fehlt – bitte neu wählen.' }); }
    if (newsBusy) return res.status(429).json({ error: 'Bitte warten …' });
    newsBusy = true;
    try {
      const slides = await magazin.renderMagazin(idea, lang, photo);
      slides.forEach((b, i) => fs.writeFileSync(slideFile(idea.id, lang, i + 1), Buffer.from(b)));
      news.updateIdea(idea.id, (i) => { i.slides = { ...(i.slides || {}), [lang]: Date.now() }; });
      res.json({ ok: true });
    } catch (err) { console.error('studio news slides:', err.message); res.status(500).json({ error: 'Slides fehlgeschlagen' }); }
    finally { newsBusy = false; }
  });
  router.get('/news/:id/slide/:lang/:n.jpg', (req, res) => {
    const { id, lang, n } = req.params;
    if (!ID.test(id) || !SLIDE_LANG.test(lang) || !/^[123]$/.test(n)) return res.status(400).end();
    res.type('image/jpeg').sendFile(slideFile(id, lang, n), (err) => { if (err && !res.headersSent) res.status(404).end(); });
  });
  // Bank photo of an idea (key and file name validated against the bank index).
  router.get('/news/photo/:key/:file', (req, res) => {
    const { key, file } = req.params;
    if (!/^[a-z0-9-]{2,40}$/.test(key) || !/^[a-f0-9]{16}\.(jpg|png|webp)$/.test(file)) return res.status(400).end();
    if (!(bank.readIndex(key).photos || []).some((p) => p.file === file)) return res.status(404).end();
    res.sendFile(path.join(bank.entryDir(key), file), (err) => { if (err && !res.headersSent) res.status(404).end(); });
  });

  app.use('/api/studio', express.json({ limit: '15mb' }), router);
  pub.mount(app); // /pub/<token>.jpg: one-hour public image links for Instagram
  // no-cache: after an update the browser must load the new page, not an old copy
  // Logout helper: always 401 for the Basic Auth realm, so the browser forgets the saved login.
  app.get('/studio/logout', (req, res) => res.set('WWW-Authenticate', 'Basic realm="Restricted"').set('Cache-Control', 'no-store').status(401).send('Abgemeldet'));
  app.get('/studio', (req, res) => res.set('Cache-Control', 'no-cache').sendFile(path.join(__dirname, 'studio.html')));
  // Vendored MP4 muxer for the in-browser Reel (studio/vendor, MIT).
  app.get('/studio/mp4-muxer.js', (req, res) => res.type('application/javascript').sendFile(path.join(__dirname, 'vendor', 'mp4-muxer.js')));

  // New studio app (installable web app), built next to the old page; same API, same login.
  const APP_DIR = path.join(__dirname, 'app');
  app.get('/studio/app', (req, res) => res.set('Cache-Control', 'no-cache').sendFile(path.join(APP_DIR, 'index.html')));
  app.get('/studio/app/logo.png', (req, res) => res.sendFile(path.join(__dirname, '..', 'templates', 'logo.png')));
  app.get('/studio/app/sw.js', (req, res) => res.set('Cache-Control', 'no-cache').set('Service-Worker-Allowed', '/studio/app').type('application/javascript').sendFile(path.join(APP_DIR, 'sw.js')));
  app.get('/studio/app/manifest.webmanifest', (req, res) => res.set('Cache-Control', 'no-cache').type('application/manifest+json').sendFile(path.join(APP_DIR, 'manifest.webmanifest')));
  app.get(/^\/studio\/app\/icon-(192|512)\.png$/, (req, res) => res.sendFile(path.join(APP_DIR, `icon-${req.params[0]}.png`)));
};
