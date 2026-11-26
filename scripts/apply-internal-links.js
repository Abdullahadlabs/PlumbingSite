'use strict';
// Runs scripts/internal-links.js over every tracked HTML page. Run after any page generator:
//   node scripts/apply-internal-links.js
// Guards: idempotent output, and no change to titles, canonicals, H1s, phone links or meta descriptions.
// Robots may change only on state hubs that have no local coverage (index -> noindex, follow).
const fs = require('fs'), cp = require('child_process'), assert = require('assert');
const { apply } = require('./internal-links');
const pick = (h, re) => h.match(re) || [];
let changed = 0, robots = 0;
const files = cp.execFileSync('git', ['ls-files', '-z', '--', '*.html'], { maxBuffer: 64e6 }).toString().split('\0').filter(Boolean);
for (const file of files) {
  const before = fs.readFileSync(file, 'utf8'), after = apply(before);
  if (after === before) continue;
  assert.equal(apply(after), after, 'Idempotence: ' + file);
  for (const re of [/<title>[\s\S]*?<\/title>/g, /<link[^>]*canonical[^>]*>/g, /<h1[\s\S]*?<\/h1>/g, /href="tel:[^"]*"/g, /<meta name="description"[^>]*>/g])
    assert.deepEqual(pick(after, re), pick(before, re), `${re} changed: ${file}`);
  const rb = pick(before, /<meta name="robots"[^>]*>/g), ra = pick(after, /<meta name="robots"[^>]*>/g);
  if (JSON.stringify(rb) !== JSON.stringify(ra)) {
    assert(/^state\/[a-z-]+\/index\.html$/.test(file) && /No Local Providers Found Yet/.test(before), 'Robots changed outside thin state hubs: ' + file);
    robots++;
  }
  fs.writeFileSync(file, after);
  changed++;
}
console.log(JSON.stringify({ files: files.length, changed, noindexed: robots }));
