'use strict';
// Run: node scripts/test-page-fixes.js
const assert = require('assert');
const { apply, GTM_ID } = require('./page-fixes');
const D = 'https://homeplumbingusa.com';
const page = (canon, body, head = '') => `<html><head><meta name="viewport" content="width=device-width">${head}<link rel="canonical" href="${D}${canon}"><title>T</title></head><body>${body}</body></html>`;
const seq = h => [...h.matchAll(/<h([1-6])\b/g)].map(m => m[1]).join('');
const sizes = { '/public/images/a.webp': { w: 1024, h: 768 } };

// Service page: noindex, GTM, heading order, image size.
const svc = apply(page('/texas/austin-78735/drain-cleaning/', `<main><h1>Drain Cleaning</h1>
<h4 style="color:var(--theme-ink, #fff); font-size: 1.05rem; font-weight: 700; margin-bottom: 0.25rem;">Check Local Availability</h4>
<section class="trust-badges"><h3 style="color:x">Verify License</h3></section>
<h2>About</h2><h4 style="color: #f87171; margin-bottom: 0.5rem;">Warning Signs</h4>
<img src="/public/images/a.webp" alt="a" style="width:100%"></main>`), 'texas/austin-78735/drain-cleaning/index.html', sizes);
assert.equal(apply(svc, 'x', sizes), svc, 'idempotent');
assert(svc.includes('<meta name="robots" content="noindex, follow">'));
assert.equal(seq(svc), '123', 'H1 -> H2 -> H3 with no jumps');
assert(svc.includes('>Check Local Availability</p>') && svc.includes('>Verify License</p>'));
assert(svc.includes('<img height="768" width="1024" src="/public/images/a.webp"'));
assert.equal(svc.split(GTM_ID + "')").length - 1, 1, 'one GTM container');

// Pages that already have GTM are not given a second one; hubs stay indexable.
const hub = apply(page('/texas/austin-78735/', `<main><h1>H</h1><section class="featured-services-section"><h3>Emergency Plumbing</h3></section><section id="services"><h3>Emergency Plumbing</h3></section></main>`, `<script>(window,document,'script','dataLayer','${GTM_ID}');</script>`));
assert.equal(hub.split(GTM_ID).length - 1, 1);
assert(!/name="robots"/.test(hub));
assert(hub.includes('<h3>Emergency Plumbing Help</h3>') && hub.includes('<section id="services"><h3>Emergency Plumbing</h3>'), 'only the featured card is renamed');

// Blog: Key Takeaway becomes an H2 and keeps its styling.
const blog = apply(page('/blog/x/', '<style>.post-takeaway-box h4 {color:red}</style><h1>P</h1><div class="post-takeaway-box"><h4><i class="fas fa-bolt"></i> Key Takeaway</h4></div>'));
assert.equal(apply(blog), blog, 'blog idempotent');
assert(blog.includes('.post-takeaway-box h2, .post-takeaway-box h4 {') && seq(blog) === '12');

// Homepage: no heading before the H1.
const home = apply(page('/', '<nav><h4 class="blog-featured-title">Guide</h4></nav><main><h1>Home</h1></main>'));
assert.equal(seq(home), '1');

// Ranking service pages stay indexable (scripts/indexable.js), ZIP-level or city-level.
for (const p of ['/texas/austin-78749/water-heater-repair/', '/florida/miami/water-heater-repair/', '/texas/houston-77027/sewer-line-repair/']) {
  const out = apply(page(p, '<main><h1>W</h1></main>').replace('<title>', '<meta name="robots" content="noindex, follow">\n  <title>'));
  assert(!/name="robots"/.test(out), 'indexable: ' + p);
}
assert(/noindex, follow/.test(apply(page('/florida/miami/drain-cleaning/', '<main><h1>D</h1></main>'))), 'city-level drain cleaning stays noindex');

// Fallback templates are left alone.
assert.equal(apply('<html><head></head></html>', 'state.html'), '<html><head></head></html>');
console.log('page-fixes tests passed');
