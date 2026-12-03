'use strict';
// Run: node scripts/test-internal-links.js
const assert = require('assert');
const { createLinker, POST_LINKS, GUIDES, SERVICE_GUIDES } = require('./internal-links');

const hubs = [
  ['austin', '78735', 'Austin'], ['austin', '78749', 'Austin'], ['austin', '78746', 'Austin'],
  ['buda', '78610', 'Buda'], ['kyle', '78640', 'Kyle'], ['addison', '75001', 'Addison'], ['allen', '75002', 'Allen']
].map(([citySlug, zip, city]) => ({ state: 'texas', citySlug, zip, city }));
const graph = { 78735: ['78749', '78746'], 78749: ['78610'], 78746: ['78640'], 75001: ['75002'] };
const { apply, neighbours } = createLinker(hubs, graph);

// Nearby areas follow the graph, never the state's lowest ZIPs.
const n = neighbours('texas', 'austin', '78735');
assert.deepEqual(n.sameCity.map(h => h.zip), ['78749', '78746']);
assert.deepEqual(n.others.map(h => h.city), ['Buda', 'Kyle']);
assert(!n.others.some(h => h.city === 'Addison'), 'Lowest-ZIP towns must not leak in');

const page = (canonical, body) => `<html><head><title>T</title><link rel="canonical" href="https://homeplumbingusa.com${canonical}"><meta name="robots" content="index, follow"></head><body>
<nav><a href="/about.html">About</a><a href="/texas/">Areas</a></nav><main>${body}</main>
<footer><a href="/privacy-policy">P</a><a href="/terms-and-conditions">T</a><a href="/blog">B</a></footer></body></html>`;

// City service page
const svc = page('/texas/austin-78735/drain-cleaning/',
  '<h1>Drain Cleaning in Austin</h1><a href="/texas/">Texas</a>"https://homeplumbingusa.com/texas/"<section><h2>Need Professional Drain Cleaning?</h2></section>');
const s1 = apply(svc);
assert.equal(apply(s1), s1, 'service page idempotent');
assert(s1.includes('href="/texas/austin-78735/water-heater-repair/"'), 'same-ZIP sibling service');
assert(!s1.includes('href="/texas/austin-78735/drain-cleaning/"'), 'no self link');
assert(s1.includes('href="/texas/buda-78610/drain-cleaning/"'), 'same service nearby');
assert(s1.includes('href="/blog/hydro-jetting-vs-snaking/"'), 'matching guide');
assert(s1.indexOf('internal-links:start') < s1.indexOf('Need Professional'), 'block sits before the CTA');
assert(!s1.includes('href="/texas/"') && s1.includes('href="/state/texas/"'), 'breadcrumb skips redirect');
assert(s1.includes('"https://homeplumbingusa.com/state/texas/"'), 'JSON-LD breadcrumb skips redirect');
assert(s1.includes('href="/about"') && s1.includes('href="/privacy-policy/"') && s1.includes('href="/blog/"'), 'canonical header/footer targets');
assert(s1.includes('<h1>Drain Cleaning in Austin</h1>'), 'H1 untouched');

// City hub
const card = (slug, zip) => `<div class="area-card" style="x"><div><h3>X</h3></div><a href="/texas/${slug}-${zip}/" style="y">
        Schedule Service <i class="fas fa-arrow-right"></i>
      </a>
    </div>`;
const hub = page('/texas/austin-78735/', `<a href="/texas/austin-78735/drain-cleaning/" style="c">
  Learn More <i class="fas"></i></a><section class="section" id="areas"><div>${card('addison', '75001')}${card('allen', '75002')}</div></section>`);
const h1 = apply(hub);
assert.equal(apply(h1), h1, 'hub idempotent');
assert(!h1.includes('addison-75001') && !h1.includes('Schedule Service'), 'old lowest-ZIP cards replaced');
assert(h1.includes('Plumbers in Buda 78610') && h1.includes('href="/texas/austin-78749/"'), 'neighbour cards with descriptive anchors');
assert(/Drain Cleaning in Austin\s*<i/.test(h1) && !h1.includes('Learn More'), 'descriptive service anchors');

// State hub without coverage
const thin = page('/state/arizona/', `<div class="areas-grid" id="areas-grid">
  <div class="no-providers-container"><h3>No Local Providers Found Yet</h3><form><input></form></div>
</div><p>after</p>`).replace('</head>', '<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2" defer></script></head>');
const t1 = apply(thin);
assert.equal(apply(t1), t1, 'thin hub idempotent');
assert(t1.includes('content="noindex, follow"'), 'thin hub noindexed');
assert(!t1.includes('supabase-js') && !t1.includes('No Local Providers'), 'dead lookup and fake form removed');
assert(t1.includes('href="/state/texas/" class="area-card"') && t1.includes('<p>after</p>'), 'static links, rest intact');
const covered = apply(page('/state/texas/', '<div id="areas-grid"><a class="area-card" href="/texas/austin-78735/">A</a></div>'));
assert(covered.includes('content="index, follow"'), 'covered state hubs stay indexable');

// Blog post
const post = apply(page('/blog/hydro-jetting-vs-snaking/', '<h1>Post</h1>'));
assert.equal(apply(post), post, 'post idempotent');
assert(post.includes('href="/services#drain-sewer"') && post.includes('href="/blog/toilet-facts-and-running-fixes/"'), 'post links services and related guides');

// Every guide gets at least 2 inlinks from other posts; every mapped slug exists.
const inl = {};
for (const [, , rel] of Object.values(POST_LINKS)) for (const r of rel) inl[r] = (inl[r] || 0) + 1;
for (const g of Object.keys(GUIDES)) assert((inl[g] || 0) >= 2, 'guide needs 2+ inlinks: ' + g);
for (const list of Object.values(SERVICE_GUIDES)) for (const g of list) assert(GUIDES[g], 'unknown guide ' + g);

// Homepage-style links
const home = apply(page('/', '<a href="/state/colorado/">CO</a><a href="/blog?category=water-heaters">W</a>'));
assert(home.includes('href="/colorado/"') && home.includes('href="/blog/?category=water-heaters"'));

// Merged city pages: one hub for several ZIPs; links to those ZIPs go to the city page.
{
  const mhubs = [
    { state: 'florida', citySlug: 'miami', zip: null, zips: ['33122', '33125'], city: 'Miami' },
    { state: 'florida', citySlug: 'miami-gardens', zip: '33056', city: 'Miami Gardens' },
    { state: 'florida', citySlug: 'hialeah', zip: '33010', city: 'Hialeah' }];
  const L = createLinker(mhubs, { 33122: ['33125', '33010'], 33010: ['33122'] });
  const nb = L.neighbours('florida', 'miami', null);
  assert.deepEqual(nb.others.map(h => h.city), ['Hialeah', 'Miami Gardens'], 'graph first, then towns named after the city');
  const other = L.apply(page('/florida/hialeah-33010/', '<a href="/florida/miami-33125/">M</a><a href="/florida/miami-33125/drain-cleaning/">D</a>'));
  assert(other.includes('href="/florida/miami/"') && other.includes('href="/florida/miami/drain-cleaning/"') && !other.includes('miami-33125'), 'merged ZIP links rewritten');
  const stateHub = L.apply(page('/state/florida/', ['33122', '33125'].map(z => `\n<a href="/florida/miami-${z}/" class="area-card"><span class="area-title">Miami</span><div class="area-zip">${z}</div></a>`).join('')));
  assert.equal((stateHub.match(/class="area-card"/g) || []).length, 1, 'one card per merged city');
  assert(stateHub.includes('<div class="area-zip">2 ZIP codes</div>'));
  const cityPage = L.apply(page('/florida/miami/drain-cleaning/', '<h1>D</h1><section><h2>Need Professional Drain Cleaning?</h2></section>'));
  assert(cityPage.includes('More plumbing services in Miami<') && cityPage.includes('href="/florida/hialeah-33010/drain-cleaning/"'), 'city-level service block');
  assert.equal(L.apply(cityPage), cityPage, 'city page idempotent');
}

console.log('internal-links tests passed');
