'use strict';
// Merge a city's ZIP-level pages into one city page: /florida/miami/ plus its 8 service pages.
// Pages come from the same generators as the ZIP hubs (byte-identical chain), built for the city's
// most central ZIP and then rewritten to city level. Old ZIP folders are removed; .htaccess and
// legacy-route.php send their URLs to the city page with one 301 (see scripts/merged-cities.json).
//
//   node scripts/build-merged-cities.js            build the cities listed in MERGE
//   then: git add -A <state dirs> && npm run postprocess
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');

// Pilot (4 Dec 2026). Add [stateCode, citySlug] pairs to extend the merge.
const MERGE = [['FL', 'miami'], ['FL', 'orlando'], ['TX', 'fort-worth']];

const STATES = {
  TX: { name: 'Texas', slug: 'texas', region: 'hardwater_clay', builder: './build-texas-services' },
  FL: { name: 'Florida', slug: 'florida', region: 'coastal_humidity', builder: './build-florida-services' },
  AK: { name: 'Alaska', slug: 'alaska', region: 'arctic', builder: './build-alaska-services' }
};
const slugify = s => String(s).toLowerCase().replace(/[^a-z0-9\s-]/g, '').trim().replace(/[\s_-]+/g, '-');
const CONFIG_FILE = path.join(__dirname, 'merged-cities.json');

function loadNeighbourData() {
  const zd = new Function(fs.readFileSync(path.join(ROOT, 'js', 'zipData.js'), 'utf8') + ';return zipCodeData;')();
  return zd;
}

// Rewrite a page generated for one ZIP so it describes the whole city.
function toCityLevel(html, c) {
  const { stateSlug, slug, city, code, zip } = c;
  const rep = (from, to) => { html = html.split(from).join(to); };
  rep(`/${stateSlug}/${slug}-${zip}/`, `/${stateSlug}/${slug}/`);
  rep(`${city}, ${code} (${zip})`, `${city}, ${code}`);
  rep(`${city} (${zip})`, city);
  // Keywords meta: drop the entries that name the ZIP.
  html = html.replace(/(<meta name="keywords" content=")([^"]*)(")/i, (all, a, list, b) =>
    a + list.split(/,\s*/).filter(k => !k.includes(zip)).join(', ') + b);
  rep(`${city}, ${code} ${zip}`, `${city}, ${code}`);
  rep(`${city} ${code} ${zip}`, `${city} ${code}`);
  rep(`${city} ${zip}`, city);
  rep(`${city}%2C%20${code}%20${zip}`, `${city}%2C%20${code}`);
  rep(`${encodeURIComponent(city)}%2C%20${code}%20${zip}`, `${encodeURIComponent(city)}%2C%20${code}`);
  rep(`in ${zip}`, `in ${city}`);
  return html;
}

function zipSection(c, zips) {
  return `
    <!-- merged-zips:start -->
    <section class="section" id="zip-codes" style="padding: 4rem 0; background: var(--bg-dark);">
      <div class="container">
        <h2 style="font-size: 2rem; font-weight: 800; color: var(--theme-ink, #fff); margin-bottom: 0.75rem;">ZIP Codes Covered in ${c.city}</h2>
        <p style="color: var(--text-muted); max-width: 760px; margin-bottom: 1.5rem;">This page covers plumbing referral information for all ${zips.length} ${c.city} ZIP codes listed below. Availability varies by ZIP code and provider.</p>
        <p style="color: var(--text-light); line-height: 2; font-variant-numeric: tabular-nums;">${zips.join(' · ')}</p>
      </div>
    </section>
    <!-- merged-zips:end -->
`;
}

function main() {
  const seo = JSON.parse(fs.readFileSync(path.join(ROOT, 'database', 'seo-pages.json'), 'utf8'));
  const zd = loadNeighbourData();
  const { buildCityZipHub } = require('./generate-city-hubs');
  const theme = require('./theme-toggle'), phone = require('./phone-cta');
  const config = fs.existsSync(CONFIG_FILE) ? JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')) : [];
  const done = new Set(config.map(c => `${c.code}/${c.slug}`));

  for (const [code, citySlug] of MERGE) {
    const st = STATES[code];
    const group = seo.filter(p => p.state === code && slugify(p.city.trim()) === citySlug);
    if (!group.length) throw new Error(`No ZIP records for ${code} ${citySlug}`);
    const zips = group.map(p => p.zip).sort();
    const set = new Set(zips);
    // Most central ZIP: the one whose neighbour lists contain the most ZIPs of the same city.
    const score = p => [...(p.nearby_areas || []).map(n => n.zip), ...(zd[p.zip] || []).map(s => s.split(', ')[1])].filter(z => set.has(z)).length;
    const primary = [...group].sort((a, b) => score(b) - score(a) || a.zip.localeCompare(b.zip))[0];
    const city = primary.city.trim();
    const c = { stateSlug: st.slug, slug: citySlug, city, code, zip: primary.zip };
    const outDir = path.join(ROOT, st.slug, citySlug);
    fs.mkdirSync(outDir, { recursive: true });

    // Hub, exactly as generate-city-hubs.js builds it, then city-level.
    const stateZips = seo.filter(p => p.state === code).map(l => ({ city: l.city.trim(), zip: l.zip, slug: `${slugify(l.city.trim())}-${l.zip}` }));
    const loc = { ...primary, state: code, city, folder_name: `${citySlug}-${primary.zip}`, nearby: primary.nearby_areas || [] };
    let hub = toCityLevel(phone.apply(theme.apply(buildCityZipHub({ ...st, code }, loc, stateZips.filter(z => z.zip !== primary.zip)))), c);
    const at = hub.indexOf('<section class="section" id="areas"');
    if (at > 0 && !hub.includes('merged-zips:start')) hub = hub.slice(0, at) + zipSection(c, zips).trimStart() + '    ' + hub.slice(at);
    fs.writeFileSync(path.join(outDir, 'index.html'), hub, 'utf8');

    // Service pages, exactly as build-<state>-services.js builds them, then city-level.
    const { buildServicePage, SERVICES } = require(st.builder);
    for (const service of SERVICES) {
      const dir = path.join(outDir, service.slug);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'index.html'), toCityLevel(buildServicePage(primary, service, primary.nearby_areas || []), c), 'utf8');
    }

    // Remove the ZIP-level folders now served by redirects.
    let removed = 0;
    for (const z of zips) {
      const d = path.join(ROOT, st.slug, `${citySlug}-${z}`);
      if (fs.existsSync(d)) { fs.rmSync(d, { recursive: true }); removed++; }
    }
    const entry = { code, state: st.slug, slug: citySlug, city, primary: primary.zip, zips };
    const i = config.findIndex(x => x.code === code && x.slug === citySlug);
    if (i >= 0) config[i] = entry; else config.push(entry);
    console.log(`${done.has(`${code}/${citySlug}`) ? 'Rebuilt' : 'Merged'} ${city}, ${code}: ${zips.length} ZIPs (central ${primary.zip}), ${removed} ZIP folders removed`);
  }
  config.sort((a, b) => (a.state + a.slug).localeCompare(b.state + b.slug));
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2) + '\n');
}

if (require.main === module) main();
module.exports = { toCityLevel, MERGE };
