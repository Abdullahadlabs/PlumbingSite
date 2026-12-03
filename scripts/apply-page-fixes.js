'use strict';
// Runs scripts/page-fixes.js over every tracked HTML page (after apply-seo-tags):
//   node scripts/apply-page-fixes.js
// Guards: idempotent; titles, canonicals, H1s, descriptions and phone links unchanged; exactly one
// H1; robots changes only to noindex on city service pages; one GTM container per page.
const fs = require('fs'), cp = require('child_process'), assert = require('assert'), path = require('path');
const sharp = require('sharp');
const { apply, GTM_ID } = require('./page-fixes');
const pick = (h, re) => h.match(re) || [];
(async () => {
  const files = cp.execFileSync('git', ['ls-files', '-z', '--', '*.html'], { maxBuffer: 64e6 }).toString().split('\0').filter(Boolean);
  // Intrinsic sizes of local images referenced without width/height.
  const srcs = new Set();
  for (const f of files) for (const m of fs.readFileSync(f, 'utf8').matchAll(/<img\b[^>]*\bsrc="(\/[^"?#]+)"[^>]*>/gi)) if (!/\bheight=/.test(m[0])) srcs.add(m[1]);
  const sizes = {};
  for (const s of srcs) { const file = path.join('.', s); if (fs.existsSync(file)) try { const m = await sharp(file).metadata(); sizes[s] = { w: m.width, h: m.height }; } catch (e) { /* not an image sharp reads */ } }
  const stats = { files: files.length, changed: 0, noindexed: 0, gtmAdded: 0, images: Object.keys(sizes).length };
  for (const file of files) {
    const before = fs.readFileSync(file, 'utf8'), after = apply(before, file, sizes);
    if (after === before) continue;
    assert.equal(apply(after, file, sizes), after, 'Idempotence: ' + file);
    for (const re of [/<title>[\s\S]*?<\/title>/g, /<link[^>]*canonical[^>]*>/g, /<h1[\s\S]*?<\/h1>/g, /<meta name="description"[^>]*>/g, /href="tel:[^"]*"/g])
      assert.deepEqual(pick(after, re), pick(before, re), `${re} changed: ${file}`);
    assert.equal(pick(after, /<h1\b/g).length, 1, 'one H1: ' + file);
    assert(pick(after, new RegExp(GTM_ID + "'\\)", 'g')).length === 1, 'one GTM container: ' + file);
    const rb = pick(before, /<meta name="robots"[^>]*>/g).join(), ra = pick(after, /<meta name="robots"[^>]*>/g).join();
    if (rb !== ra) {
      // Only city service pages, and only between "noindex, follow" and no robots tag (indexable).
      assert(/^(texas|florida|alaska|colorado)\/[^/]+\/[^/]+\/index\.html$/.test(file) &&
        (ra === '<meta name="robots" content="noindex, follow">' || (ra === '' && rb === '<meta name="robots" content="noindex, follow">')), 'robots changed: ' + file);
      if (ra) stats.noindexed++; else stats.reindexed = (stats.reindexed || 0) + 1;
    }
    if (!before.includes(GTM_ID)) stats.gtmAdded++;
    fs.writeFileSync(file, after);
    stats.changed++;
  }
  console.log(JSON.stringify(stats));
})().catch(e => { console.error(e); process.exit(1); });
