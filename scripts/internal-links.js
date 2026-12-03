'use strict';
// Internal-link post-processor for generated pages. Idempotent: apply(apply(x)) === apply(x).
// It never changes titles, canonicals, H1s or body copy; it only adds link blocks and fixes link targets.
//  - City service pages: block with same-ZIP services, the same service in nearby areas, and matching guides.
//  - City hubs (TX/FL/AK): "nearby areas" chosen by ZIP proximity instead of the state's lowest ZIPs.
//  - Descriptive anchors instead of "Learn More" / "Schedule Service" / "View Hub".
//  - Breadcrumb state links point at /state/<state>/ (the old /texas/ etc. redirect there).
//  - Header/footer links point at canonical URLs (no .html duplicates, slash forms of legal pages).
//  - Blog posts: related guides by topic, plus links to service sections and state hubs.
//  - State hubs without coverage: static links to covered states, noindex,follow, no dead Supabase call.
const fs = require('fs');
const path = require('path');
const cp = require('child_process');

const DOMAIN = 'https://homeplumbingusa.com';
const ROOT = path.join(__dirname, '..');
const STATES = {
  texas: { code: 'TX', name: 'Texas', hub: '/state/texas/' },
  florida: { code: 'FL', name: 'Florida', hub: '/state/florida/' },
  alaska: { code: 'AK', name: 'Alaska', hub: '/state/alaska/' },
  colorado: { code: 'CO', name: 'Colorado', hub: '/colorado/' }
};
const SERVICES = [
  ['drain-cleaning', 'Drain Cleaning'], ['burst-pipe-repair', 'Burst Pipe Repair'],
  ['water-heater-repair', 'Water Heater Repair'], ['sewer-line-repair', 'Sewer Line Repair'],
  ['emergency-plumbing', 'Emergency Plumbing'], ['leak-detection', 'Leak Detection'],
  ['gas-line-repair', 'Gas Line Repair'], ['water-line-repair', 'Water Line Repair']
];
const SERVICE_NAME = Object.fromEntries(SERVICES);
const GUIDES = {
  'bathroom-remodel-plumbing-ideas': 'Remodel & Renovation Plumbing Ideas',
  'detect-hidden-water-leaks-damage': 'How to Spot Concealed Plumbing Leaks Early',
  'diy-vs-pro-plumbing-repairs': 'DIY vs. Pro: Plumbing Fixes You Can and Can\'t Do Yourself',
  'faucet-fixture-low-pressure-tips': 'How to Fix Low Water Pressure at Faucets',
  'hard-water-effects-on-plumbing': 'What Hard Water Does to Pipes & Fixtures',
  'how-to-install-water-softener-pre-plumbed-house': 'How to Install a Water Softener in a Pre-Plumbed House',
  'how-to-shut-off-main-water-valve': 'How to Shut Off Your Main Water Valve',
  'hydro-jetting-vs-snaking': 'Hydro-Jetting vs. Snaking for Clogged Drains',
  'money-saving-home-plumbing-tips': 'Money-Saving Plumbing Tips',
  'prevent-frozen-pipes-winter-guide': 'How to Protect Pipes from Freezing',
  'sump-pump-failure-basement-protection': 'Sump Pump & Basement Protection',
  'toilet-facts-and-running-fixes': 'How to Fix a Running Toilet',
  'warning-signs-water-heater-failing': 'Warning Signs Your Water Heater Is Failing'
};
const SERVICE_GUIDES = {
  'drain-cleaning': ['hydro-jetting-vs-snaking', 'toilet-facts-and-running-fixes'],
  'sewer-line-repair': ['hydro-jetting-vs-snaking', 'sump-pump-failure-basement-protection'],
  'water-heater-repair': ['warning-signs-water-heater-failing', 'hard-water-effects-on-plumbing'],
  'leak-detection': ['detect-hidden-water-leaks-damage', 'sump-pump-failure-basement-protection'],
  'burst-pipe-repair': ['prevent-frozen-pipes-winter-guide', 'how-to-shut-off-main-water-valve'],
  'emergency-plumbing': ['how-to-shut-off-main-water-valve', 'prevent-frozen-pipes-winter-guide'],
  'water-line-repair': ['faucet-fixture-low-pressure-tips', 'how-to-install-water-softener-pre-plumbed-house'],
  'gas-line-repair': ['diy-vs-pro-plumbing-repairs', 'money-saving-home-plumbing-tips']
};
// Blog post -> [services page section, its label, related posts]
const POST_LINKS = {
  'hydro-jetting-vs-snaking': ['drain-sewer', 'Drain & sewer services', ['toilet-facts-and-running-fixes', 'money-saving-home-plumbing-tips', 'diy-vs-pro-plumbing-repairs']],
  'warning-signs-water-heater-failing': ['water-heaters', 'Water heater services', ['hard-water-effects-on-plumbing', 'how-to-install-water-softener-pre-plumbed-house', 'money-saving-home-plumbing-tips']],
  'detect-hidden-water-leaks-damage': ['leaks-pipes', 'Leak & pipe services', ['sump-pump-failure-basement-protection', 'how-to-shut-off-main-water-valve', 'prevent-frozen-pipes-winter-guide']],
  'prevent-frozen-pipes-winter-guide': ['leaks-pipes', 'Leak & pipe services', ['how-to-shut-off-main-water-valve', 'detect-hidden-water-leaks-damage', 'sump-pump-failure-basement-protection']],
  'how-to-shut-off-main-water-valve': ['emergency', 'Emergency plumbing', ['prevent-frozen-pipes-winter-guide', 'detect-hidden-water-leaks-damage', 'diy-vs-pro-plumbing-repairs']],
  'sump-pump-failure-basement-protection': ['fixtures-pumps', 'Fixture & pump services', ['detect-hidden-water-leaks-damage', 'prevent-frozen-pipes-winter-guide', 'how-to-shut-off-main-water-valve']],
  'hard-water-effects-on-plumbing': ['water-heaters', 'Water heater services', ['how-to-install-water-softener-pre-plumbed-house', 'faucet-fixture-low-pressure-tips', 'warning-signs-water-heater-failing']],
  'how-to-install-water-softener-pre-plumbed-house': ['fixtures-pumps', 'Fixture & pump services', ['hard-water-effects-on-plumbing', 'bathroom-remodel-plumbing-ideas', 'warning-signs-water-heater-failing']],
  'faucet-fixture-low-pressure-tips': ['fixtures-pumps', 'Fixture & pump services', ['hard-water-effects-on-plumbing', 'bathroom-remodel-plumbing-ideas', 'toilet-facts-and-running-fixes']],
  'toilet-facts-and-running-fixes': ['fixtures-pumps', 'Fixture & pump services', ['money-saving-home-plumbing-tips', 'hydro-jetting-vs-snaking', 'diy-vs-pro-plumbing-repairs']],
  'money-saving-home-plumbing-tips': ['leaks-pipes', 'Leak & pipe services', ['toilet-facts-and-running-fixes', 'faucet-fixture-low-pressure-tips', 'warning-signs-water-heater-failing']],
  'diy-vs-pro-plumbing-repairs': ['emergency', 'Emergency plumbing', ['how-to-shut-off-main-water-valve', 'bathroom-remodel-plumbing-ideas', 'hydro-jetting-vs-snaking']],
  'bathroom-remodel-plumbing-ideas': ['fixtures-pumps', 'Fixture & pump services', ['how-to-install-water-softener-pre-plumbed-house', 'faucet-fixture-low-pressure-tips', 'diy-vs-pro-plumbing-repairs']]
};

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const titleCase = s => s.split('-').map(w => w ? w[0].toUpperCase() + w.slice(1) : w).join(' ');

// ---------- site index ----------
// Neighbour graph from the site's own data: each hub's nearby_areas (seo-pages.json) and the
// ZIP radius lists in js/zipData.js. There are no coordinates, so "nearby" = graph distance.
function loadGraph() {
  const adj = {};
  const add = (z, list) => { adj[z] = [...new Set([...(adj[z] || []), ...list.filter(x => x && x !== z)])]; };
  try {
    for (const p of JSON.parse(fs.readFileSync(path.join(ROOT, 'database', 'seo-pages.json'), 'utf8')))
      add(String(p.zip), (p.nearby_areas || []).map(n => String(n.zip)));
  } catch (e) { /* optional */ }
  try {
    const src = fs.readFileSync(path.join(ROOT, 'js', 'zipData.js'), 'utf8');
    const zd = new Function(src + ';return typeof zipCodeData === "undefined" ? {} : zipCodeData;')();
    for (const [z, list] of Object.entries(zd)) add(z, list.map(s => String(s).split(', ')[1]));
  } catch (e) { /* optional */ }
  return adj;
}

function loadHubs() {
  const names = {};
  try {
    for (const p of JSON.parse(fs.readFileSync(path.join(ROOT, 'database', 'seo-pages.json'), 'utf8'))) {
      const slug = String(p.folder_name || '').replace(/^[a-z]{2}-/, '');
      if (slug && p.city) names[slug] = p.city;
    }
  } catch (e) { /* fall back to slug names */ }
  const files = cp.execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', '*.html'], { cwd: ROOT, maxBuffer: 64e6 }).toString().split('\0');
  const merged = loadMerged();
  const mergedZips = new Set(merged.flatMap(m => m.zips.map(z => `${m.state}/${m.slug}-${z}`)));
  const hubs = [];
  for (const f of files) {
    const m = /^(texas|florida|alaska|colorado)\/([a-z0-9-]+)-(\d{5})\/index\.html$/.exec(f);
    if (m && !mergedZips.has(`${m[1]}/${m[2]}-${m[3]}`)) hubs.push({ state: m[1], citySlug: m[2], zip: m[3], city: names[`${m[2]}-${m[3]}`] || titleCase(m[2]) });
  }
  // Merged city pages (/florida/miami/): one hub standing for all of the city's ZIPs.
  const present = new Set(files);
  for (const m of merged) if (present.has(`${m.state}/${m.slug}/index.html`)) hubs.push({ state: m.state, citySlug: m.slug, zip: null, zips: m.zips, city: m.city });
  return hubs;
}

// scripts/merged-cities.json, written by build-merged-cities.js.
function loadMerged() {
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'merged-cities.json'), 'utf8')); } catch (e) { return []; }
}

function createLinker(hubs, graph = {}) {
  const byState = {};
  for (const h of hubs) (byState[h.state] ||= []).push(h);
  const key = h => h.zip ? `${h.state}/${h.citySlug}-${h.zip}` : `${h.state}/${h.citySlug}`;
  const byKey = new Map(hubs.map(h => [key(h), h]));
  const byStateZip = new Map();
  for (const h of hubs) for (const z of h.zip ? [h.zip] : h.zips) byStateZip.set(`${h.state}:${z}`, h);
  // ZIP URLs that now live on a merged city page.
  const mergedTo = new Map();
  for (const h of hubs) if (!h.zip) for (const z of h.zips) mergedTo.set(`${h.state}/${h.citySlug}-${z}`, `/${h.state}/${h.citySlug}/`);
  const cache = new Map();
  const label = h => h.zip ? `${h.city} ${h.zip}` : h.city;
  const findHub = (state, citySlug, zip) => byKey.get(zip ? `${state}/${citySlug}-${zip}` : `${state}/${citySlug}`);

  // Nearby areas: breadth-first walk of the neighbour graph (closest rings first, list order within a
  // ring), limited to hubs in the same state. If the walk finds too few, fill with the numerically
  // nearest ZIPs of the same 3-digit postal region only, so a list never jumps across the state.
  // Returns same-city ZIPs and other cities (one ZIP per city), nearest first.
  function neighbours(state, citySlug, zip) {
    const k = zip ? `${state}/${citySlug}-${zip}` : `${state}/${citySlug}`;
    if (cache.has(k)) return cache.get(k);
    const self = findHub(state, citySlug, zip);
    const start = zip ? [zip] : (self ? self.zips : []);
    const order = [], inOrder = new Set();
    const seen = new Set(start);
    let ring = [...start];
    while (ring.length && order.length < 120) {
      const next = [];
      for (const u of ring) for (const v of graph[u] || []) {
        if (seen.has(v)) continue;
        seen.add(v);
        next.push(v);
        const h = byStateZip.get(`${state}:${v}`);
        if (h && h !== self && !inOrder.has(h)) { inOrder.add(h); order.push(h); }
      }
      ring = next;
    }
    const ref = start[0] || '00000', pre = ref.slice(0, 3);
    const fill = (byState[state] || []).filter(h => h.zip && h !== self && !seen.has(h.zip) && h.zip.slice(0, 3) === pre)
      .sort((a, b) => Math.abs(+a.zip - +ref) - Math.abs(+b.zip - +ref) || a.zip.localeCompare(b.zip));
    // Merged city pages: towns named after the city (Miami Gardens, North Miami) border it, which
    // the ZIP-number data cannot show when a metro's neighbour lists form a closed cluster.
    const named = !zip && self ? (byState[state] || []).filter(h => h.zip && h.citySlug !== citySlug &&
      new RegExp(`(^|-)${citySlug}(-|$)`).test(h.citySlug) && !inOrder.has(h)) : [];
    const all = [...order, ...named, ...fill];
    const sameCity = all.filter(h => h.citySlug === citySlug);
    const others = [], cities = new Set();
    for (const h of all) if (h.citySlug !== citySlug && !cities.has(h.citySlug)) { cities.add(h.citySlug); others.push(h); }
    const r = { sameCity, others };
    cache.set(k, r);
    return r;
  }
  const hubUrl = h => h.zip ? `/${h.state}/${h.citySlug}-${h.zip}/` : `/${h.state}/${h.citySlug}/`;

  function canonicalPath(html) {
    const m = /<link[^>]+rel="canonical"[^>]+href="https:\/\/homeplumbingusa\.com(\/[^"]*)"/.exec(html);
    return m ? m[1] : null;
  }

  // ---------- sitewide link targets ----------
  function fixSitewide(html) {
    return html
      .replace(/href="\/(about|services|projects|contact)\.html"/g, 'href="/$1"')
      .replace(/href="\/(privacy-policy|terms-and-conditions)"/g, 'href="/$1/"')
      .replace(/href="\/blog"/g, 'href="/blog/"')
      .replace(/href="\/blog\?category=/g, 'href="/blog/?category=')
      .replace(/href="\/state\/colorado\/"/g, 'href="/colorado/"')
      // Links to ZIP pages that were merged into a city page go straight to the city page.
      .replace(/href="(?:https:\/\/homeplumbingusa\.com)?\/(texas|florida|alaska|colorado)\/([a-z0-9-]+-\d{5})\/([^"]*)"/g,
        (all, st, slugZip, rest) => { const to = mergedTo.get(`${st}/${slugZip}`); return to ? `href="${to}${rest}"` : all; });
  }

  // State hub city grids list every ZIP; a merged city gets one card.
  function dedupeCityCards(html) {
    const seen = new Set();
    return html.replace(/\s*<a href="(\/(?:texas|florida|alaska|colorado)\/[a-z0-9-]+\/)" class="area-card">([\s\S]*?)<\/a>/g, (all, href, inner) => {
      const h = byKey.get(href.slice(1, -1));
      if (!h || h.zip) return all;
      if (seen.has(href)) return '';
      seen.add(href);
      return all.replace(/<div class="area-zip">[^<]*<\/div>/, `<div class="area-zip">${h.zips.length} ZIP codes</div>`);
    });
  }

  // ---------- city service pages ----------
  function serviceBlock(state, citySlug, zip, svc) {
    const h = findHub(state, citySlug, zip);
    const city = h ? h.city : titleCase(citySlug);
    const st = STATES[state];
    const base = zip ? `/${state}/${citySlug}-${zip}/` : `/${state}/${citySlug}/`;
    const place = zip ? `${city} ${zip}` : city;
    const { sameCity, others } = neighbours(state, citySlug, zip);
    const near = [...sameCity.slice(0, 3), ...others, ...sameCity.slice(3)].slice(0, 8);
    const li = (href, text) => `<li style="margin: 0 0 8px;"><a href="${href}" style="color: var(--primary-light); text-decoration: none; font-weight: 600;">${esc(text)}</a></li>`;
    const col = (title, items) => `
          <div style="background: var(--bg-card); border: 1px solid var(--border-color); border-radius: var(--radius-sm); padding: 22px 24px;">
            <h3 style="font-size: 1.1rem; font-weight: 800; color: var(--theme-ink, #fff); margin: 0 0 14px;">${esc(title)}</h3>
            <ul style="list-style: none; padding: 0; margin: 0; font-size: 0.95rem; line-height: 1.45;">${items.join('')}</ul>
          </div>`;
    const svcName = SERVICE_NAME[svc] || titleCase(svc);
    const cols = [
      col(`More plumbing services in ${place}`, SERVICES.filter(([s]) => s !== svc).map(([s, n]) => li(`${base}${s}/`, `${n} in ${city}`))),
      near.length ? col(`${svcName} in nearby areas`, near.map(n => li(`${hubUrl(n)}${svc}/`, `${svcName} in ${label(n)}`))) : '',
      col('Helpful guides', [
        ...(SERVICE_GUIDES[svc] || []).map(g => li(`/blog/${g}/`, GUIDES[g])),
        li(`${base}`, `All plumbing services in ${place}`),
        li(st.hub, `Plumbing services across ${st.name}`)
      ])
    ].filter(Boolean);
    return `<!-- internal-links:start -->
    <section class="section-padding" style="background-color: var(--bg-dark); border-top: 1px solid var(--border-color);">
      <div class="container">
        <h2 style="font-size: 2rem; font-weight: 800; color: var(--theme-ink, #fff); margin-bottom: 1.5rem;">Related plumbing help near ${esc(city)}</h2>
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 20px;">${cols.join('')}
        </div>
      </div>
    </section>
    <!-- internal-links:end -->
    `;
  }

  function applyService(html, state, citySlug, zip, svc) {
    html = html.replace(/<!-- internal-links:start -->[\s\S]*?<!-- internal-links:end -->\s*/, '');
    const cta = html.indexOf('Need Professional');
    const at = cta < 0 ? html.indexOf('</main>') : html.lastIndexOf('<section', cta);
    if (at < 0) return html;
    html = html.slice(0, at) + serviceBlock(state, citySlug, zip, svc) + html.slice(at);
    return fixStateCrumb(html, state);
  }

  function fixStateCrumb(html, state) {
    if (state === 'colorado') return html;
    return html
      .replace(new RegExp(`href="/${state}/"`, 'g'), `href="/state/${state}/"`)
      .replace(new RegExp(`"${DOMAIN}/${state}/"`, 'g'), `"${DOMAIN}/state/${state}/"`);
  }

  // ---------- city hubs ----------
  function areaCard(h, st) {
    return `
    <div class="area-card" style="background: var(--bg-card); border: 1px solid var(--border-color); border-radius: var(--radius-sm); padding: 18px 20px; display: flex; flex-direction: column; justify-content: space-between; transition: var(--transition);">
      <div>
        <h3 style="font-size: 1.05rem; color: var(--text-white); margin-bottom: 4px; font-weight: 700; display: flex; align-items: center; gap: 8px;">
          <i class="fas fa-map-pin" style="color: var(--primary); font-size: 0.9rem;"></i> ${esc(h.city)}, ${st.code}
        </h3>
        <p style="font-size: 0.85rem; color: var(--text-muted); margin-bottom: 12px;">${h.zip ? `ZIP Code: ${h.zip}` : `${h.zips.length} ZIP codes`} | Prompt emergency repairs, water line fixes, and drain cleaning.</p>
      </div>
      <a href="${hubUrl(h)}" style="color: var(--accent); font-size: 0.88rem; font-weight: 700; text-decoration: none; display: inline-flex; align-items: center; gap: 6px;">
        Plumbers in ${esc(label(h))} <i class="fas fa-arrow-right" style="font-size: 0.75rem;"></i>
      </a>
    </div>
  `;
  }

  function applyHub(html, state, citySlug, zip) {
    const h = findHub(state, citySlug, zip);
    const city = h ? h.city : titleCase(citySlug);
    const self = zip ? `${citySlug}-${zip}` : citySlug;
    // Descriptive anchors on this hub's own service links.
    html = html.replace(new RegExp(`(<a href="/${state}/${self}/([a-z0-9-]+)/"[^>]*>)\\s*Learn More(\\s*<i)`, 'g'),
      (all, open, svc, tail) => `${open}\n                ${esc(SERVICE_NAME[svc] || titleCase(svc))} in ${esc(city)}${tail}`);
    if (state === 'colorado') {
      // Curated, coordinate-based list already; only the anchor text changes.
      return html.replace(/(<a href="\/colorado\/([a-z0-9-]+)-(\d{5})\/"[^>]*>)\s*View Hub(\s*<i)/g,
        (all, open, cs, z, tail) => `${open}\n        Plumbers in ${esc((byKey.get(`colorado/${cs}-${z}`) || { city: titleCase(cs) }).city)} ${z}${tail}`);
    }
    const sec = html.indexOf('id="areas"');
    if (sec < 0) return html;
    const secEnd = html.indexOf('</section>', sec);
    const first = html.indexOf('<div class="area-card"', sec);
    const last = html.lastIndexOf('<div class="area-card"', secEnd);
    if (first < 0 || first > secEnd) return html;
    const lastA = html.indexOf('</a>', last);
    const end = html.indexOf('</div>', lastA) + 6;
    const { sameCity, others } = neighbours(state, citySlug, zip);
    const list = [...sameCity.slice(0, 8), ...others, ...sameCity.slice(8)].slice(0, 20);
    if (!list.length) return html;
    return html.slice(0, first).replace(/\s*$/, '') + list.map(n => areaCard(n, STATES[state])).join('').replace(/\s*$/, '') + html.slice(end);
  }

  // ---------- blog posts ----------
  function applyPost(html, slug) {
    const cfg = POST_LINKS[slug];
    if (!cfg) return html;
    html = html.replace(/<!-- internal-links:start -->[\s\S]*?<!-- internal-links:end -->\s*/, '');
    const [anchor, label, related] = cfg;
    const a = (href, text) => `<a href="${href}" style="color: var(--primary-light); font-weight: 600; text-decoration: none;">${esc(text)}</a>`;
    const block = `<!-- internal-links:start -->
    <section class="section" style="padding: 3rem 0;">
      <div class="container" style="max-width: 880px;">
        <div style="background: var(--bg-card); border: 1px solid var(--border-color); border-radius: var(--radius-sm); padding: 24px 28px;">
          <h2 style="font-size: 1.4rem; font-weight: 800; color: var(--theme-ink, #fff); margin: 0 0 12px;">Keep reading, or find a local pro</h2>
          <ul style="margin: 0 0 14px; padding-left: 1.2em; line-height: 1.7;">${related.map(r => `<li>${a(`/blog/${r}/`, GUIDES[r])}</li>`).join('')}</ul>
          <p style="margin: 0; color: var(--text-muted); line-height: 1.7;">Need hands-on help? See ${a(`/services#${anchor}`, label)} or browse local plumbers in ${a('/state/texas/', 'Texas')}, ${a('/state/florida/', 'Florida')}, ${a('/state/alaska/', 'Alaska')} and ${a('/colorado/', 'Colorado')}.</p>
        </div>
      </div>
    </section>
    <!-- internal-links:end -->
  `;
    const at = html.indexOf('</main>');
    return at < 0 ? html : html.slice(0, at) + block + html.slice(at);
  }

  // ---------- state hubs with no local coverage ----------
  function applyThinStateHub(html, state) {
    if (!/No Local Providers Found Yet/.test(html.slice(html.indexOf('id="areas-grid"'), html.indexOf('id="areas-grid"') + 4000))) return html;
    const name = titleCase(state);
    const card = (href, title, sub) => `
          <a href="${href}" class="area-card">
            <i class="fas fa-map-marker-alt"></i>
            <span class="area-title">${esc(title)}</span>
            <div class="area-zip">${esc(sub)}</div>
          </a>`;
    const counts = {};
    for (const h of hubs) counts[h.state] = (counts[h.state] || 0) + 1;
    const cards = ['texas', 'florida', 'alaska', 'colorado'].filter(s => counts[s])
      .map(s => card(STATES[s].hub, `${STATES[s].name} plumbers`, `${counts[s].toLocaleString('en-US')} local service areas`)).join('')
      + card('/contact', `Plumbing help in ${name}`, 'Send us a request');
    const start = html.indexOf('>', html.indexOf('id="areas-grid"')) + 1;
    // The grid's own closing tag: count nested divs from the start.
    let depth = 1, i = start;
    while (depth > 0) {
      const o = html.indexOf('<div', i), c = html.indexOf('</div>', i);
      if (c < 0) return html;
      if (o >= 0 && o < c) { depth++; i = o + 4; } else { depth--; i = c + 6; }
    }
    const close = i - 6;
    const note = `
          <p class="areas-note" style="grid-column: 1 / -1; color: var(--text-muted); margin: 0 0 8px;">Local referral pages for ${esc(name)} are not live yet. These states have local service pages today:</p>`;
    html = html.slice(0, start) + note + cards + '\n        ' + html.slice(close);
    return html
      .replace(/<meta name="robots" content="index, follow">/, '<meta name="robots" content="noindex, follow">')
      .replace(/\s*<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@2" defer><\/script>/, '');
  }

  function apply(html) {
    const p = canonicalPath(html);
    let out = fixSitewide(html);
    if (!p) return out;
    let m;
    if ((m = /^\/(texas|florida|alaska|colorado)\/([a-z0-9-]+)-(\d{5})\/([a-z0-9-]+)\/$/.exec(p))) out = applyService(out, m[1], m[2], m[3], m[4]);
    else if ((m = /^\/(texas|florida|alaska|colorado)\/([a-z0-9-]+)-(\d{5})\/$/.exec(p))) out = fixStateCrumb(applyHub(out, m[1], m[2], m[3]), m[1]);
    // Merged city pages (/florida/miami/ and /florida/miami/drain-cleaning/).
    else if ((m = /^\/(texas|florida|alaska|colorado)\/([a-z0-9-]+)\/([a-z0-9-]+)\/$/.exec(p)) && findHub(m[1], m[2], null)) out = applyService(out, m[1], m[2], null, m[3]);
    else if ((m = /^\/(texas|florida|alaska|colorado)\/([a-z0-9-]+)\/$/.exec(p)) && findHub(m[1], m[2], null)) out = fixStateCrumb(applyHub(out, m[1], m[2], null), m[1]);
    else if ((m = /^\/blog\/([a-z0-9-]+)\/$/.exec(p))) out = applyPost(out, m[1]);
    else if ((m = /^\/state\/([a-z0-9-]+)\/$/.exec(p)) && !STATES[m[1]]) out = applyThinStateHub(out, m[1]);
    else if ((m = /^\/state\/([a-z0-9-]+)\/$/.exec(p))) out = dedupeCityCards(out);
    return out;
  }
  return { apply, neighbours };
}

let defaultLinker;
module.exports = {
  apply: html => (defaultLinker ||= createLinker(loadHubs(), loadGraph())).apply(html),
  createLinker, loadHubs, loadGraph, SERVICES, GUIDES, SERVICE_GUIDES, POST_LINKS
};
