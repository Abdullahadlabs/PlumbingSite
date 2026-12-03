'use strict';
// SEO tag + structured-data post-processor for generated pages. Idempotent: apply(apply(x)) === apply(x).
// Run after the generators and after apply-internal-links: node scripts/apply-seo-tags.js
//  - City hubs: referral Service schema (no fictional local business per ZIP), referral wording instead of
//    response-time / licensing / flat-rate promises, testimonials and case studies removed, shorter description.
//  - State hubs: referral Service schema.
//  - Service pages: areaServed, one shared Organization @id, titles within display length.
//  - Blog: shorter titles and descriptions, author name/jobTitle split.
//  - Homepage and core pages: Open Graph, Twitter and WebSite/Organization/WebPage schema.
//  - Everywhere: og:site_name, Twitter cards where Open Graph exists.
//  - Fallback templates (state.html, service-detail.html, city-zip.html): noindex.
const { DISCLOSURE } = require('./referral-copy');

const DOMAIN = 'https://homeplumbingusa.com';
const ORG_ID = `${DOMAIN}/#organization`;
const SITE = 'Home Plumbing USA';
const PHONE = '877-516-8705';
const LOGO = `${DOMAIN}/public/images/logo.png`;
const OG_IMAGE = `${DOMAIN}/public/images/hero-plumbing.webp`;
// js/main.js is served with a one-year immutable cache: bump this whenever main.js changes.
const MAIN_JS_VERSION = '20261204';
const STATE_NAMES = { TX: 'Texas', FL: 'Florida', AK: 'Alaska', CO: 'Colorado' };
const TIMING = 'Availability and arrival times depend on the independent provider, location, and workload. Call to ask about availability; immediate or same-day attendance is not guaranteed.';
const CREDENTIALS = 'Providers are independent businesses. Request and verify applicable licensing, insurance, and qualifications before hiring. This website does not guarantee individual credentials.';
const PRICING = 'Ask the independent provider for a written estimate and confirm diagnostic, call-out, after-hours, and repair charges before approving work.';
const WARRANTY = 'Warranty terms vary by manufacturer and contractor. Ask the provider for written parts and labor warranty details before approving work.';
const ORG = { '@type': 'Organization', '@id': ORG_ID, name: SITE, url: `${DOMAIN}/` };

const BLOG_DESC = {
  'bathroom-remodel-plumbing-ideas': 'Planning a kitchen or bathroom renovation? Learn the rough-in plumbing rules, vent requirements and curbless shower drainage to get right before you build.',
  'detect-hidden-water-leaks-damage': 'Pinhole leaks inside walls or under slabs cause hidden mold and wood rot. Learn how to read your water meter and spot the early signs of a concealed leak.',
  'diy-vs-pro-plumbing-repairs': 'Which plumbing jobs are safe to do yourself, and which risk water damage or code violations? A practical guide to the line between DIY and calling a pro.',
  'faucet-fixture-low-pressure-tips': 'Sputtering sprayer or trickling faucet? Learn how mineral scale chokes aerator screens and how a simple vinegar soak restores full water pressure.',
  'hard-water-effects-on-plumbing': "Hard water's calcium and magnesium choke water flow and shorten appliance life. Learn what scale does to pipes and how a whole-house softener helps.",
  'how-to-shut-off-main-water-valve': 'A burst pipe can release gallons of water every minute. Learn how to find your main shutoff valve and stop the flow fast before damage spreads.',
  'hydro-jetting-vs-snaking': 'Repeat drain clogs or gurgling sewer lines? Learn how cable snaking and high-pressure hydro-jetting differ, and when each method is the right choice.',
  'money-saving-home-plumbing-tips': 'Rising utility bills? These 7 simple plumbing adjustments cut water waste and lower your water heating costs.',
  'prevent-frozen-pipes-winter-guide': 'Uninsulated pipes can freeze and burst within hours in sub-freezing weather. Learn the step-by-step protection plan for sudden cold snaps.',
  'sump-pump-failure-basement-protection': 'Storms that flood basements often knock out power too. Learn why a battery backup sump pump is the best protection against a flooded basement.',
  'toilet-facts-and-running-fixes': 'A running toilet can waste up to 200 gallons a day. Learn why ghost flushing happens and how to replace a flapper or fill valve yourself.',
  'warning-signs-water-heater-failing': "Water heaters don't last forever. Learn 5 warning signs, from popping noises to rusty water, so you can act before the tank fails."
};
const BLOG_HUB = {
  title: 'Plumbing Guides & Homeowner Tips | Home Plumbing USA',
  desc: 'Plumbing guides and maintenance tips for homeowners: diagnose common problems, save water and energy, and know when to call a professional.'
};

// ---------- small helpers ----------
const escAttr = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escHtml = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const unesc = s => String(s).replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const getMeta = (html, attr, key) => { const m = new RegExp(`<meta\\s+${attr}="${key.replace(/[.:]/g, '\\$&')}"\\s+content="([^"]*)"\\s*/?>`, 'i').exec(html); return m ? unesc(m[1]) : null; };
function setMeta(html, attr, key, value) {
  const re = new RegExp(`(<meta\\s+${attr}="${key.replace(/[.:]/g, '\\$&')}"\\s+content=")[^"]*("\\s*/?>)`, 'i');
  if (re.test(html)) return html.replace(re, (a, p, s) => p + escAttr(value) + s);
  return html.replace(/(<link[^>]+rel="canonical"[^>]*>)/i, `$1\n  <meta ${attr}="${key}" content="${escAttr(value)}">`);
}
const getTitle = html => { const m = /<title>([\s\S]*?)<\/title>/i.exec(html); return m ? unesc(m[1].trim()) : ''; };
const setTitle = (html, t) => html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escHtml(t)}</title>`);
const canonicalOf = html => (/<link[^>]+rel="canonical"[^>]+href="([^"]+)"/i.exec(html) || [])[1] || null;

function mapJsonLd(html, fn) {
  return html.replace(/(<script\b[^>]*type=["']application\/ld\+json["'][^>]*>)([\s\S]*?)(<\/script>)/gi, (all, open, json, close) => {
    let data; try { data = JSON.parse(json); } catch (e) { return all; }
    const out = fn(data);
    if (out === undefined) return '';
    const s = JSON.stringify(out, null, 2);
    return JSON.stringify(data, null, 2) === s ? all : `${open}\n${s}\n${close}`;
  });
}
function walk(v, fn) {
  if (Array.isArray(v)) return v.map(x => walk(x, fn));
  if (v && typeof v === 'object') { const o = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, fn)])); return fn(o) || o; }
  return v;
}
// Text nodes of <body> only: never the head (titles), script, style, svg or attributes.
function mapText(html, fn) {
  const b = html.search(/<body[\s>]/i);
  if (b < 0) return mapTextPart(html, fn);
  return html.slice(0, b) + mapTextPart(html.slice(b), fn);
}
function mapTextPart(html, fn) {
  return html.split(/(<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>|<svg\b[\s\S]*?<\/svg>)/gi)
    .map((part, i) => i % 2 ? part : part.replace(/>([^<>]+)</g, (all, t) => '>' + fn(t) + '<')).join('');
}
const keepSpace = (orig, next) => orig.match(/^\s*/)[0] + next + orig.match(/\s*$/)[0];

// ---------- shared tag fixes ----------
function socialTags(html) {
  if (getMeta(html, 'property', 'og:title') === null) return html;
  if (getMeta(html, 'property', 'og:site_name') === null) html = setMeta(html, 'property', 'og:site_name', SITE);
  if (getMeta(html, 'name', 'twitter:card') === null) {
    html = setMeta(html, 'name', 'twitter:card', 'summary_large_image');
    for (const k of ['title', 'description', 'image']) { const v = getMeta(html, 'property', 'og:' + k); if (v !== null && getMeta(html, 'name', 'twitter:' + k) === null) html = setMeta(html, 'name', 'twitter:' + k, v); }
  }
  return html;
}
function syncDescriptions(html, desc) {
  html = setMeta(html, 'name', 'description', desc);
  if (getMeta(html, 'property', 'og:description') !== null) html = setMeta(html, 'property', 'og:description', desc);
  if (getMeta(html, 'name', 'twitter:description') !== null) html = setMeta(html, 'name', 'twitter:description', desc);
  return html;
}
function syncTitles(html, title, ogToo = true) {
  html = setTitle(html, title);
  if (ogToo && getMeta(html, 'property', 'og:title') !== null) html = setMeta(html, 'property', 'og:title', title);
  if (ogToo && getMeta(html, 'name', 'twitter:title') !== null) html = setMeta(html, 'name', 'twitter:title', title);
  return html;
}
// One Organization for the whole site.
const orgId = data => walk(data, o => {
  if (o['@type'] === 'Organization' && o.name === SITE) { o['@id'] = ORG_ID; if (!o.url) o.url = `${DOMAIN}/`; return o; }
});

// ---------- city & state hubs: schema ----------
function referralService(node, url, area) {
  return { '@type': 'Service', '@id': `${url}#service`, name: `Plumbing Referral Information - ${node.name.replace(/^Home Plumbing USA\s*-\s*/, '')}`, serviceType: 'Plumbing referral', url, description: DISCLOSURE, areaServed: area, provider: { ...ORG, description: DISCLOSURE } };
}
function hubSchema(html, url, ctx) {
  return mapJsonLd(html, data => orgId(walk(data, o => {
    const t = [].concat(o['@type']);
    if ((t.includes('PlumbingService') || t.includes('LocalBusiness')) && /^Home Plumbing USA/.test(o.name || '')) {
      let area;
      if (o.address && o.address.addressLocality) area = { '@type': 'City', name: o.address.addressLocality, containedInPlace: { '@type': 'State', name: STATE_NAMES[o.address.addressRegion] || o.address.addressRegion } };
      else if (o.areaServed) area = o.areaServed;
      else area = { '@type': 'State', name: ctx.stateName };
      return referralService(o, o.url || url, area);
    }
    if (o['@type'] === 'Question' && o.acceptedAnswer) { o.name = hubSentence(o.name, ctx); o.acceptedAnswer = { ...o.acceptedAnswer, text: hubSentence(o.acceptedAnswer.text, ctx) }; return o; }
  })));
}

// ---------- city hubs: visible copy ----------
// Each rule rewrites one templated sentence. ctx: { city, zip, st, stateName }.
// "Austin (78735)" on ZIP-level pages, "Miami" on merged city pages.
const place = c => c.zip ? `${c.city} (${c.zip})` : c.city;
const HUB_RULES = [
  [/^Licensed &(?:amp;)? Insured Plumbing Specialists in (.+)$/, (m, c) => `Plumbing Referral Information in ${m[1]}`],
  [/^When [\s\S]*Home Plumbing USA connects you with prompt[\s\S]*$/, (m, c) => `Home Plumbing USA is a referral service. Call to ask about independent plumbers who may serve ${place(c)} for clogged drains, water heaters, leaks, sewer lines and emergencies.`],
  [/^Direct dispatch and premier residential solutions engineered specifically for (.+) households and businesses\.$/, m => `Common plumbing problems in ${m[1]} and what each repair usually involves.`],
  [/^24\/7 Emergency Plumbing Dispatch$/, () => 'Emergency Plumbing Help'],
  [/^Under 45-minute urgent response across [\s\S]*$/, (m, c) => `Burst pipes, sewage overflows and water heater ruptures need fast action. Shut off the main water valve, then call to ask about an independent provider's availability in ${c.city}.`],
  [/^&lt; 45 Min Arrival$/, () => 'Ask About Timing'],
  [/^Flat-Rate Quoting$/, () => 'Written Estimates'],
  [/^Evaluate failing lateral lines with HD fiber-optic camera snakes\. We carry out [\s\S]*$/, () => 'Failing lateral lines are checked with fiber-optic camera snakes. Repairs can include spot repairs, trenchless pipe bursting or schedule 40 PVC replacement.'],
  [/^Certified natural gas and LP propane pipe installation[\s\S]*$/, () => 'Natural gas and LP propane piping, valve refits and leak shut-offs, usually checked with electronic leak detectors and pressure testing. Gas work must be done by a licensed professional.'],
  [/^Home Plumbing USA is built on a network of vetted local professionals[\s\S]*$/, (m, c) => `Plumbing problems in ${c.city} are shaped by local conditions such as water hardness, soil movement and seasonal weather. Home Plumbing USA does not perform repairs; it helps you reach independent providers who do.`],
  [/^Our licensed experts perform every task adhering strictly to [\s\S]*$/, (m, c) => `Ask any provider you hire to follow ${c.stateName} plumbing codes, pull the permits your job needs, and explain which pipe materials (copper, CPVC or PEX) suit your home.`],
  [/^Our licensed team delivers comprehensive plumbing solutions for homes and businesses throughout (.+?)\. Select your required service below[\s\S]*$/, m => `Select a service below for referral information, typical causes and what to ask a provider in ${m[1]}.`],
  [/^Clear out stubborn blockages[\s\S]*$/, () => 'Stubborn blockages and grease buildup are usually cleared with hydro-jetters or mechanical snakes that scrub pipe walls without harsh chemicals.'],
  [/^A burst pipe can [\s\S]*$/, () => 'A burst pipe can flood a home in minutes, especially in extreme weather. Repairs usually replace the split section with copper or PEX for a leak-free connection.'],
  [/^Restore your hot water supply[\s\S]*$/, () => 'Lost hot water is often caused by failed heating elements or sediment buildup. A technician will usually test the elements and flush the tank before recommending repair or replacement.'],
  [/^Sewer backups require[\s\S]*$/, () => 'Sewer backups call for a camera inspection of the main line before repair, so roots, breaks or sags can be seen before any digging.'],
  [/^Emergency plumbing issues require[\s\S]*$/, () => "Emergency plumbing issues need quick action to limit damage. Shut off the main water valve, then call to ask about an independent provider's availability."],
  [/^Locate hidden water leaks[\s\S]*$/, () => 'Hidden leaks behind walls or under slabs can cause structural damage. Leak detection typically uses acoustic listening devices and thermal imaging to find the source.'],
  [/^Gas line issues present[\s\S]*$/, () => 'Gas line problems are a safety hazard. If you smell gas, leave the building and call your gas utility first; repairs must be done by a licensed professional.'],
  [/^Fix low water pressure[\s\S]*$/, () => 'Low pressure or discolored water can point to a deteriorated supply line. Repairs may use pipe locators and trenchless pulling to limit yard disruption.'],
  [/^Safety Certified$/, () => 'Safety First'],
  [/^24\/7 Active Dispatch$/, () => 'Referral Phone Line'],
  [/^Emergency Dispatch:$/, () => 'Referral Phone:'],
  [/^24\/7 Dispatch Desk:$/, () => 'Referral Phone:'],
  // Colorado hub template
  [/^Vetted Local Plumbing Network (&bull;|•) (.+)$/, m => `Plumbing Referral Information ${m[1]} ${m[2]}`],
  [/^Connecting homeowners and commercial property managers in [\s\S]*$/, (m, c) => `Home Plumbing USA is a referral service. Call to ask about independent plumbers who may serve ${place(c)} for frozen pipes, drains, water heaters, leaks and emergencies.`],
  [/^24\/7 Plumbers Dispatched to$/, () => 'Plumbing Referrals for'],
  [/^&bull; Vetted Independent Network &bull;$/, () => '&bull; Independent Providers &bull;'],
  [/^Upfront Flat-Rate$/, () => 'Written Estimates'],
  [/^Dispatch Standard$/, () => 'Timing'],
  [/^30–45 Min Window$/, () => 'Varies by Provider'],
  [/^100% Guaranteed$/, () => 'Ask About Warranty'],
  [/^Live Dispatch Coordination$/, () => 'Referral Phone Line'],
  [/^Select a specific category below for localized pricing, diagnostics, and dispatch protocols in (\d{5})\.$/, m => `Select a service below for referral information in ${m[1]}.`],
  [/^Prompt, licensed (.+?) for homes and businesses in (.+?)\. Front Range code compliant with upfront estimates\.$/, m => `Referral information for ${m[1]} in ${m[2]}. Confirm availability, credentials and pricing with the provider.`],
  [/^Fast local dispatch across the entire (.+)\.$/, m => `Referral information across the ${m[1]}.`],
  [/^Honest answers regarding plumbing dispatch, local soil, freeze risks, and pricing standards\.$/, () => 'Answers about local soil, freeze risks, timing and pricing.'],
  [/^Emergency plumbing dispatches in our [\s\S]*$/, () => TIMING],
  [/^Are the plumbing contractors licensed and insured in (\w+)\?$/, m => `How do I check a plumber's license and insurance in ${m[1]}?`],
  [/^Yes\. Every plumbing professional matched through our dispatch network[\s\S]*$/, () => CREDENTIALS],
  [/^Do network technicians offer upfront flat-rate pricing in (.+)\?$/, m => `How is pricing handled in ${m[1]}?`],
  [/^Yes\. The on-site technician inspects your plumbing issue in person[\s\S]*$/, () => PRICING],
  [/then call our 24\/7 dispatch line at 877-516-8705[^.]*\./, () => null, s => s.replace(/then call our 24\/7 dispatch line at 877-516-8705[^.]*\./, 'then call 877-516-8705 to ask about an independent provider.')],
  [/^All service repairs are backed by a workmanship warranty[\s\S]*$/, () => WARRANTY],
  [/^Serving (.+?) and neighboring (.+?) areas with vetted independent plumbing contractors[\s\S]*$/, m => `Referral information for ${m[1]} and neighboring ${m[2]} areas.`],
  [/Services are performed by licensed third-party professionals\./, () => null, s => s.replace('Services are performed by licensed third-party professionals.', 'Services are performed by independent third-party providers.')],
  // State hub template
  [/^with vetted, independent local plumbing experts in real-time\. Fast, reliable service matches 24\/7\.$/, () => 'with independent local plumbing providers. Confirm availability and pricing with the provider.'],
  [/^Licensed (?:&|&amp;) Insured$/, () => 'Verify License &amp; Insurance'],
  [/^Guaranteed Quality$/, () => 'Review Provider Terms'],
  [/^Fast Dispatch$/, () => 'Confirm Timing'],
  [/^Vetted Local Experts$/, () => 'Independent Providers'],
  [/^Fully licensed, bonded, and insured plumbers$/, () => 'Ask providers for license and insurance details'],
  [/^Your satisfaction is always guaranteed$/, () => 'Ask about workmanship and warranty terms'],
  [/^Our licensed plumber arrives on time to conduct[\s\S]*$/, () => 'The provider you choose inspects pipes, fixtures and systems to find the root cause. Confirm any inspection fee first.'],
  [/^Fast, same-day plumbing repairs for common issues[\s\S]*$/, () => 'Repairs for common issues like dripping faucets, running toilets and minor leaks.'],
  [/^Expert diagnosis and repair for all types of water heaters[\s\S]*$/, () => 'Diagnosis and repair for tank, tankless, electric and gas water heaters.'],
  [/^Stubborn clogs cleared fast[\s\S]*$/, () => 'Clog clearing for sinks, tubs, showers and main sewer lines.'],
  [/^Fast, reliable pipe leak repair[\s\S]*$/, () => 'Leak repair for copper, PVC, PEX and galvanized pipes to prevent water damage and mold.'],
  [/^Emergency burst pipe repair to stop flooding[\s\S]*$/, () => 'Burst pipe repair to stop flooding and water damage. Shut off the main water valve first.'],
  [/^We dispatch plumbers to communities throughout the state\.[\s\S]*$/, () => 'Select your city below for referral information and service options.'],
  [/^Need Emergency Plumbing Fast\?$/, () => 'Need Emergency Plumbing Help?'],
  [/^We are available 24\/7 for burst pipes[\s\S]*$/, () => TIMING],
  [/^Get a Free Quote$/, () => 'Request a Quote'],
  [/^with vetted, background-checked, and licensed local plumbing contractors[\s\S]*$/, () => 'with independent local plumbing providers.'],
  [/^Speak directly with an active dispatch supervisor 24\/7\.$/, () => 'Call to ask about an independent provider.'],
  // Colorado state page
  [/^24\/7 Colorado Plumbing Dispatch Network &bull; Vetted Independent Contractors &bull;$/, () => 'Colorado Plumbing Referrals &bull; Independent Providers &bull;'],
  [/^Vetted Colorado Independent Pro Network$/, () => 'Colorado Plumbing Referral Information'],
  [/^Home Plumbing USA operates as an emergency dispatch and referral network[\s\S]*$/, () => 'Home Plumbing USA is a referral service connecting property owners across Colorado with independent plumbing contractors, from high-altitude water heater adjustments and frozen pipe mitigation to bentonite clay sewer repairs. Confirm availability, credentials and pricing with the provider.'],
  [/^Explore local plumbing dispatch hubs across (.+)$/, m => `Explore local plumbing referral pages across ${m[1]}`],
  [/^Standardized diagnostic protocols and licensed execution across all 8 essential categories\.$/, () => 'Referral information across all 8 service categories.'],
  [/^Need Emergency Plumbing Dispatch in (.+)\?$/, m => `Need Emergency Plumbing Help in ${m[1]}?`],
  [/^Our live operators connect you with vetted, licensed independent plumbing contractors[\s\S]*$/, () => 'Call to ask about independent plumbing contractors in Colorado. Availability varies by provider.'],
  [/^Home Plumbing USA is a nationwide referral and dispatch network connecting[\s\S]*$/, () => DISCLOSURE],
  [/^Dispatch Center:$/, () => 'Referral Phone:'],
  [/^All matched providers are verified for active Colorado state plumbing licensure[\s\S]*$/, () => CREDENTIALS],
  [/Follow these licensed plumber recommendations/, () => null, s => s.replace('Follow these licensed plumber recommendations', 'Follow these recommendations')],
  [/^Our certified .+? technicians conduct whole-house water pressure testing[\s\S]*$/, () => 'A plumber can test whole-house water pressure, check for hard water scale and use thermal cameras to look for hidden leaks.'],
  [/^Our technicians provide emergency repairs, drain clearing, and scheduled plumbing services across (.+?) and neighboring .+? communities\.$/, m => `Referral information for nearby areas around ${m[1]}.`],
  [/^Get answers to the most common questions about our plumbing services, safety codes, and dispatch times in (.+)\.$/, m => `Answers to common questions about plumbing referrals, codes and timing in ${m[1]}.`],
  [/^Yes! Our dispatch network operates 24 hours a day[\s\S]*$/, () => TIMING],
  [/^On average, emergency plumbers in our network can arrive[\s\S]*$/, () => TIMING],
  [/^Are the technicians licensed and insured in (\w+)\?$/, m => `How do I check a plumber's license and insurance in ${m[1]}?`],
  [/^Absolutely\. Every plumber matched through our system holds[\s\S]*$/, () => CREDENTIALS],
  [/^Do you charge by the hour or provide flat-rate pricing\?$/, () => 'How is pricing handled?'],
  [/^We provide transparent flat-rate written estimates before any physical repairs begin[\s\S]*$/, () => PRICING],
  [/^Is there a warranty or guarantee on the plumbing services work\?$/, () => 'What warranty applies to the work?'],
  [/^Yes! All plumbing services repairs are backed by a workmanship guarantee[\s\S]*$/, () => WARRANTY],
  [/while you call us for emergency dispatch\./, () => null, s => s.replace('while you call us for emergency dispatch.', 'while you arrange help.')],
  [/^Yes\. Our plumbers conduct a fiber-optic sewer camera inspection first[\s\S]*$/, () => 'Yes, as long as a camera inspection first shows the pipe is structurally sound. Hydro-jetting is then a safe, effective way to clear grease, sludge and tree roots.'],
  [/^Our network plumbers are fully versed in local building codes and the (\w+) Plumbing Code\.[\s\S]*$/, m => `Work should follow the ${m[1]} Plumbing Code: correct slope, venting and materials, with permits and inspections where required. Ask your provider to confirm this before work starts.`],
  [/^We provide 24\/7 emergency dispatch services across ([\s\S]+?) and surrounding areas\.$/, m => `This map shows ${m[1]}. It does not show a local office or guarantee service coverage.`],
  [/^Request a No-Obligation Quote in (.+)$/, m => `Ask About Plumbing Help in ${m[1]}`],
  [/^Contact our dispatch center now[\s\S]*$/, (m, c) => `Call to ask about independent providers who may serve ${place(c)}. Confirm availability, credentials and pricing directly with the provider.`],
  [/^Connecting property owners across (.+?) with vetted, licensed local plumbing contractors[\s\S]*$/, m => `Referral information for property owners in ${m[1]}. Home Plumbing USA is not a plumbing contractor.`],
  [/^24\/7 Plumbers in (.+)$/, m => `Plumbing Referrals in ${m[1]}`]
];
function hubSentence(t, ctx) {
  const s = t.replace(/\s+/g, ' ').trim();
  for (const [re, make, edit] of HUB_RULES) {
    const m = re.exec(s);
    if (!m) continue;
    const r = make(m, ctx);
    return keepSpace(t, r === null ? edit(s) : r);
  }
  return t;
}
const REMOVED_SECTIONS = /\s*(?:<!--[^>]*-->\s*)?<section class="(?:trust-badges|process-section|why-us-section|projects-section|reviews-section)"[^>]*>[\s\S]*?<\/section>/g;
function referralSection(ctx) {
  const card = (icon, title, text) => `
          <div style="background: var(--bg-card); border: 1px solid var(--border-color); border-radius: var(--radius-sm); padding: 22px 24px;">
            <h3 style="font-size: 1.1rem; font-weight: 800; color: var(--theme-ink, #fff); margin: 0 0 10px;"><i class="fas ${icon}" style="color: var(--primary-light); margin-right: 8px;"></i>${title}</h3>
            <p style="font-size: 0.92rem; color: var(--text-muted); line-height: 1.65; margin: 0;">${text}</p>
          </div>`;
  return `
    <!-- referral-info:start -->
    <section class="section" data-referral-info style="padding: 4.5rem 0; background: var(--bg-dark);">
      <div class="container">
        <h2 style="font-size: 2rem; font-weight: 800; color: var(--theme-ink, #fff); margin-bottom: 1.5rem;">How Plumbing Referrals Work in ${escHtml(ctx.city)}</h2>
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 20px;">${card('fa-circle-info', 'A Referral Service', DISCLOSURE)}${card('fa-clock', 'Timing Varies', TIMING)}${card('fa-id-card', 'Check Credentials', CREDENTIALS)}${card('fa-file-invoice', 'Get a Written Estimate', PRICING)}
        </div>
      </div>
    </section>
    <!-- referral-info:end -->`;
}
function hubCopy(html, ctx) {
  if (html.includes('data-referral-info')) return html;
  const hadTrust = html.search(/<section class="trust-badges"/);
  html = html.replace(REMOVED_SECTIONS, (all, offset) => offset + all.indexOf('<section') === hadTrust ? '\n    <!-- referral-info:here -->' : '');
  html = html.replace('\n    <!-- referral-info:here -->', referralSection(ctx));
  if (hadTrust < 0) { const i = html.indexOf('<section class="featured-services-section"'); if (i > 0) html = html.slice(0, i) + referralSection(ctx).trimStart() + '\n    ' + html.slice(i); }
  html = mapText(html, t => hubSentence(t, ctx));
  return html;
}

// ---------- page types ----------
function cityHub(html, url, ctx) {
  html = hubSchema(html, url, ctx);
  html = hubCopy(html, ctx);
  const desc = `Plumbing referrals in ${ctx.city}, ${ctx.st}${ctx.zip ? " " + ctx.zip : ""}: drains, water heaters, leaks and emergencies. Call ${PHONE} to reach an independent local provider.`;
  return syncDescriptions(html, desc);
}
function stateHub(html, url, ctx) {
  html = hubSchema(html, url, ctx);
  // The page script injected a PlumbingService schema at runtime, which Google renders.
  html = html.replace(/const schemaObj = \{[\s\S]*?document\.head\.appendChild\(scriptEl\);/, '// Structured data is static in the page head (scripts/seo-tags.js).');
  // Template testimonial (same text on every state page), then referral wording for the claims.
  html = html.replace(/\s*(?:<!--[^>]*-->\s*)?<section class="section" id="reviews"[^>]*>[\s\S]*?<\/section>/, '');
  html = mapText(html, t => hubSentence(t, ctx));
  // js/main.js used to overwrite /state/<x>/ titles with this pattern, so it is the title Google
  // has been rendering. Keep it now that the override is gone (Texas and a few others differed).
  if (/\/state\/[a-z0-9-]+\/$/.test(url)) {
    let t = `24/7 Plumbers in ${ctx.stateName} | Emergency Plumbing Services`;
    if (t.length > 60) t = `24/7 Plumbers in ${ctx.stateName} | Emergency Plumbing`;
    if (getTitle(html) !== t) html = syncTitles(html, t);
  }
  const thin = /content="noindex/.test(html);
  const desc = thin
    ? `Plumbing referral information for ${ctx.stateName}. Local service pages are not live yet; see the states where independent providers are listed.`
    : `Plumbing referrals across ${ctx.stateName}: drains, water heaters, leaks and emergencies. Call ${PHONE} to reach an independent local provider.`;
  return syncDescriptions(html, desc);
}

function servicePage(html, url, m) {
  const st = { texas: 'Texas', florida: 'Florida', alaska: 'Alaska', colorado: 'Colorado' }[m[1]];
  html = mapJsonLd(html, data => orgId(walk(data, o => {
    if (o['@type'] === 'Service' && o.provider && o.provider.name === SITE && !o.areaServed) {
      const crumbCity = /^(.+?) \((\d{5})\)$/.exec(cityLabel(html) || '');
      const city = crumbCity ? crumbCity[1] : m[2].split('-').map(w => w[0].toUpperCase() + w.slice(1)).join(' ');
      return { ...o, areaServed: { '@type': 'City', name: city, containedInPlace: { '@type': 'State', name: st } } };
    }
  })));
  const t = getTitle(html);
  if (t.length > 60 && / Services in /.test(t)) html = syncTitles(html, t.replace(/ Services in /, ' in '));
  return html;
}
function cityLabel(html) {
  // Breadcrumb JSON-LD position 3 is "City (ZIP)".
  const m = /"position":\s*3,\s*"name":\s*"([^"]+)"/.exec(html);
  return m ? m[1] : null;
}

function blogPost(html, slug) {
  const t = getTitle(html);
  if (/ \| Home Plumbing USA Essential Guides & Tips$/.test(t)) html = setTitle(html, t.replace(/ \| Home Plumbing USA Essential Guides & Tips$/, ` | ${SITE}`));
  if (BLOG_DESC[slug]) html = syncDescriptions(html, BLOG_DESC[slug]);
  html = mapJsonLd(html, data => orgId(walk(data, o => {
    if (o['@type'] === 'Person' && /^[^,]+, .+$/.test(o.name || '')) {
      const [name, ...job] = o.name.split(', ');
      return { '@type': 'Person', name, jobTitle: job.join(', '), worksFor: { '@id': ORG_ID } };
    }
  })));
  return html;
}
function blogHub(html) {
  html = syncTitles(html, BLOG_HUB.title);
  return syncDescriptions(html, BLOG_HUB.desc);
}

function ogBlock(html, url, type) {
  if (getMeta(html, 'property', 'og:title') !== null) return html;
  const title = getTitle(html), desc = getMeta(html, 'name', 'description') || '';
  for (const [k, v] of [['og:type', type], ['og:url', url], ['og:title', title], ['og:description', desc], ['og:image', OG_IMAGE]]) html = setMeta(html, 'property', k, v);
  return html;
}
function addJsonLd(html, marker, obj) {
  if (html.includes(`data-schema="${marker}"`)) return html;
  const tag = `  <script type="application/ld+json" data-schema="${marker}">\n${JSON.stringify(obj, null, 2)}\n  </script>\n`;
  return html.replace(/<\/head>/i, tag + '</head>');
}
function homepage(html) {
  if (getTitle(html).length > 60) html = syncTitles(html, 'Plumbing Referrals & Local Service Info | Home Plumbing USA');
  html = ogBlock(html, `${DOMAIN}/`, 'website');
  // Replace the bare Organization with a WebSite + Organization graph.
  html = mapJsonLd(html, data => (data['@type'] === 'Organization' && !data['@id'] ? undefined : data));
  return addJsonLd(html, 'site', {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebSite', '@id': `${DOMAIN}/#website`, url: `${DOMAIN}/`, name: SITE, publisher: { '@id': ORG_ID } },
      { ...ORG, logo: { '@type': 'ImageObject', url: LOGO }, description: DISCLOSURE,
        contactPoint: { '@type': 'ContactPoint', telephone: `+1-${PHONE}`, contactType: 'customer service', areaServed: 'US', availableLanguage: 'English' } }
    ]
  });
}
const CORE = { '/about': 'About', '/services': 'Services', '/projects': 'Projects', '/contact': 'Contact', '/privacy-policy/': 'Privacy Policy', '/terms-and-conditions/': 'Terms & Conditions', '/disclaimer': 'Disclaimer' };
function corePage(html, url, path) {
  html = ogBlock(html, url, 'website');
  return addJsonLd(html, 'page', {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebPage', '@id': `${url}#webpage`, url, name: getTitle(html), isPartOf: { '@id': `${DOMAIN}/#website` }, publisher: { '@id': ORG_ID }, breadcrumb: { '@id': `${url}#breadcrumb` } },
      { '@type': 'BreadcrumbList', '@id': `${url}#breadcrumb`, itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${DOMAIN}/` },
        { '@type': 'ListItem', position: 2, name: CORE[path], item: url }] }
    ]
  });
}
function fallbackTemplate(html) {
  return html.replace(/<meta name="robots" content="index, follow">/i, '<meta name="robots" content="noindex, follow">')
    .replace(/src="\/js\/main\.js(?:\?v=[^"]*)?"/g, `src="/js/main.js?v=${MAIN_JS_VERSION}"`);
}

function apply(html, file) {
  if (file && /^(state|service-detail|city-zip)\.html$/.test(file)) return fallbackTemplate(html);
  const url = canonicalOf(html);
  if (!url || !url.startsWith(DOMAIN)) return html;
  const path = url.slice(DOMAIN.length);
  let m;
  // City pages: ZIP-level (/texas/austin-78735/) or merged city-level (/florida/miami/, no ZIP).
  if ((m = /^\/(texas|florida|alaska|colorado)\/([a-z0-9-]+)-(\d{5})\/([a-z0-9-]+)\/$/.exec(path)) ||
      (m = /^\/(texas|florida|alaska|colorado)\/([a-z0-9-]+)()\/([a-z0-9-]+)\/$/.exec(path))) html = servicePage(html, url, [null, m[1], m[3] ? `${m[2]}-${m[3]}` : m[2]]);
  else if ((m = /^\/(texas|florida|alaska|colorado)\/([a-z0-9-]+)-(\d{5})\/$/.exec(path)) ||
           (m = /^\/(texas|florida|alaska|colorado)\/([a-z0-9-]+)()\/$/.exec(path))) {
    const addr = /"addressLocality":\s*"([^"]+)",\s*"addressRegion":\s*"([A-Z]{2})",\s*"postalCode":\s*"(\d{5})"/.exec(html);
    const prev = /"@type":\s*"City",\s*"name":\s*"([^"]+)",\s*"containedInPlace":\s*\{\s*"@type":\s*"State",\s*"name":\s*"([^"]+)"/.exec(html);
    const code = { texas: 'TX', florida: 'FL', alaska: 'AK', colorado: 'CO' }[m[1]];
    const ctx = { city: addr ? addr[1] : prev ? prev[1] : m[2].split('-').map(w => w[0].toUpperCase() + w.slice(1)).join(' '), zip: m[3] || '', st: code, stateName: STATE_NAMES[code] };
    html = cityHub(html, url, ctx);
  }
  else if ((m = /^\/state\/([a-z0-9-]+)\/$/.exec(path)) || path === '/colorado/') {
    const slug = m ? m[1] : 'colorado';
    html = stateHub(html, url, { stateName: slug.split('-').map(w => w === 'of' ? w : w[0].toUpperCase() + w.slice(1)).join(' ') });
  }
  else if ((m = /^\/blog\/([a-z0-9-]+)\/$/.exec(path))) html = blogPost(html, m[1]);
  else if (path === '/blog/') html = blogHub(html);
  else if (path === '/') html = homepage(html);
  else if (CORE[path]) html = corePage(html, url, path);
  html = mapJsonLd(html, orgId);
  html = html.replace(/src="\/js\/main\.js(?:\?v=[^"]*)?"/g, `src="/js/main.js?v=${MAIN_JS_VERSION}"`);
  return socialTags(html);
}
module.exports = { apply, HUB_RULES, BLOG_DESC, BLOG_HUB, ORG_ID, hubSentence };
