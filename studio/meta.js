// ============================================================
//  studio/meta.js — publish an approved post to the company's own
//  Facebook Page and Instagram account (Meta Graph API).
//  - Token: META_PAGE_TOKEN (a never-expiring system-user token of the
//    client's Business portfolio, scopes pages_manage_posts,
//    pages_read_engagement, pages_show_list, instagram_basic,
//    instagram_content_publish). Read from the server .env only; never
//    sent to the browser, never put into a URL, never logged.
//  - Nothing is published without the client pressing the button and
//    confirming in the page.
// ============================================================

const fs = require('fs');
const path = require('path');

const GRAPH = `https://graph.facebook.com/${process.env.META_GRAPH_VERSION || 'v24.0'}`;
const OUTPUT = path.join(__dirname, '..', 'output');
const MAX_IMAGES = 10; // Facebook multi-photo and Instagram carousel limit
const CAPTION_MAX = 2200; // Instagram caption limit

const token = () => process.env.META_PAGE_TOKEN || '';
const configured = () => /^[A-Za-z0-9_-]{40,}$/.test(token());

// Graph error text without anything that could carry the token.
function graphError(body, status) {
  const e = body && body.error;
  const msg = e ? `${e.type || 'Error'} ${e.code || ''}: ${e.error_user_msg || e.message || ''}` : `HTTP ${status}`;
  return new Error(('Meta: ' + msg).replace(/access_token=[^&\s"]+/g, 'access_token=***').slice(0, 300));
}

async function call(method, pathPart, { auth, form, fetchFn = fetch } = {}) {
  const res = await fetchFn(`${GRAPH}/${pathPart}`, {
    method,
    headers: { Authorization: `Bearer ${auth}` },
    body: form,
  });
  let body = null;
  try { body = await res.json(); } catch { /* empty body */ }
  if (!res.ok || (body && body.error)) throw graphError(body, res.status);
  return body;
}

let pageCache = null; // { at, page }
/** The Page (id, page token) and its linked Instagram account id. */
async function pageContext({ fetchFn = fetch, now = Date.now() } = {}) {
  if (pageCache && now - pageCache.at < 10 * 60 * 1000) return pageCache.page;
  const body = await call('GET', 'me/accounts?fields=id,name,access_token,instagram_business_account', { auth: token(), fetchFn });
  const pages = (body && body.data) || [];
  const wanted = process.env.META_PAGE_ID || '';
  const p = wanted ? pages.find((x) => x.id === wanted) : pages.length === 1 ? pages[0] : null;
  if (!p || !p.access_token) throw new Error('Meta: page not found for this token');
  const page = { id: p.id, name: p.name, token: p.access_token, igId: (p.instagram_business_account || {}).id || null };
  pageCache = { at: now, page };
  return page;
}

function checkInput(files, caption) {
  if (!Array.isArray(files) || !files.length || files.length > MAX_IMAGES) throw new Error('1-10 images needed');
  for (const f of files) if (!/^[\w.-]+\.jpe?g$/i.test(f) || !fs.existsSync(path.join(OUTPUT, f))) throw new Error('image not found');
  if (typeof caption !== 'string' || caption.length > CAPTION_MAX) throw new Error('bad caption');
}

/** Facebook: upload every image unpublished, then one feed post with all of them. */
async function publishFacebook(files, caption, { fetchFn = fetch } = {}) {
  checkInput(files, caption);
  const page = await pageContext({ fetchFn });
  const ids = [];
  for (const f of files) {
    const form = new FormData();
    form.append('published', 'false');
    form.append('source', new Blob([fs.readFileSync(path.join(OUTPUT, f))], { type: 'image/jpeg' }), f);
    ids.push((await call('POST', `${page.id}/photos`, { auth: page.token, form, fetchFn })).id);
  }
  const form = new FormData();
  form.append('message', caption);
  ids.forEach((id, i) => form.append(`attached_media[${i}]`, JSON.stringify({ media_fbid: id })));
  const post = await call('POST', `${page.id}/feed`, { auth: page.token, form, fetchFn });
  return { id: post.id, url: `https://www.facebook.com/${post.id}` };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitReady(id, auth, fetchFn, wait) {
  for (let i = 0; i < 30; i++) {
    const s = await call('GET', `${id}?fields=status_code`, { auth, fetchFn });
    if (s.status_code === 'FINISHED') return;
    if (s.status_code === 'ERROR' || s.status_code === 'EXPIRED') throw new Error(`Meta: Instagram media ${s.status_code}`);
    await wait(2000);
  }
  throw new Error('Meta: Instagram media not ready in time');
}

/**
 * Instagram: one image or a carousel (2-10). `urls` are public links to the
 * same images (studio/pub.js); Instagram downloads them itself.
 */
async function publishInstagram(files, urls, caption, { fetchFn = fetch, wait = sleep } = {}) {
  checkInput(files, caption);
  if (!Array.isArray(urls) || urls.length !== files.length || !urls.every((u) => /^https:\/\/[\w.-]+\/pub\/[a-f0-9]{64}\.jpg$/.test(u))) throw new Error('bad public links');
  const page = await pageContext({ fetchFn });
  if (!page.igId) throw new Error('Meta: no Instagram account linked to the page');
  const auth = page.token;
  const form = (fields) => { const f = new FormData(); for (const [k, v] of Object.entries(fields)) f.append(k, v); return f; };
  let creation;
  if (urls.length === 1) {
    creation = (await call('POST', `${page.igId}/media`, { auth, fetchFn, form: form({ image_url: urls[0], caption }) })).id;
  } else {
    const children = [];
    for (const u of urls) children.push((await call('POST', `${page.igId}/media`, { auth, fetchFn, form: form({ image_url: u, is_carousel_item: 'true' }) })).id);
    for (const c of children) await waitReady(c, auth, fetchFn, wait);
    creation = (await call('POST', `${page.igId}/media`, { auth, fetchFn, form: form({ media_type: 'CAROUSEL', children: children.join(','), caption }) })).id;
  }
  await waitReady(creation, auth, fetchFn, wait);
  const media = await call('POST', `${page.igId}/media_publish`, { auth, fetchFn, form: form({ creation_id: creation }) });
  let url = '';
  try { url = (await call('GET', `${media.id}?fields=permalink`, { auth, fetchFn })).permalink || ''; } catch { /* link is optional */ }
  return { id: media.id, url };
}

// Stories carry no caption; every 9:16 slide becomes one story, in order.
function checkStory(files) {
  if (!Array.isArray(files) || !files.length || files.length > MAX_IMAGES) throw new Error('bad images');
  for (const f of files) if (!/^[\w.-]+\.jpe?g$/i.test(f) || !fs.existsSync(path.join(OUTPUT, f))) throw new Error('image not found');
}

/** Instagram story: one STORIES container per slide, each published. */
async function publishInstagramStory(files, urls, { fetchFn = fetch, wait = sleep } = {}) {
  checkStory(files);
  if (!Array.isArray(urls) || urls.length !== files.length || !urls.every((u) => /^https:\/\/[\w.-]+\/pub\/[a-f0-9]{64}\.jpg$/.test(u))) throw new Error('bad public links');
  const page = await pageContext({ fetchFn });
  if (!page.igId) throw new Error('Meta: no Instagram account linked to the page');
  const auth = page.token;
  const form = (fields) => { const f = new FormData(); for (const [k, v] of Object.entries(fields)) f.append(k, v); return f; };
  let id = '';
  for (const u of urls) {
    const creation = (await call('POST', `${page.igId}/media`, { auth, fetchFn, form: form({ image_url: u, media_type: 'STORIES' }) })).id;
    await waitReady(creation, auth, fetchFn, wait);
    id = (await call('POST', `${page.igId}/media_publish`, { auth, fetchFn, form: form({ creation_id: creation }) })).id;
  }
  return { id, url: '', stories: urls.length };
}

/** Facebook Page story: upload each slide unpublished, then POST page/photo_stories with its id. */
async function publishFacebookStory(files, { fetchFn = fetch } = {}) {
  checkStory(files);
  const page = await pageContext({ fetchFn });
  let id = '';
  for (const f of files) {
    const up = new FormData();
    up.append('published', 'false');
    up.append('source', new Blob([fs.readFileSync(path.join(OUTPUT, f))], { type: 'image/jpeg' }), f);
    const photo = (await call('POST', `${page.id}/photos`, { auth: page.token, form: up, fetchFn })).id;
    const st = new FormData();
    st.append('photo_id', photo);
    const r = await call('POST', `${page.id}/photo_stories`, { auth: page.token, form: st, fetchFn });
    id = r.post_id || r.id || photo;
  }
  return { id, url: '', stories: files.length };
}

module.exports = { configured, pageContext, publishFacebook, publishInstagram, publishInstagramStory, publishFacebookStory, graphError, CAPTION_MAX, MAX_IMAGES, _reset: () => { pageCache = null; } };
