'use strict';
// Runs scripts/seo-tags.js over every tracked HTML page. Run after apply-internal-links:
//   node scripts/apply-seo-tags.js
// Guards: idempotent; H1s, canonicals and phone links unchanged; JSON-LD still parses; exactly one
// title / description / canonical per page; titles change only on service, blog and home pages.
const fs = require('fs'), cp = require('child_process'), assert = require('assert');
const { apply } = require('./seo-tags');
const pick = (h, re) => h.match(re) || [];
const count = (h, re) => (h.match(re) || []).length;
const stats = { files: 0, changed: 0, titles: 0 };
const files = cp.execFileSync('git', ['ls-files', '-z', '--', '*.html'], { maxBuffer: 64e6 }).toString().split('\0').filter(Boolean);
for (const file of files) {
  stats.files++;
  const before = fs.readFileSync(file, 'utf8'), after = apply(before, file);
  if (after === before) continue;
  assert.equal(apply(after, file), after, 'Idempotence: ' + file);
  for (const re of [/<h1[\s\S]*?<\/h1>/g, /<link[^>]*canonical[^>]*>/g, /href="tel:[^"]*"/g])
    assert.deepEqual(pick(after, re), pick(before, re), `${re} changed: ${file}`);
  for (const re of [/<title>/g, /<meta name="description"/g, /rel="canonical"/g])
    assert.equal(count(after, re), count(before, re), `${re} count: ${file}`);
  for (const re of [/property="og:title"/g, /name="twitter:card"/g, /property="og:site_name"/g])
    assert(count(after, re) === count(before, re) || (count(before, re) === 0 && count(after, re) === 1), `${re} count: ${file}`);
  for (const m of after.matchAll(/type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/g)) JSON.parse(m[1]);
  const tb = pick(before, /<title>[\s\S]*?<\/title>/), ta = pick(after, /<title>[\s\S]*?<\/title>/);
  if (tb[0] !== ta[0]) {
    assert(/^(index\.html|blog\.html|blog\/|state\/[^/]+\/index\.html|(texas|florida|alaska|colorado)\/[^/]+-\d{5}\/[^/]+\/)/.test(file), 'Title changed on unexpected page: ' + file);
    stats.titles++;
  }
  fs.writeFileSync(file, after);
  stats.changed++;
}
console.log(JSON.stringify(stats));
