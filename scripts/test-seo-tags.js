'use strict';
// Run: node scripts/test-seo-tags.js
const assert = require('assert');
const { apply, BLOG_DESC, BLOG_HUB, ORG_ID, hubSentence } = require('./seo-tags');
const D = 'https://homeplumbingusa.com';
const ld = h => [...h.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1]));
const nodes = h => ld(h).flatMap(j => [].concat(j['@graph'] || j));
const head = (canon, extra = '') => `<html><head><title>T</title><meta name="description" content="Old description">
  <link rel="canonical" href="${D}${canon}">
  <meta property="og:title" content="T"><meta property="og:description" content="Old description"><meta property="og:image" content="${D}/x.webp">${extra}</head>`;

// City hub: referral Service schema, claims rewritten, testimonial/case-study sections removed.
const hub = head('/texas/austin-78735/') + `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': [
  { '@type': 'PlumbingService', name: 'Home Plumbing USA - Austin (78735)', url: `${D}/texas/austin-78735/`, telephone: '877-516-8705', priceRange: '$$',
    address: { '@type': 'PostalAddress', addressLocality: 'Austin', addressRegion: 'TX', postalCode: '78735' }, openingHoursSpecification: {} },
  { '@type': 'FAQPage', mainEntity: [{ '@type': 'Question', name: 'Do you charge by the hour or provide flat-rate pricing?', acceptedAnswer: { '@type': 'Answer', text: 'We provide transparent flat-rate written estimates before any physical repairs begin. X' } }] }] })}</script>
<body><main><h1>Professional Plumbing Services in Austin</h1>
<div class="hero-badge"><i></i> Licensed &amp; Insured Plumbing Specialists in Austin</div>
<section class="trust-badges"><h3>Licensed Plumbers</h3></section>
<section class="featured-services-section"><p>Under 45-minute urgent response across Austin for pipes.</p><span>&lt; 45 Min Arrival</span></section>
<section class="reviews-section"><p>"Home Plumbing USA arrived in under 40 minutes"</p></section>
<section class="faq-section"><h3>Do you charge by the hour or provide flat-rate pricing?</h3><p>We provide transparent flat-rate written estimates before any physical repairs begin. X</p></section>
</main></body></html>`;
const h = apply(hub);
assert.equal(apply(h), h, 'hub idempotent');
const svc = nodes(h).find(n => n['@type'] === 'Service');
assert(svc && !nodes(h).some(n => n['@type'] === 'PlumbingService'), 'PlumbingService replaced by Service');
assert(!svc.address && !svc.openingHoursSpecification && !svc.priceRange && !svc.telephone, 'no fictional local-business fields');
assert.deepEqual(svc.areaServed, { '@type': 'City', name: 'Austin', containedInPlace: { '@type': 'State', name: 'Texas' } });
assert.equal(svc.provider['@id'], ORG_ID);
assert(!/arrived in under 40 minutes|trust-badges|Under 45-minute|45 Min Arrival|Licensed &amp; Insured/.test(h), 'claims and testimonials removed');
assert(h.includes('data-referral-info') && h.indexOf('data-referral-info') < h.indexOf('featured-services-section'), 'referral section takes the trust-badge slot');
assert(h.includes('<h1>Professional Plumbing Services in Austin</h1>'), 'H1 untouched');
const faq = nodes(h).find(n => n['@type'] === 'FAQPage').mainEntity[0];
assert.equal(faq.name, 'How is pricing handled?');
assert(h.includes(`<h3>${faq.name}</h3>`) && h.includes(faq.acceptedAnswer.text), 'FAQ schema still matches the visible FAQ');
const desc = (/<meta name="description" content="([^"]*)"/.exec(h) || [])[1];
assert(desc.length <= 155 && desc.includes('Austin, TX 78735') && (/og:description" content="([^"]*)"/.exec(h) || [])[1] === desc, 'short description, og in sync');
assert(h.includes('name="twitter:card"') && h.includes('property="og:site_name"'), 'twitter + site_name added');

// Every hub rule fires on its own template sentence and never returns a claim.
for (const s of ['Yes! Our dispatch network operates 24 hours a day, 7 days a week.', 'Absolutely. Every plumber matched through our system holds active state-level licensing.', 'Contact our dispatch center now to receive an upfront quote.'])
  assert(!/24 hours a day|state-level licensing|upfront/.test(hubSentence(s, { city: 'Austin', zip: '78735', st: 'TX', stateName: 'Texas' })), s);

// Service page: areaServed, one organisation, shorter title.
const sp = apply(head('/texas/austin-78735/drain-cleaning/').replace('<title>T</title>', '<title>Drain Cleaning Services in Austin, TX 78735 | Home Plumbing USA</title>').replace('content="T"', 'content="Drain Cleaning Services in Austin, TX 78735 | Home Plumbing USA"')
  + `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': [
    { '@type': 'Organization', '@id': `${D}/texas/austin-78735/drain-cleaning/#organization`, name: 'Home Plumbing USA' },
    { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 3, name: 'Austin (78735)', item: `${D}/texas/austin-78735/` }] },
    { '@type': 'Service', name: 'Drain Cleaning Referral Information', provider: { '@type': 'Organization', name: 'Home Plumbing USA' } }] })}</script></html>`);
assert.equal(apply(sp), sp, 'service idempotent');
assert(sp.includes('<title>Drain Cleaning in Austin, TX 78735 | Home Plumbing USA</title>') && sp.includes('og:title" content="Drain Cleaning in Austin'), 'title shortened, og synced');
const s2 = nodes(sp);
assert.equal(s2.find(n => n['@type'] === 'Service').areaServed.name, 'Austin');
assert(s2.filter(n => n['@type'] === 'Organization').every(n => n['@id'] === ORG_ID), 'one organisation id');

// Blog post: title suffix, description, author split.
const bp = apply(head('/blog/hydro-jetting-vs-snaking/').replace('<title>T</title>', '<title>Hydro | Home Plumbing USA Essential Guides &amp; Tips</title>')
  + `<script type="application/ld+json">${JSON.stringify({ '@type': 'BlogPosting', author: { '@type': 'Person', name: 'Marcus Vance, Master Plumber' } })}</script></html>`);
assert(bp.includes('<title>Hydro | Home Plumbing USA</title>'));
assert(bp.includes(`content="${BLOG_DESC['hydro-jetting-vs-snaking']}"`));
assert.deepEqual(nodes(bp)[0].author, { '@type': 'Person', name: 'Marcus Vance', jobTitle: 'Master Plumber', worksFor: { '@id': ORG_ID } });
for (const [k, v] of Object.entries(BLOG_DESC)) assert(v.length <= 158, 'blog description too long: ' + k);
assert(BLOG_HUB.title.length <= 60 && BLOG_HUB.desc.length <= 158);

// Homepage and core pages: OG/Twitter + schema.
const home = apply(`<html><head><title>Plumbing Referrals &amp; Local Service Information | Home Plumbing USA</title><meta name="description" content="D">
  <link rel="canonical" href="${D}/"><script type="application/ld+json">{"@type":"Organization","name":"Home Plumbing USA"}</script></head></html>`);
assert.equal(apply(home), home, 'home idempotent');
const hn = nodes(home);
assert(hn.some(n => n['@type'] === 'WebSite') && hn.find(n => n['@type'] === 'Organization').contactPoint, 'WebSite + Organization with contact point');
assert.equal(hn.filter(n => n['@type'] === 'Organization').length, 1, 'bare Organization replaced, not duplicated');
assert(home.includes('property="og:url" content="https://homeplumbingusa.com/"') && home.includes('name="twitter:card"'));
const about = apply(`<html><head><title>About</title><meta name="description" content="D"><link rel="canonical" href="${D}/about"></head></html>`);
assert(nodes(about).some(n => n['@type'] === 'BreadcrumbList') && about.includes('property="og:title"'), 'core page tags');

// State hub: runtime schema injection removed; text rules never touch the <title>.
const stateIn = head('/state/alabama/').replace('<title>T</title>', '<title>24/7 Plumbers in Alabama | Emergency Plumbing Services</title>')
  + '<body><footer><h3>24/7 Plumbers in Alabama</h3></footer><script>const schemaObj = {"@type":"PlumbingService"};\nconst scriptEl = 1;\ndocument.head.appendChild(scriptEl);</script></body></html>';
const stateOut = apply(stateIn);
assert(stateOut.includes('<title>24/7 Plumbers in Alabama | Emergency Plumbing Services</title>'), 'title untouched by text rules');
assert(apply(head('/state/texas/').replace('<title>T</title>', '<title>Texas Plumber Near You – Fast, Licensed Dispatch</title>')).includes('<title>24/7 Plumbers in Texas | Emergency Plumbing Services</title>'), 'state title aligned to the rendered title');
assert(stateOut.includes('<h3>Plumbing Referrals in Alabama</h3>') && !stateOut.includes('schemaObj'), 'body rewritten, injection removed');

// Fallback templates are noindexed.
assert(apply('<meta name="robots" content="index, follow">', 'state.html').includes('noindex, follow'));
console.log('seo-tags tests passed');
