# Studio memory (marketing studio, `studio/` only)

Decisions and state of the marketing studio. The rest of Carousel is documented in
`PROJECT-MEMORY.md` (not edited from the studio work).

## Languages
- Posts are written in German (`de`), Arabic (`ar`) and Kurdish **Badini in Arabic script**
  (`ckb`, right-to-left). Client decision 2026-10-30, for offers and ideas alike: the switch to
  Kurmanji in Latin letters (`kmr`, 2026-10-20) was reverted; the audience (Badini Kurds) and
  the competitor both use Arabic script.
- Offer drafts saved with `kmr` are migrated to `ckb` when loaded (`store.js`). Old ideas with
  `kmr` texts stay as they are.
- Badini template words (Magazin labels, "چوون و هاتن") still need a native speaker's review.
- The script title font is used for German only.

## Offer posts for WhatsApp status / stories (decisions 2026-10-30)
- Strategy: online target 10-20 bookings a month within 6 months; Google Ads for flights first,
  then Meta ads for packages. WhatsApp status is the strongest channel today.
- Template "◻ Schlicht" (`templates/flight-simple.html`), modelled on the competitor's stories
  but different on purpose: full-screen 9:16, navy price plate with a gold underline
  ("189 EUR", same order in every language), one route line, "round trip" tag only for round
  trips, logo + slogan at the bottom. No dates, no frame, no glass card. Rejected on the way:
  round gold seal, framed trip tag, bookmark ribbon.
- AI photos (`image.js`): realistic poster photos with open sky in the top 35 % and a calm
  bottom; one real viewpoint (no landmark collages); generate the DESTINATION only, never the
  product (no invented hotel, room, pool, ship interior, house, no aircraft). Real photos stay
  allowed; approved photos go to the library and are reused.
- Bundle posts are generated in the background; the page polls `/drafts/bundle/status`
  (a 6-offer bundle took longer than the Nginx timeout of 180 s -> 504).

## "Ideen des Tages" (news-ideas.js, editorial.js, news-photos.js)
- Client rules: joyful only; no food, restaurants or drinks; no mosques or minarets (temples and
  churches are allowed); no sales talk, prices or links; nothing is published automatically.
- Single source: Wikivoyage (CC BY-SA 4.0, always credited). Place posts read only the See/Do
  sections and describe ONE experience a traveller can have (what, where, when, why worth it);
  trivia (plants, name origins, geology, statistics) is rejected (editor score < 7).
- The post must quote a sentence of the article ("evidence", 85 % word match), so nothing is
  invented. Dated events only when they start in 2–10 weeks.
- Style approved with examples (Lauterbrunnen waterfall, Bled wishing bell): a friend who has just
  been there, "du" / second person, curiosity hook, one sensory moment, one practical detail,
  short closing line, one emoji. Never "Stell dir vor".
- Mix: two place posts a day (mostly Europe: German cities, lakes, mountains, coasts, islands,
  villages, capitals; some Kurdistan/UAE; a little rest of world) and on about 3 of 5 days a
  Ratgeber post (flights, hotels, river cruises, packing, insurance, passenger rights, jet lag,
  "before travelling to …").
- History of rejected approaches: news feeds (weak, dry, US-heavy, accidents), Google-grounded
  research (source reliability), trivia angles. Do not go back to them.
- Photos: per idea, search Wikimedia Commons, Pexels and Unsplash, ranked with the client's four
  photo rules plus "exactly this place and experience"; the client picks one of six. Never
  AI-generated photos of real places, never photos taken from articles.
- Preview without saving: `docker exec media-carousel-app node studio/editorial-preview.js 6`.
- Wikivoyage API: one request about every 1.1 s, retry on 429, contact User-Agent.

## State after 2026-11-05 (studio rebuilt; now: post daily and measure)
- One simple screen: "Ein Angebot" (kind flight/package, travel month, offer list or automatic,
  generated once) and "Mehrere Angebote" (kind, travel month, theme, 2-6 offers). Frozen and
  hidden (not deleted): cruise/holiday home, screenshot/PDF entry, real cover photos, ideas of
  the day, other templates, real-photo buttons. Template: Schlicht only.
- Travel month: flights filtered to departures in the chosen month (cheapest date per route
  inside it); the cover shows that month. Packages are not filtered (no reliable date).
- Photos: AI first everywhere. Prompt: elevated panorama, bright daylight, the season of the
  month, vivid but believable colours, open sky at the top, darker bottom; no readable text,
  logos, mosques or minarets. Flights home (EBL, ISU, BGW, ...) show the German DEPARTURE city
  (scene list per airport); bundles may repeat Erbil from different cities.
- Bundle cover = magazine cover: masthead, issue line, up to six cover lines (destination or
  departure city + price), kicker and headline. One destination: its panorama and name; several:
  a theme photo (auto = season of the travel month, or summer, holidays, families, city trips,
  Eid, Newroz, last minute), kept in a small library per theme and reused.
- Last slide: fixed brand slide, gold foil on deep navy, WhatsApp number (STUDIO_WHATSAPP), no
  photo, no AI cost. Offer slides and last slide carry a daily-price notice.
- Photo library (cache/studio-ailib): save a slide photo, pick saved photos per place or theme.
- Erbil daily prices form: one row per airport (date required, return optional, price), saved
  together as own offers valid until today; the client can add departure cities.
- Text model: gemini-3.5-flash-lite (studio/gemini-text.js), before the 2.5 retirement on
  2026-12-01. src/extract-offer.js stays on 2.5 (plain requests, redirected automatically).
- Security: the app port is 127.0.0.1:3010 only (it was public without the login before
  2026-11-05; watch the Gemini bill). .dockerignore keeps .env, cache and output out of the image.
- Fly Erbil: the public schedule on flyebl.com is readable; prices only in the booking engine
  (Avileague, encrypted requests) - not automated (would bypass a protection). Ask Fly Erbil for
  an agent fare feed/API, or specials/Ypsilon whether UD fares are available to partners.
- Costs: Gemini ~ EUR 41 for Aug-Oct for ALL apps; studio ~ EUR 9/month, mostly images.
- Library first (2026-11-05): new posts take a saved library photo of the place when there is
  one and generate only the rest; the AI buttons always generate new ones. Save good photos.
- Seamless photos: the prompt forbids pasted sky bands (seen with tall landmarks: Rheinturm,
  domes); Düsseldorf scenes keep the Rheinturm small and far away.
- Logout button ("Abmelden") for the Nginx Basic Auth (realm "Restricted"); password unchanged.
  Works in Chrome/Edge/Firefox; Safari may keep the login until the browser is closed.
- 2026-11-05: client verified logout and the Düsseldorf photo; daily WhatsApp status posting
  starts today. Rule: no design changes for three weeks, collect numbers first.

## Purpose of the studio (agreed 2026-11-04)
Part of the sales strategy (website repo, `docs/PROJECT_MEMORY.md`, section 11b). The studio
turns today's offers into ready story posts for WhatsApp status/Channel and a short video for
TikTok, so the client posts daily and more customers write on WhatsApp. Every change must make
that flow faster, better or cheaper. Rules: Badini first; one 9:16 format; no airline names
(the visitor should message us); today's prices are typed in by the client each morning (the
airline agent portal is never connected); a tracking word per post; AI photo library reused
before generating. To do first: Gemini 2.5 Flash -> 3.5 Flash-Lite before 2026-12-01
(`thinkingBudget` -> `thinkingLevel`, drop `temperature`), then fix errors and freeze what does
not serve the purpose. `src/extract-offer.js` (outside `studio/`) also uses 2.5 Flash: client
decision needed.

## State after 2026-11-02
- AI photos first in every post (bundles: cover, closing slide and every offer; single posts:
  three photos); real photos only as fallback or on request. Closing slide has its own AI photo.
- Bundle dialog: kind -> template -> offers -> start. Format setting for the whole studio:
  "Story / Status" (default) or "Story + Feed".
- Posts show the city, not the airport (CGN -> Köln, HER -> Kreta).
- Client verdict 2026-11-02: the studio still has **many errors**; next agreed topic is a full
  design review of the studio (and the design in general) before more features.
- Known open points: AI photos do not always keep the layout (towers into the sky band,
  occasional seams); square crop is the weakest size; Badini template words need a native
  speaker; build context large (no .dockerignore); port 3010 published on 0.0.0.0 (check).

## Next
- "Magazin" slide template for ideas (approved mock: cover with photo + serif title, story
  slide, closing slide with slogan and logo). Client changes: darker title area on the cover;
  slide 2 photo only lightly blurred.
- Then: ideas as articles on the website ("Reise-Magazin"); Kurmanji template texts reviewed by a
  native speaker.

## Incidents
- 2026-10-20: commit bec494d broke logo and photo position on offer slides (a comment swallowed
  two settings in `render.js`); fixed in 5ae7ed8. Offer posts made in between should be regenerated.

## 2026-11-21: photo variety by subject and the city library
- Subjects (image.js SHOTS): landmark, water, castle, nature, bridge, heights, promenade, museum; each with its own light.
- Real places are found by Gemini with Google Search (places.js, cached in cache/studio-places.json);
  no hand-written lists (client: "search the web"). A new photo always takes a place that is not yet
  in the library for that city and subject. subjects.js only lists the cities of the library screen.
- A bundle plans one subject per slide, none repeated; the start of the list depends on the draft id.
- Library photos carry a subject (cache/studio-ailib/subjects.json); old untagged photos count as landmark.
  Bundles take a library photo of the planned subject first, else generate one.
- Screen "🏙 Städte-Bibliothek": per city and subject, generate photos (one at a time, polled) and delete bad ones.
- Destination cover (one destination) also uses a subject, e.g. the Gali Ali Beg waterfall for Erbil.
- Rejected by the client: a cover with a dark price table; a "travel story" photo concept.
- 2026-11-23: the client rejected the "editorial magazine" photos. New default style "festive panorama"
  (after the Fly Erbil website): the hero place with other sights of the city around it, slightly elevated,
  vivid colours, seasonal frame (winter/spring/summer/autumn from the travel month). Library photos carry
  the season; offer slides only use photos of the post's season. The editorial style stays selectable.

## 2026-11-23: NEXT SESSION STARTS HERE (photo quality)
- The client rejected every generated photo so far: Gemini "editorial" (boring, same structure),
  Gemini "festive" (cartoonish at first, then dull), Canva (realistic but grey). Real stock photos
  were also rejected: he wants AI photos as good as the Fly Erbil website (flyebl.com slider:
  vivid, sunny, deep blue sky with white clouds, rich city view, seasonal autumn-leaf frame).
- Plan agreed: the Gemini key is now a network secret for generativelanguage.googleapis.com
  (header x-goog-api-key) in the cloud environment. Iterate HERE: generate Düsseldorf photos with
  the studio's image model, look at them yourself, refine (short clear prompts, fewer constraints,
  maybe a style reference image), and show the client only the best two. Only after his approval
  copy the prompt into studio/image.js and give him the deploy command once.
- Server deploy is still pending for everything since 0c9a239 (he has not run the update command).
- 2026-11-24: WORKING STYLE FOUND. Tested in the session with a Gemini key (network secret, header
  x-goog-api-key; Node needs NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt).
  Short prompt (image.js buildPhotoPrompt): place by name + camera spot, light (blue hour / golden /
  day in 4/4/2), dark lower fifth for the logo, "Sony A7R IV, rich but natural colours", no text.
  Approved by the client on Düsseldorf and Munich. Festive and editorial prompts are no longer used.
- Every new AI photo of an offer slide is saved to the library at once (cost); library max 300 per city.
- Covers (2026-11-24): one destination -> the destination in the photo style (saved to its library);
  several destinations -> aircraft-window scene (TRAVEL_SCENES), saved under library key 'TRAVEL'.
- Library screen rebuilt: city buttons with counts, photos in a grid with place name and ✕, "+ Neues Foto"
  per subject, "🧹 Alte Fotos löschen" deletes every photo without the v:2 tag (old styles).
- Covers, final rule (client 2026-11-24): one destination -> destination photo; flights to several
  destinations -> an aircraft above the clouds (white + one other colour, no logo, different angles and
  light; library key TRAVEL); packages -> photo for the client's "Cover-Stichwort" (e.g. Familien ->
  family on a beach; library key PKG-<keyword>). The aircraft-WINDOW cover was rejected (too common).
- 2026-11-24: library photos carry their light (blue/golden/day; untagged = blue) and are picked by the
  slide's light; neighbour slides and the cover never share a light. The dark lower part varies per slide
  (GROUNDS: shade, trees, grass, steps, water, street) - "water + railing" in every slide was monotonous.
  🔍 on every slide and library photo opens a large view.
- 2026-11-24: place search tightened: 3/4 famous icons, recognisable by locals, joyful; no memorials,
  war/persecution museums, cemeteries, prisons, bunkers, anonymous alleys (prompt + name filter).
  The 🧹 button also clears cache/studio-places.json. Zoom button moved to the bottom corner.
- 2026-12-13: **Cover hook written by AI per post** (`studio/hook.js`, model gemini-3.5-flash, thinking low):
  the hook is the big cover headline (destination moves into the gold kicker), one per language
  (de, ar, Badini ckb), editable in the draft ("Übernehmen", "✨ Neuer KI-Hook"). Rules in the
  prompt and in code: no numbers/prices, no airline names, no emojis, no false urgency. Client
  rejected: a price stamp ("Tagespreis") and fixed sentences / tables per occasion or destination.
  Badini: "وەلات" for homeland (client correction).

## 2026-12-15: automatic publishing to Facebook + Instagram (live)
- Meta developer account works now (earlier attempts failed: a private browser window is treated
  as an unknown device and blocks the e-mail confirmation; use the normal browser).
- Meta app "Media Travel Publisher" (app id 1900180241401747), Live mode, in the client's own
  Business portfolio "Rozhan Deeno". Use cases: "Alles auf deiner Seite verwalten" +
  "Messaging und Content auf Instagram verwalten"; no app review needed (own assets only).
  App icon upload failed in Meta's settings (optional; retry later).
- System user `media-travel-publisher` (Employee role): page "Media Travel" with "Inhalte" only,
  app with "App entwickeln". Never-expiring token, scopes pages_manage_posts,
  pages_read_engagement, pages_show_list, instagram_basic, instagram_content_publish. Stored only
  as `META_PAGE_TOKEN` in `/opt/media-carousel/.env` (entered with `read -s`, never shown).
  Page id 1581292911732938, Instagram id 17841472932302050. Careful: Graph responses contain
  paging URLs with the token - only print filtered fields.
- Code (`f4bb9fd`): `studio/meta.js` (Graph v24.0; token only in the Authorization header; errors
  stripped of tokens), `studio/pub.js` (one-hour random public links `/pub/<64 hex>.jpg` for
  Instagram, files in output/ only, revoked after publishing), route
  `POST /api/studio/drafts/:id/publish` (approved drafts only, confirmation in the page, never twice
  per language and platform; result stored in `draft.published`). Buttons "Auf Facebook /
  Instagram veröffentlichen" need square (Format "Story + Feed") slides.
- Nginx `/etc/nginx/sites-available/carousel`: regex location `^/pub/[a-f0-9]{64}\.jpg$` without
  Basic Auth, GET only (backup `/root/carousel.nginx.bak-2026-12-15`).
- `753a31e`: square cover shows the city lines in two columns (4+ cities were hidden behind the hook).
- First real posts 2026-12-15: Facebook + Instagram carousel (4 flights, January 2027), both public.
- Gemini credit was used up (hooks/captions fell back to standard texts, photos unchecked); the
  client tops it up in Google AI Studio.

### Next (agreed order)
1. Scheduling: date/time + "Planen" (Facebook natively, Instagram via a minute timer in the studio).
2. Better hooks: 5 different AI hooks in one call, the client picks one.
3. Price guard in the studio (same limits as the website) and nights shown in the offer list
   (packages at 97-129 EUR looked implausible).
4. Standard caption starts with an incomplete "Abheben nach"; `#Herbsturlaub` hashtag appears out of
   season; standard text should end with the website link and "Preise pro Person, freibleibend,
   Verfügbarkeit vorbehalten." instead of "Link in der Bio".
5. TikTok: developer app exists (see website memory), build the Sandbox flow, record the demo video.

## 2026-12-15: plan for the next session (agreed with the client)
Three tracks, one step per message, in this order:
1. **Content strategy first** (it decides the rest): target groups (travellers to Iraq,
   Kurdistan, Turkey; families; holidays), post types and their share (flight offers,
   packages, travel tips, trust / customer reviews), posts per week and times, language per
   platform, seasonal calendar (holidays, school breaks), weekly measurement sheet before any
   paid ads.
2. **Studio improvements:** items 2-4 of "Next" above (5 hooks, price guard + nights,
   standard caption fix).
3. **Publishing:** scheduling (item 1 above), then TikTok, then Google after API approval
   (case 4-4031000041536).
Reminder: the client tops up the Gemini credit before the session.

### Content strategy idea (client, 2026-12-15) - basis for track 1
Goal: reach and many more sales by posting useful, trustworthy content steadily, next to offers.
- Mix to start: ~60 % useful content, ~40 % offers; adjust after one month by the numbers.
- Useful content only from official/reliable sources; the client reviews every info post
  before publishing (a wrong visa/entry rule destroys trust).
- Every useful post ends with a clear step: website link or WhatsApp number.
- Sources (no leaked "free key" lists, ever): Auswaertiges Amt open data (travel warnings,
  entry rules, no key), RSS of German travel news sites and Google News topic feeds,
  NewsAPI/GNews free tiers only after checking commercial-use terms, Wikivoyage (reuse with
  attribution). Never copy articles: take the idea, write our own text, link the source.
- Plug the sources into "Ideen des Tages"; the studio drafts, the client approves, then auto-publish.
- Weekly measurement sheet is required; expect growth over months, not instantly.

### Strategy decisions (2026-12-15, continued)
- Compete on service quality and trust, never on price.
- One account per platform, languages rotate (one language per post, every post a different offer).
  Flights: German, Arabic, Kurdish (Badini) on Facebook/Instagram/TikTok. Packages and river
  cruises: German only. Google posts: German only. Turkish community not targeted.
- WhatsApp status stays separate: offers daily / every other day + important news, by hand.
- Posting almost daily, prepared weekly in one sitting and scheduled; a weak post is skipped.
- TikTok: photo carousels are the base, video is an extra. Q&A carousels (question on slide 1,
  answer, WhatsApp call to action) to raise time on post.
- Ideas accepted: weekly "price of the week", seasonal countdown series, behind the scenes,
  "von Halle nach ...", save-worthy checklists, weekly "ask us" carousel; customer questions
  become posts + short German website articles (SEO).
- Analytics later: import Meta/TikTok/Google stats into the studio and link them to sales;
  comments/DMs stay in Meta Business Suite (no own inbox).

### Sales baseline (Zoho Books export, aggregated only; files never stored)
Jul 2025 - 12 Dec 2026: 464 invoices, 342,161 EUR, average 737 EUR, median 500 EUR.
Jul-Nov 2026 vs 2025: 130,586 vs 76,094 EUR (+72 %). 2026 by month (EUR): Jan 4,232, Feb 25,107,
Mar 5,745, Apr 4,467, May 25,968, Jun 41,599, Jul 32,711, Aug 20,214, Sep 27,561, Oct 26,278,
Nov 23,823. Repeat customers: 86 of 166 made 83 % of invoices. Flight tickets > 95 % of revenue
(hotel, insurance, visa, car almost nil -> add-on opportunity; packages/cruises not yet sold).
**Goal 2027 (agreed): +25-30 %.** (Corrected 2026-12-16: 342k covered 17.5 months; 2026 is about
258k incl. an estimated Dec of ~20k, so the 2027 goal is about **325k EUR**, not 350-370k.)

### Season calendar 2027 (campaign starts ~1 month before)
| Occasion | 2027 date | campaign start |
|---|---|---|
| Ramadan / Eid al-Fitr | Fitr ~9-10 Mar (estimate) | early Jan |
| NRW Easter holidays | 22 Mar - 3 Apr | mid Feb |
| Newroz | 21 Mar | mid Feb |
| Easter | 28 Mar (Western), 2 May (Eastern) | Feb / Mar |
| Yezidi New Year (Carsema Sor) | a Wednesday in April - client to confirm | Mar |
| Eid al-Adha | ~16-17 May (estimate) | mid Apr |
| NRW summer holidays | 19 Jul - 31 Aug | Apr |
| Yezidi Tawaf in Armenia | last third of Sep | Aug |
| Cejna Cemaye, Lalish | ~6-13 Oct | Sep |
| NRW autumn holidays | 23 Oct - 6 Nov | Sep |
| Yezidi fast / Eida Ezi | Dec - client to confirm | Nov |
| Christmas + NRW winter holidays | 25 Dec; 24 Dec - 8 Jan 2028 | Nov |
Main campaigns: Fitr (Jan), Adha + summer (Apr). March/April is crowded - set priorities.
Open: Yezidi dates, other Iraqi Christian occasions, monthly targets.

### Google Business Profile API approved (2026-12-15, 20:46)
Case 4-4031000041536: project 1023297132850 (`media-travel-posts`, under the personal account)
allowlisted, default quota 300 QPM. Still to do: enable the needed APIs in Cloud Console
(posting uses the v4 localPosts API plus account/business information APIs), give the company
account that manages the Business Profile access to the project (or authorise with it),
then build German-only Google posting in the studio, later read performance stats.
Do not claim a Google partnership or endorsement publicly (policy).
Next session: scheduling + Google posting.

### Monthly targets 2027 (agreed 2026-12-16; 2026 +27 %, Islamic holidays ~11 days earlier)
Jan 9,000 | Feb 30,000 | Mar 8,000 | Apr 14,000 | May 30,000 | Jun 48,000 | Jul 40,000 |
Aug 25,000 | Sep 33,000 | Oct 32,000 | Nov 30,000 | Dec 26,000 = about 325,000 EUR (+26 %).
Compare actual vs target after every month and adjust.

### Campaign decision (2026-12-16)
Eid al-Fitr 2027: no big campaign (too little preparation time); runs as usual through WhatsApp
status and repeat customers. **Newroz (21 Mar) is the first full campaign** of the new strategy,
teaser from mid-February; it meets the start of the NRW Easter holidays (22 Mar).

### Newroz 2027 campaign rules (agreed 2026-12-16)
- Audience: Kurdish community only. Destinations Erbil, Duhok, Sulaymaniyah. Flight tickets only.
- Start early: teaser from end of January, offers from 1 February (7 weeks before 21 Mar); Fitr
  travellers in February may combine both holidays.
- Every campaign gets a short, non-political name in Badini (+ German), used as a fixed hashtag
  and a fixed small campaign design, repeated every year. (Names proposed by Claude were
  rejected; one "family" of names rejected.) Client examples: Lalish/Yezidi feasts, "Eid in our old village".
- One intro post per region's celebration in turn (Zakho, Duhok, Akre, Erbil, Sulaymaniyah ...),
  each ending with the nearest airport.
- The base content strategy always runs unchanged; a campaign is a temporary layer on top and
  takes at most about one third of the posts in its period.
- Consider: mixed community (Muslim, Yezidi, Christian) - Newroz as a national spring feast;
  Fitr close to Newroz; prices rise in March (say it honestly).
- Watch: security/political situation (stop festive posts if celebrations are cancelled); never
  promise the Akre festival (we sell flights only); check seat availability before an offer.
- Avoid: party flags, politicians, party colours, independence/border messages; mosques,
  minarets and religious symbols; airline names; false urgency; customer/children photos
  without written consent; mixing Sorani with Badini.

### Further ideas (accepted 2026-12-16; priority 1 and 3)
1. Campaign WhatsApp link: each campaign has its own prefilled WhatsApp message (e.g. "Newroz li
   Welat") to count real sales per campaign, not likes.
2. Community ambassadors: repeat customers share a photo/sentence after their trip (written
   consent), thanked with a small gift or discount.
3. Return reminder: two months before a season, a personal WhatsApp message to customers who
   travelled in the same season last year (data from Zoho) - only to those who agreed to be
   contacted (GDPR).
4. Own photo library: real Newroz photos from Zakho, Duhok, Akre, Erbil this year (with
   permission) for next year's campaign.
5. After every campaign a short review: what worked, what failed, sales vs target; record it here.
6. Trust moment: every campaign has at least one post showing service, not price (e.g. how we
   helped a customer whose flight was delayed).

### Campaign names and later topics (2026-12-16)
- The client chooses every campaign name himself (2-3 very emotional words). Claude does not
  propose names unless asked; it only reviews them against the "avoid" rules.
- Later topic: occasions and holidays in Germany that target people coming to Germany.

**The fixed content strategy (the constitution) lives in `studio/CONTENT_STRATEGY.md`.**

### Audience and season facts (client, 2026-12-16)
- Most customers are Yezidi (Badini Kurdish); Christian and Muslim customers are very few but may
  still be addressed.
- Main campaigns: Yezidi feasts (New Year/Carsema Sor in April, Cejna Cemaye in Lalish in
  October, Eida Ezi in December), Newroz and the NRW school holidays. Eid al-Fitr, Eid al-Adha
  and Christian feasts: greetings and normal content only, no big campaign. Tawaf feasts and
  Xidir Nebi: greetings only (few people travel for them).
- The February peak is not Eid: fares are cheapest in February and the first half of March, and
  people book then for the April holidays. February is the yearly "early booking season" (honest
  message: prices are lowest now). The Newroz campaign (offers from 1 Feb) carries this message
  together with the Easter holidays and Yezidi New Year. Feb target 30,000 stays; Jan 9,000 is
  kept and reviewed after January.
- Exact Yezidi dates for 2027: the client will confirm them later.

### Service expansion order (agreed 2026-12-16)
Rule: sell more to the people who already trust us before looking for a new audience
(margin about 7.6 %, flights > 95 % of sales).
1. Now: add-ons for existing flight customers - travel insurance (only 3 sold vs 382 tickets in
   17 months) and airport parking. Also supports the "we care about your whole trip" positioning.
2. In parallel, slowly: river and ocean cruises in German (already on the website via specials);
   long sales cycle, needs months of trust.
3. Later: tailor-made city trips (flight/train/stay/activities) with a service fee - fits the
   quality positioning but costs a lot of time per customer; after automation runs.
4. Not now: Alpine holiday homes (competes with Booking/Airbnb, low commission; at most a partner
   link on the website), occasions for people visiting Germany.

## 2026-12-17: TikTok publishing built, tested, submitted for review
- Code: `studio/tiktok.js` (+ tests), routes `/api/studio/tiktok/{status,connect,callback,
  disconnect,creator}`, publish route platform `tiktok`, dialog in `studio.html` (creator name,
  privacy choice without default, comments, commercial-content disclosure, Music Usage
  Confirmation). Tokens in `cache/tiktok-auth.json` (mode 600), refreshed automatically.
- TikTok photos must be at most 1080 px wide (`picture_size_check_failed` for our 2x slides):
  `downscaleJpeg` in `src/render.js` makes `<name>-tt1080.jpg` copies for TikTok only (3ae80be).
- Portal: app "Media Travel Publisher", Sandbox "test" (cloned from the draft), products Login
  Kit + Content Posting API (Direct Post on), redirect URI
  `https://carousel.media-travels.com/api/studio/tiktok/callback`, domain media-travels.com
  verified by a DNS TXT record at Hostinger (pull from /pub/ links), agency account added as
  target user. Sandbox keys `TIKTOK_CLIENT_KEY/SECRET` in `/opt/media-carousel/.env`.
- An unaudited app can only post to a PRIVATE account (`unaudited_client_can_only_post_to_private_accounts`);
  making the account private needs "Anzeigen-Autorisierung" switched off first. Done for the
  test only; the account is public again.
- Test post published (private, "Werbeinhalt"), screen recording (89 s, 41 MB) uploaded and the
  app submitted for review on 2026-12-17. Answer comes to admin@media-travels.com.
- After approval: put the Production keys into the server .env (same hidden-input command),
  recreate the container, connect the account again.
- Deferred fixes: show TikTok's error reason clearly in the studio; end long waits with a clear
  message (the browser waited a long time without feedback).

## 2026-12-17 (later): Google status, scheduling live, new app structure agreed

### Google Business Profile
- Enabled without problems in project `media-travel-posts` (number 1023297132850):
  `mybusinessaccountmanagement`, `mybusinessbusinessinformation`, `businessprofileperformance`.
- Enabling `mybusiness.googleapis.com` (v4, needed for localPosts) fails: PERMISSION_DENIED
  (`servicemanagement.services.bind`).
- The email support (case 4-4031000041536) answered that email is only for PII and sent us to the
  Business Profile API contact form. The client filled the form on 2026-12-17: API "GBP API v4.9",
  summary "Cannot enable mybusiness.googleapis.com (v4) - PERMISSION_DENIED", English text asking
  to enable v4. Waiting for their answer. OAuth must use the company account that manages the profile.

### Scheduling + calendar (commit c35a3b9, deployed and seen on the server)
- `studio/schedule.js` (+ tests): plan per language + platform, German time, 1 min to 120 days
  ahead, only approved drafts, never a platform already published. Stored in `draft.schedule`.
- `routes.js`: `publishVersion()` shared by manual and planned publishing; routes
  `POST /drafts/:id/schedule`, `DELETE /drafts/:id/schedule/:lang/:platform`,
  `POST .../now`, `GET /schedule?month=YYYY-MM`. Timer every 60 s publishes due posts one at a
  time; failure = red with "Erneut versuchen", never retried automatically; 429 waits a minute;
  more than 10 min late is marked `late`.
- Plans are cancelled when the text changes (that language), when slides/photos are regenerated
  or approval is withdrawn (all).
- `studio.html`: "📅 Planen" button under the publish buttons (only on approved drafts with at
  least one platform not yet published - a post published everywhere shows no Planen button);
  calendar section "📅 Kalender" (Monday first, colour per platform, ✓ / ⏰ / ⚠).
- Image choice per platform (code, not guessed): square slides if they exist, else portrait;
  story slides are never published as a post; TikTok gets 1080 px copies.
- Stories and Reels are NOT published automatically at all yet (buttons only make files), so
  they cannot be scheduled. Possible later via Meta API (Reels = video upload + processing;
  interactive story stickers are not possible by API).
- 94 studio tests pass. Not yet tried by the client with a new post.

### Client feedback: the studio page is too crowded and confusing (2026-12-17)
Problems found in the code: about 60 buttons; 9 different buttons to change a photo; file
download buttons (Instagram-Beitrag, TikTok-Beitrag, Facebook-Beitrag) look like publish
buttons; "Alles neu" (destructive) sits next to harmless buttons without confirmation; language
choice twice; text must be saved by hand.

### NEW APP STRUCTURE - APPROVED by the client (2026-12-17)
Rebuild the studio UI from scratch, phone first, installable as a web app (PWA, no store),
built BESIDE the current page (e.g. `/studio/app`) so the current page keeps working until the
new one is finished; server, publishing and scheduling rules stay unchanged.
Bottom bar (side menu on desktop): Start · Neu · (Beiträge) · Kalender · Mehr.
- **Start:** only what needs a decision: errors (red), drafts waiting for approval, today's plan.
- **Neu (the heart):** "enter the offer, the app does the rest". Four ways in:
  1. 🔴 **Partner-Angebote (live)** - the specials.de partner boxes (partner 993036, 15 flight
     routes + package top offers, `studio/offers.js`): tabs Flüge / Pakete, month choice, one
     row per offer (route, date, Hin & zurück / nur Hinflug, "ab" price). Tap offers: 1 offer ->
     Beitrag, 2-6 -> Karussell automatically, never more than 6.
  2. 📷 Foto oder PDF - any supplier (screenshot, price list, package/cruise brochure); the
     existing `/api/extract` and `/api/extract-pdf` read it; the type is detected automatically.
  3. ⭐ Gespeichert - Erbil daily prices, own offers.
  4. ✍️ Selbst schreiben - offer or info tip.
  Then: **Stimmt das?** (read fields, uncertain ones yellow, price never used before the client
  sees it) -> **Vorschau** (tabs per format: Beitrag, Karussell, Story, WhatsApp-Status, Reel;
  language tabs; drop a format with one tap) -> **Freigeben** -> **Veröffentlichen**
  (each format goes automatically to its fitting platforms; only "Jetzt" or "Planen").
- Platforms per format: Beitrag -> FB, IG, TikTok, Google, website; Karussell -> FB, IG,
  TikTok (Google: cover only); Story -> FB, IG (not built yet); Reel -> FB, IG, TikTok (not
  built yet); WhatsApp-Status -> always manual download (WhatsApp allows no automatic status
  posting) - make it one tap "download + open WhatsApp".
- Google post: one 4:3 image made automatically, short German text, one button; offers as type
  "Angebot" with start/end date so they disappear by themselves. Website: new "Aktuelles"
  section on media-travels.com filled automatically from German posts, offers vanish at their
  end date (work in the website repo, after the studio UI).
- One place per function: photo change = tap the photo (one menu: AI / library / own file);
  text = tap and edit, saved automatically; regenerate, delete, reject only behind the ✏️ menu
  with a confirmation; downloads in one separate "⬇ Herunterladen" menu, never next to publish.
- **Mehr:** Erbil daily prices, saved offers, photo library, music, accounts (Meta, TikTok).
- Second phase: a "Design" section (brand: logo, colours, fonts, contact and legal lines;
  templates per post type with live preview; sizes; cover/hook; photo rules). No free
  drag-and-drop editor (too big, weakens the brand).
- Build order (each step approved on its own): 1 shell + PWA + Start screen; 2 Neu flow;
  3 post screen + Vorschau; 4 Veröffentlichen/Planen + downloads; 5 Kalender + Mehr;
  6 switch (old page kept as fallback for a while). Not started yet.
- Clickable prototype (fake data only): https://claude.ai/artifact/QcWdwnHAEdqMJ2B1C1gTvQ ,
  source kept in `studio/prototype/studio-prototyp.html`; first screen drawing
  `studio/prototype/screens-first-draft.png`.

### THE POST TEMPLATES STAY AS THEY ARE (client, 2026-12-17)
- The client did NOT ask to change the templates. The studio uses `studio/templates/`
  (7 flight styles, one per weekday, see its README; `flight-simple` is the current main one:
  price box "97,59 EUR", "Düsseldorf ✈ Mallorca", "Hin & zurück", dates box, logo + "find your
  next YOU", price note). The old root `templates/` folder is from the first carousel app and
  is NOT the studio design - never show it as "current design".
- One-way vs round trip already works: one date = one-way, two dates = "Hin & zurück" + date
  range (`roundTrip` in planner.js/bundle.js, `TRIP` in render.js). Nothing to build there.

### Lesson for Claude (2026-12-17)
Long session, the start was compressed and Claude talked from incomplete memory: rendered the
old root templates as "current design" and proposed redesigns nobody asked for. The client was
rightly angry. Rule: read the code (and this file) before saying anything about how the app
works; never present a mockup as the current state; ask what the client means instead of
guessing; keep answers short, few options.

### Open non-code points
- Yezidi 2027 dates (client confirms), campaign names (client chooses), list of useful-info
  topics (30 % pillar).
- Waiting: TikTok review answer, Google v4 answer.

## 2026-12-18: new app steps 1-4 built (branch `studio`, NOT deployed)

### Rules agreed this session
- **Deploy the whole new app in one go, only when it is completely finished** and the client
  approves. Until then commit and push to `studio` only. The old page `studio/studio.html` stays
  untouched; the new app is at `/studio/app` (`studio/app/index.html`, plain JS, no build).
- **No templates now.** All new templates (Wichtige Info, Google/website posts, ...) come in the
  Design phase.

### Built (each step approved by the client)
| Commit | Content |
|---|---|
| `4901585` | step 1: shell (bottom bar, desktop side menu), PWA (manifest, network-only service worker, icons), Start (errors, waiting drafts, today's plan) |
| `763feac` | step 2a: Neu - partner offers (tabs Flüge/Pakete, month, 1 offer -> pick, 2-6 -> bundle, never more) |
| `827d83c` | step 2b: photo/PDF -> `studio/extract.js` (one Gemini call, strict field checks) -> "Stimmt das?" form (price first, always yellow; unsure fields yellow) |
| `ee24dd0` | step 2c: Gespeichert = own offers (Erbil prices / own offers are entered under Mehr - still old studio) |
| `753866e` | step 2d: types sea cruise (like river cruise) and hotel (key `mh-`, kicker "Hotel"); "Wichtige Info" tab disabled ("kommt mit dem Design") |
| `41ea9a6` | step 2e: Von Hand - same checked form, empty |
| `f9758ba` | step 3: post screen `#post/<id>`: slides, language tabs, caption edit + save, Neuer Text, own photo, approve / reject / undo / delete |
| `01bd39f` | step 4: publish now + schedule (platform rows: published / planned / failed + retry / cancel), TikTok options dialog (same rules as the old page), share/download post + story slides, copy text |

- Offer types (client): flight, hotel, sea cruise, river cruise, holiday home. **Cars and airport
  parking cancelled for now.** Announcements ("Wichtige Info") = manual text + background photo +
  brand template -> Design phase.
- Tests: 101 pass (`NODE_ENV=test node --test studio/*.test.js`). Checked with Playwright and
  mocked endpoints; real extraction checked on invented images.
- **Not tested for real:** a real PDF, a real holiday-home draft, real pick/bundle from the app,
  real publishing from the new app, the share sheet on a phone, PWA install with Basic Auth on the
  server (may ask for the password again once installed).
- Not moved to the new app yet: Reel video, detailed photo choice (link to the old studio).
- Pre-existing issues seen, not fixed (ask before changing): last slide "die Plätze sind begrenzt"
  (render.js ctaText) and captions "aber nicht mehr lange" (false urgency), "Link in der Bio",
  `#Herbsturlaub` always added, `createBundleDraft` drops `coverKeyword`, hooks not regenerated for
  a newly added language, duplicate `BCN` key in `QUERIES`, `src/extract-offer.js` still on
  gemini-2.5-flash. Badini word "ئوتێل" (hotel) needs a native check.

### Google Business Profile (2026-12-18)
- Google support answered: the private API is visible only to the account that filed the request.
  The client added `mediatravel2016@gmail.com` as Owner of `media-travel-posts` (invitation
  accepted) and enabled there `mybusiness.googleapis.com` (Private API, 100 create/day, 60/min),
  Account Management and Business Information. (Also enabled by mistake in the company account's
  "My First Project" `shining-sol-518113-e6` - disable later, tidy-up only.)
- **Design approved:** Google = 4th platform in the same Veröffentlichen screen (now + plan). One-time
  "connect Google" button (company account, OAuth like TikTok): client id/secret only in the server
  `.env`, refresh token in a cache file mode 600, scope `business.manage` only, nothing to the
  browser or logs. On connect the studio reads account + location id. Post: one image, German
  only, max 1500 characters, no hashtags, **no phone number in the text** (Google rejects it),
  button "Anrufen" (CALL). Client chooses per post. Consent screen must be **In production**
  (in Testing the refresh token dies after 7 days); one "unverified app" warning is accepted.
- **Client decision:** Google posts (= the website "Aktuelles" posts) are their own post type with
  their own style, not the carousel slides -> template in the Design phase. The connection is built
  first.

### Next steps (superseded, see the end of this file)
1. Google step 1 (client, guided one step per message): with the company account open
   `https://console.cloud.google.com/auth/overview?project=media-travel-posts` -> Get started:
   App name "Media Travel Publisher", support email = company mail, Audience External, contact
   email, agree, Create. Then: publish the app ("In production"), create the OAuth client (Web,
   redirect `https://carousel.media-travels.com/api/studio/google/callback`), client puts id/secret
   into the server `.env` (hidden input). Then Claude writes `studio/google.js` + routes + tests.
2. Then new app step 5: Kalender, then Mehr (Erbil prices, saved offers, library, music, accounts,
   logout); step 6 switch-over; then the single deploy.
3. Waiting: TikTok review answer (demo video sent 2026-12-17).

## 2026-12-18 (later): app structure for the weekly work and the reports (agreed with the client)
Rule (client): build in a logical order, not here and there. Structure (the app's workflow) is
separate from design (templates, text style, photo style).

Built today on branch `studio` (not deployed): `365330c`/`d79830a` flexible flight price form
(airport search from a built-in list, one-way / return, up to 6 flights, next flight copies the
previous one, saved together via `/own-offers/batch`); `be68bdc` Neu by kind first (Flug,
Pauschalreise, Hotel, Kreuzfahrt, Flusskreuzfahrt, Ferienhaus), then partner / photo or PDF / by
hand / saved (partner only for flight + package; hotel partner offers need a new reader, ask the
client how the partner offers hotels first; packages have no file/manual entry yet);
`bae796a` flights read from a photo or PDF into the flight form (prices and uncertain fields
framed yellow). "Eigene Angebote" in Mehr is now a duplicate - removal not yet approved.

### Weekly workflow (order is fixed)
0. Automatic: the app prepares next week's plan as empty slots from CONTENT_STRATEGY.md
   (day, time, platforms, pillar, language; pillar shares 40/30/20/10, at most one post per day
   per platform, Google twice a week 9-11 h German, Sunday rest, language rotation). The client
   may change a slot. So WHEN and WHERE come first.
1. The client opens a slot.
2. WHAT: content type from the slot's pillar and its source (offer: partner / file / by hand,
   as in Neu today; info: ideas from official sources; trust: by hand; closeness: occasion from
   the season calendar).
3. HOW: the format is chosen automatically from the content (one fact = single image; steps,
   Q&A or several offers = carousel); one tap to change; story is always generated as an extra
   size; Reel is an optional extra.
4. Preview in the slot's language, approve or reject.
5. Approve = scheduled at the slot's time automatically; shown in the calendar.
"Neu" stays for unplanned posts (e.g. a good offer today), then a time is chosen.

### Reports ("Zahlen" screen): weekly sheet of the six numbers + monthly target comparison
| Number | Collected by |
|---|---|
| 1 sales (count + sum) | client uploads the Zoho report, app sums (direct link maybe later) |
| 2 new WhatsApp chats | client types it (no API for the normal WhatsApp app) |
| 3 source of new customers | client types it; campaign WhatsApp messages help |
| 4 reach | app, from Meta / TikTok / Google |
| 5 saves and sends | app |
| 6 best / weakest post | app ranks, client adds a one-line note |
Client: about 10 minutes on Sunday. Monthly screen compares sales with the monthly targets.
Not checked yet: which statistics permissions Meta / TikTok / Google need (may need a new review).

### How the app chooses content and writes texts (principle agreed 2026-12-18)
**Rules choose, AI writes, code checks, the client decides.** The AI never picks the content.
1. Audience comes from the slot: Badini / Arabic = Iraqi and Kurdish community (flights home,
   families, occasions); German = Germans (packages, river cruises, Google, website).
2. Offer choice by coded rules, not AI: destination fitting the language (Erbil, Duhok,
   Sulaymaniyah first for kmr/ar), current season or campaign, no destination repeated in the last
   weeks, valid real price. The app shows the best 3; the client picks.
3. Useful info: only the agreed official sources; coded topic filter for our audience (entry to
   Iraq/Turkey, visas, German airports, strikes, baggage rules, school holidays); duplicates
   removed; a few headlines shown; after the client's choice the AI writes our own text and names
   the source (never copies).
4. Text: the AI gets a fixed brief built from CONTENT_STRATEGY.md (voice, tone per language, the
   slot's audience, one WhatsApp call to action, legal price notice).
5. Code check before the client sees it: no airline names, no false urgency, at most one "!",
   Western digits, price equals the offer, no phone number in Google text; failing texts are
   rewritten or shown with a warning.
6. Improvement: after the weekly numbers the client decides weight changes; nothing automatic.
Honest limits told: the filter is rough at first; text quality depends on the brief and review.
Known violation to fix (with approval): "die Plätze sind begrenzt" / "aber nicht mehr lange" in
render.js ctaText (false urgency).

## NEXT SESSION STARTS HERE (2026-12-18, end of session)
Branch `studio` = `origin/studio`; nothing of the new app is deployed (server still runs the old
studio; the Google code is not live). Tests: `NODE_ENV=test node --test studio/*.test.js` (110 pass).
Agreed build order, one approved step per message:
1. Finish the structure in order: decide removal of the duplicate "Eigene Angebote" in Mehr;
   Fotobibliothek, Musik; file/manual entry for Pauschalreise (needs server work); partner hotels
   (ask the client how the partner offers hotels).
2. Step 6: switch-over + one deploy (restore point first; then connect Google in Konten, test post).
3. Then the structure above: weekly plan (slots) -> content choice rules -> text brief + code check
   -> "Zahlen" reports (check statistics permissions first).
4. Design phase (templates, text style, photo style) separately.
Open with the client: Yezidi 2027 dates, campaign names, hotel source at the partner.
Done 2026-12-20 (branch `studio`): Eigene Angebote removed from Mehr (`39c4b06`), Fotobibliothek
(`f9c433a`, same server prompt `generateSubjectPhoto`, new "+ Neues Foto" per subject), Musik
(`f0404e4`), Pauschalreise by hand (saved as own offer `mp-`; packages need no server work for manual
entry, only file reading does).
Client note (2026-12-20): we need sources for music that may be used in posts without copyright
issues (royalty-free / licensed for commercial social media). To research and list with their
licence terms before relying on them; the Reel itself is still built in the old studio.
Package holidays also read from photo/PDF (`ca92e29`, new extract type `package` = hotel WITH
flight; "hotel" now means without flight - watch real files after deploy).
Partner hotel box (2026-12-20) POSTPONED by the client: `teaserHotels.html?access=<key>` works
(boxes 608e3eda..., then 269aa6db...; offer = <a class="teaser-small preload"> with hotel-title,
stars as fa-star, "Ort - Region - Land", room + board, "8 Tage (7 Nächte)", "p.P. ab N €", link
params regionId/giataId/duration). But the box ignores the chosen destination (Spain set, results
from Dubai, Turkey, Vietnam ...) and prices are implausible ("ab 6 €" for 7 nights in Dubai).
Next try: tab "Individuelle Hotels/Angebote", else write to partner support (German text offered).
Never publish its prices before their meaning is confirmed; reader must drop hotels outside the
box's country (like flight routes). The website also needs a hotel landing page with
`b2b.specials.de/index/jump/124/2818/993036/` entered as the box's target page.

## Design phase decisions (2026-12-20, client)
- New order of work: 1 design (templates) -> 2 news sources -> 3 content strategy inside the app
  (weekly plan, choice rules, publishing, connections, reports) -> 4 switch-over + ONE deploy last.
  This replaces "Step 6 switch-over" as the next step in the list above.
- The brand already exists and stays: navy + gold, logo, "find your next YOU", existing offer
  templates unchanged. No new brand, no extra brand settings.
- Every new template: logo at the top, slogan "find your next YOU" ALWAYS centred at the bottom,
  navy background with gold corner frame (like the closing slide), calm and uncluttered.
- Long text uses the clear sans font (Plus Jakarta Sans, heavy weight; add the real bold file when
  building), NOT the serif display font. Serif/script only for short headlines in offers/greetings.
- Approved mockups (scratchpad only, nothing built yet):
  - Wichtige Info: badge "Wichtige Info", title, 1-3 numbered points, source + date line, WhatsApp
    button. Only for things that change a trip (strike, airport closure, entry/visa rules,
    cancellations, office hours) - general advice belongs in the tips template.
    Arabic button text exactly: "للاستفسار راسلنا على الواتس اب". Arabic texts are checked by
    the client before publishing (my Arabic had grammar errors).
  - Google / website (German, 4:3, no phone number - Google adds "Anrufen"): (1) offer with photo:
    price plate "ab N EUR" + route at the top centre, open photo, logo + slogan at the bottom
    centre; conditions sentence in the post text, not on the image; (2) "Aktuelles": like Wichtige Info.
  - Greetings (occasions): full real AI photo matching the occasion (Newroz: spring mountains of
    Kurdistan), greeting in gold, two lines of wishes, no price, no religious symbols. Line-art
    drawings were rejected (not beautiful).
  - Q&A carousel: question slide (big gold "?"), answer slide (one bold sentence, short text,
    source + date), closing slide. Badge "Kundenfrage" when a real customer asked. Several
    questions in one post possible.
  - Tips carousel: cover with AI photo ("5 Tipps ..."), one slide per tip (big gold number), closing
    slide: 3-5 tips = 5-7 slides.
- Removed for good: customer story / testimonial (no customer photos at all, no reviews) and
  "behind the scenes" (needs own photos every time). Trust pillar = Q&A, Wichtige Info, Aktuelles.
  CONTENT_STRATEGY.md still to be updated accordingly (with approval).
- Campaigns are NOT an overlay on normal posts: each campaign has its own posts, offers, design and
  posting times (strategy section 8). Campaign templates (teaser, offer, reminder without false
  urgency, greeting) are postponed until the client chooses the Newroz campaign name.
- Known rule violations in existing templates, waiting for the client's decision: no "ab" before
  the price on flight/package slides; price notice tiny and not the agreed wording; ctaText
  "die Plätze sind begrenzt" (false urgency).
- Next: research news sources (official, with terms of use), then music sources.

## News and music sources (2026-12-20, client)
- Existing sources in `news-sources.js` (feeds, Wikivoyage, school/public holidays, Open-Meteo,
  Auswärtiges Amt) could not be checked from the cloud session (network blocks the hosts); check
  them on the server after the deploy.
- The SAD filter (drops strikes, cancellations, warnings, closures) stays for the daily ideas only.
  "Wichtige Info" gets its own path from official sources and is NOT run through SAD.
- Important notices, split (client approved):
  - automatic suggestion: when the Auswärtiges Amt page of a watched country (IQ, TR, ...)
    changes, the studio suggests a notice; we name the AA and link its page, we do not copy or
    shorten its text (AA open-data terms: full, current, clearly attributed);
  - by hand (client writes them in the Wichtige Info template): airport strikes in Germany
    (announced by unions/airlines 1-2 days before; ADV adv.aero as reference), Erbil airport
    news (official site unclear; Kurdistan24 is press, not an official source), Kurdistan entry /
    visa rules (official: visit.gov.krd, services.gov.krd; commercial visa sites contradict).
- Music: platform libraries (Meta Sound Collection, TikTok Commercial Music Library) work only
  inside the apps, not through the publishing APIs. Client decision: the studio keeps mixing the
  music itself and publishes automatically, with FREE music from Pixabay. Rule: only tracks whose
  Pixabay page says they are NOT registered with Content ID; keep the track page URL as licence
  proof. Known risk told to the client: Pixabay terms say promotional use "may need consent".
  Paid alternative if problems appear: Epidemic Sound business plan.
- Next: phase 3, content strategy inside the app (weekly plan, choice rules, publishing,
  connections, reports).

## NEXT SESSION STARTS HERE (2026-12-20, end): discuss in depth, nothing built
The client REJECTED the weekly plan mockup (6 slots Mon-Sat, pillars 40/30/20/10, rotating
languages, Google twice a week). Reasons: image generation cost, the same post must go everywhere,
image prompts for non-offer posts are not tuned. Open points, in this order:
1. Weekly plan: rethink from scratch (the "Weekly workflow" section above is no longer agreed).
2. Cost: how many posts per week; photo library first, new AI photo only when none fits.
3. One post everywhere: the same post on Facebook, Instagram, TikTok, stories and WhatsApp
   status (story size made automatically from the post).
4. Language: one language per post, or one version per language of the same post (same image,
   translated text)? Google and website stay German only.
5. Image prompts: tune per post type (tips, greetings, place stories, ...) BEFORE the weekly plan;
   only the destination photo prompt is tuned today.
Points 3 and 4 contradict CONTENT_STRATEGY.md (sections 1 and 4); any decision is recorded there
with its date, with the client's approval.
6. Website articles in several languages (client question 2026-12-21, for SEO). Fact from the
   website memory: the site already has 5 locales `/de /en /ar /ckb /kmr` (next-intl, hreflang
   headers, sitemap with alternates); the blog/travel guide is deferred (no schema yet).
   Points told to the client: one URL per language + hreflang (exists), human-checked
   translations (thin machine text hurts), Badini helps readers more than search; Google
   Business posts stay German. Decide which languages "Aktuelles"/articles get.

## Decisions 2026-12-22 (client), recorded in CONTENT_STRATEGY.md too
- Point 4: one language per post, languages rotate (strategy unchanged).
- Points 2+3: one post EVERY day (Sunday included). Same post automatically on Facebook,
  Instagram, TikTok, Facebook + Instagram stories. TikTok story by hand (Content Posting API has
  photo/video posts only, no stories). WhatsApp status by hand, offers + important notices only.
- Point 6: Google = German version of the week's best 1-2 posts, same image (no extra cost);
  "Aktuelles" mirrors Google. Website: destination pages fed automatically (offers, Q&A, tips),
  one article a week (de + ar first, client approves), no page per daily post. Built in the
  website repo; its blog is still deferred.
- Strategy file updated: customer stories / behind the scenes removed from the trust pillar.
- Still open: 5 image prompts per post type (next), then 1 the weekly plan on these decisions.
- TikTok portal (screenshot 2026-12-22): Production version is "Draft" with no scopes and a
  "Submit for review" button - not approved for Production yet. Check the app review status and
  the e-mail to admin@media-travels.com.
- 2026-12-22 (later): the 2026-12-17 submission never reached TikTok (Production draft had no
  products/scopes, no e-mail came). Fixed in the Production version: Login Kit (redirect URI
  above), Content Posting API with Direct Post, scopes user.info.basic, video.publish,
  video.upload (included with the product; draft upload is NOT built, the review text says so).
  Review text shortened to 931 chars; submitted. Status "In review" (TikTok warns reviews take
  longer than usual). Do not press "Recall" or edit Production while in review.

## Decisions 2026-12-22 (end), see CONTENT_STRATEGY.md section 4
- Supersedes "same post goes to the stories": stories + WhatsApp/TikTok status = offers only.
- Fixed week agreed (Mon/Wed/Fri offers, Tue info/myth, Thu destination, Sat guess/this-or-that,
  Sun Q&A). Quarter content written in advance. Campaigns: max 2 posts a day in season.
- Tests 2026-12-22 REJECTED: AI-only greeting (Newroz) and tips (suitcase) posts from a topic name;
  text was banal, suitcase-with-mountains photo unrealistic and cliche. Lesson: AI cannot invent
  useful knowledge; the content needs real sources. Rule: a carousel has ONE topic and a cover
  photo that expresses that topic fully. The client has little time to write or review.
- Next session topics (client): 1 sources and the content itself (quarter 1, start with the 12
  Thursday destinations); 2 campaigns; 3 offers and their kinds; 4 more destination boxes and
  packages on the website; 5 offer and topic pages on the website + Google Business; 6 landing
  pages that collect phone numbers / e-mails for e-mail campaigns (needs GDPR consent, double
  opt-in). Image prompts per type wait until the content is chosen.

## Decisions 2026-12-23 (client), details in CONTENT_STRATEGY.md section 4
- Q1 Thursday destinations fixed; Q2 is a draft; lead-in rule Sun->Mon, Tue->Wed, Thu->Fri.
- Next: flight offer destinations for Mon/Wed in Q1 (26 slots); Sun/Tue topics follow from them.
- 2026-12-23: flight offer plan Q1 agreed (Mon Iraq carousel weekly with Sun Iraq/transit Q&A;
  Wed themed carousels with Tue lead-in table). Next: Thursday post content + Friday package.

## Session 2026-12-23 (content strategy Q1, post formats) - READ FIRST next session
All decisions are in `studio/CONTENT_STRATEGY.md` section 4 (commits 36ebb61..dd4e4e9).
- Q1 topics fixed for every weekday (Thu destinations, Mon/Wed flight carousels with Tue lead-ins,
  Sun Iraq/transit Q&A, Sat guess / this-or-that).
- Foreign Office rule: no destination under a travel warning or "advise against travel". Found:
  AA advises against UAE/Qatar travel -> Dubai/Gulf replaced (Madeira, Mexico test, Morocco,
  North Africa 2). Iraq Monday carousel and Turkey stay (client: "change nothing else").
- Formats approved (mockups only, built in the scratchpad, nothing in the app yet):
  Thu 9 slides photo/blue alternating (Madeira test); Fri 2 slides hook photo + blue offer table
  (max 4 rows, month instead of dates, no hotel photos); Tue 4 slides (1 photo + 3 blue, honest
  sources); Sat ONE slide, answer the next day. Principle: photo = hook, blue = information.
  Carousels always swipe left to right, also in Arabic.
- Flight carousels: keep the app design; only `flight-simple` every day (already so in
  STYLE_BY_WEEKDAY); other 8 template files unused. Avoid repeating a destination in one
  carousel (mixed destination/departure photos are not acceptable). Rejected: blue slides without
  photos, photo per destination + table.
- Violations fixed in `8d6bbbf` (only 3 lines of text + "ab" word in flight-simple/flight-band
  price box): agreed price notice, no false urgency in ctaText. Not touched (client decides):
  `notice` label "wer früh bucht..." on closing slides of unused templates, Badini price notice,
  caption texts in captions.js (still have urgency: fallbackBody / notice).
- Lesson: the client said "fix the violations" and Claude changed extra things (font size,
  captions) -> reverted (03e7b76). Never change templates or anything beyond the exact request;
  show each exact change first. Also: do not present an existing template as if new without
  saying so; do not propose redesigns after the client approved "as is".
- Editing rule for new post types: text and photo separate; a word change re-renders from the
  saved photo, never a new image.
- NEXT: Sunday Q&A format (proposed: 4 slides like Tuesday, photo + answer + "careful" + "tomorrow
  Iraq offers"); answers marked "own" need the client's 1-2 sentences. Then: campaigns, offer
  types, website boxes/pages, Google, landing pages; later build the approved formats in the app.
- TikTok review still "In review" (no answer yet).

## Session 2026-12-24 (content strategy, Newroz campaign)
- All decisions are recorded in studio/CONTENT_STRATEGY.md (Newroz section): fixed campaign
  template (photo + navy band with gold line) for ALL campaign posts of every future campaign;
  no place names on generated images; Arabic + Kurdish Badini (Arabic script) only;
  campaign volume ~15 feed posts, ~25 stories, 3 WhatsApp messages.
- NEXT: fix the offer carousel (departure airport clearly visible), get it approved; then the
  greeting post; feast-post texts; Yazidi New Year (14 April 2027).
- Generated images live only in the scratchpad /tmp/claude-0/s/427905347624/scratchpad/nw/
  (newroz1..7 incl. 2b/4b/6d, n8, n9b, n10) - not durable; store them before they are lost.
- Client feedback: reply in Arabic ONLY (English slipped in twice); listen to the exact
  structure he describes instead of re-guessing; no childish icons/drawings.

## TikTok production review REJECTED (2026-12-24)
Reviewer: regular apps are for commercially available apps serving external users; internal
tools publishing to a single brand's own account are not eligible. Not fixable by resubmitting.
Client decision: NEVER use an external scheduling tool (not even a free one). TikTok = the app
prepares video + caption + hashtags; the client uploads them in TikTok's OWN scheduler (TikTok
Studio on the web, client decision 2026-12-24), a few days ahead, usually once a week.
The existing TikTok code stays in the repo, unused for publishing.

## NEXT SESSION STARTS HERE (2026-12-24, end)
Client goal: within ~48 hours build the app fully and schedule H1 2027 incl. campaigns.
Told honestly: offers Feb-Jun do not exist yet (no invented offers), other campaigns not planned.
Agreed order (proposed, client not yet started it):
1. Read studio/app/index.html + render.js, then present a build plan for campaign support
   (campaign template photo+navy band, image library studio/campaigns/newroz-2027/, offer
   carousel cover + one offer per navy slide + closing slide with navy bg, smaller WhatsApp,
   e-mail, no end note; language chosen per post; per-language hashtag) - nothing edited yet.
2. Schedule the Newroz campaign 1 Feb - 21 Mar 2027 (10 feast posts + greeting, offers when they arrive).
3. Weekly fixed posts for H1.
4. Full test, then the single deploy.
Content state: everything approved is in CONTENT_STRATEGY.md (Newroz complete except the Badini
native check). Next campaign to plan: Yazidi New Year 15 Apr 2027.
TikTok: production rejected; posted via TikTok's own web scheduler (see section above).
January offer hook (German) still open: client rejected "Neues Jahr, alte Heimat." and the
first alternatives; no choice made.

## NEW DIRECTION - in-app assistant (2026-12-25/26) - READ FIRST, supersedes "NEXT SESSION" above
Client: the app must not depend on Claude making photos/texts in code. An AI assistant chat INSIDE
the app does the work through the app's tools; the app renders, stores, schedules, publishes.
- Constitution: studio/assistant/CONSTITUTION.md (approved; system instruction of every request).
  Includes 4a captions/hashtags (#MediaTravel), 9a preview/edit/new-image rules, overlapping
  campaigns (Newroz 1 Feb-21 Mar, Yezidi New Year 22 Mar-14 Apr 2027), AA warnings = client decides.
- Method (promised): client describes -> phone mockups -> no code before "this is what's in my
  head" -> record here -> compare result with mockups after each step.
- Approved mockups: chat, draft card in the chat, preview before approval (approve+schedule only
  there), ideas before a new image, learning proposal card.
- Build order (approved 2026-12-26): assistant steps first (1 chat - done 17052a2; 2 draft +
  preview; 3 new image with ideas first; 4 approve/schedule from preview; 5 memory + learning),
  then the four fixed-week templates one by one (Thu destination, Fri package, Tue/Sun Q&A, Sat),
  each shown in all sizes/languages first, then campaigns via the assistant.
- Template status: built = flight-simple (Mon/Wed), campaign template, greetings, Google post.
  Approved only as mockups = Thu, Fri, Tue/Sun, Sat. Old package templates with hotel photos and
  the "Magazin" format stay unused.
- Model: gemini-3.8-flash (newest stable; Pro models only as preview). Env STUDIO_ASSISTANT_MODEL.
- Open before deploy: own key STUDIO_ASSISTANT_KEY (client creates it, hidden input on the server,
  when he is at the computer), small code change to read it, then backup + deploy.

## Session 2026-12-26 (long) - READ FIRST next session, supersedes "Open before deploy" above
Server = branch `studio` = `0d968ae` (all below deployed and checked by the client on his phone).
Restore point: tag `server-vor-assistent-2026-12-26` (= `95aaabe`) + cache backup
`/opt/backups/media-carousel-cache-2026-12-26.tgz`.
- Assistant: "Media Assistent", German only. Model `gemini-3.1-pro-preview`, automatic fallback to
  `gemini-3.8-flash` (STUDIO_ASSISTANT_MODEL). Key STUDIO_ASSISTANT_KEY falls back to GEMINI_API_KEY
  (client: no new key needed).
- UI rule (client, firm): the whole app UI is German (English allowed), NEVER one Arabic word,
  left-to-right. Chat: user bubble right, assistant left.
- One closing slide for every template (`studio/closing.js`): WhatsApp prominent, gold rule, e-mail,
  spaced MEDIA-TRAVELS.COM.
- Turkish cities: not our focus, but allowed when the client gives such offers.
- Simplified post screen (client: "the app became too complicated"): caption, Freigeben/Ablehnen,
  then three cards Beitrag / Story / TikTok. Archive page (Mehr -> Archiv) with all drafts.
- Partner offers: the LANGUAGE is chosen BEFORE the carousel is made (chips de/ar/ckb on the
  pick bar; button "Sprache wählen" until one is chosen). Client repeated this many times.
- Every post is rendered in two sizes: story 9:16 and post 4:5. The SQUARE size was removed
  (client; 4:5 serves Facebook, Instagram and Google - Google showed the 4:5 image whole;
  TikTok and stories are 9:16). Old drafts with square still work.
- Scheduling verified live: post on Facebook, Instagram, Google; Instagram story and Facebook
  story (all slides, one story each). WhatsApp status stays manual ("Teilen").
  Plan dialog: radio "Zum Zeitpunkt planen" / "Jetzt veröffentlichen" (time field disabled for
  "Jetzt"; the old checkbox let the browser block OK with a past time).
- Unexplained once: in the first scheduling test Instagram did not enter the schedule although
  it was ticked. Not reproduced. If it happens again, check the draft's schedule at once.
- Season hashtag follows the travel date (#Winter/Frühlings/Sommer/Herbsturlaub, German only).
- Cover of offer posts: lines start under the masthead and shrink until they end above the gold
  bar (5th offer was hidden). The cover shows at most 6 offers (old decision).
- Lessons: test buttons by clicking (Playwright), not only screenshots - a null element
  (`#pFile`) once killed every button on the post screen. No extra options; ask before building.
- Arabic city names missing for some airports (LHR London, CDG Paris seen in a test) - check
  `CITY` in captions.js when real offers show Latin names in Arabic.

### NEXT (client's list)
0. FIRST AND MOST IMPORTANT (client 2026-12-26): schedule the posts of QUARTER 1 (Q1 2027)
   with the Media Assistent, following the approved Q1 content strategy (CONTENT_STRATEGY.md,
   weekly plan). Every post prepared by the assistant, approved and scheduled by the client.
1. One-week real trial with the Media Assistent; the client sends remarks, fix one by one.
2. Badini native check of the Kurdish texts (prepare a list for a native speaker).
3. Website articles: own session, agree the design first (other project, multi-language, client
   approves each article).
4. Later: Q2 planning with the assistant, campaigns (Newroz, Yezidi New Year 2027).
5. Remind the client to delete the session's Gemini proxy key from the cloud environment secrets.
