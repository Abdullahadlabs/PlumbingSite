'use strict';
// Content-quality and page-structure post-processor. Idempotent. Run last:
//   apply-internal-links -> apply-seo-tags -> apply-page-fixes
//  - ZIP-level city service pages: noindex, follow (templated duplicates; kept for visitors and links).
//  - Google Tag Manager on every page that lacks it (service pages, blog, Colorado hubs).
//  - Heading order: no H1 -> H4 jumps, no heading before the H1 on the homepage,
//    no duplicate "Emergency Plumbing" H3 on hubs.
//  - width/height on local images (from the image files) to reserve layout space.
//  - Leftover contractor claims on state hub badges and footers.
const GTM_ID = 'GTM-NHGT9PF7';
const GTM = `
  <!-- Google Tag Manager -->
  <script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
  new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
  j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
  'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
  })(window,document,'script','dataLayer','${GTM_ID}');</script>
  <!-- End Google Tag Manager -->`;
const { serviceIndexable, isServicePath } = require('./indexable');
const HEADING_FONT ="font-family: 'Outfit', 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;";
const canonicalPath = html => ((/<link[^>]+rel="canonical"[^>]+href="https:\/\/homeplumbingusa\.com(\/[^"]*)"/i.exec(html) || [])[1]) || null;

function noindex(html) {
  if (/<meta name="robots"/i.test(html)) return html.replace(/<meta name="robots" content="index, follow">/i, '<meta name="robots" content="noindex, follow">');
  return html.replace(/(<link[^>]+rel="canonical"[^>]*>)/i, '$1\n  <meta name="robots" content="noindex, follow">');
}
function gtm(html) {
  if (html.includes(GTM_ID)) return html;
  if (/<meta name="viewport"[^>]*>/i.test(html)) return html.replace(/(<meta name="viewport"[^>]*>)/i, `$1${GTM}`);
  return html.replace(/<\/head>/i, `${GTM}\n</head>`);
}
function imageSizes(html, sizes) {
  if (!sizes) return html;
  return html.replace(/<img\b[^>]*>/gi, tag => {
    if (/\bwidth=/.test(tag) && /\bheight=/.test(tag)) return tag;
    const src = (/\bsrc="(\/[^"?#]+)/.exec(tag) || [])[1];
    const s = src && sizes[src];
    if (!s) return tag;
    let t = tag;
    if (!/\bwidth=/.test(t)) t = t.replace(/<img\b/i, `<img width="${s.w}"`);
    if (!/\bheight=/.test(t)) t = t.replace(/<img\b/i, `<img height="${s.h}"`);
    return t;
  });
}
function servicePage(html, path) {
  // noindex, except the service pages Search Console shows ranking (scripts/indexable.js).
  html = serviceIndexable(path)
    ? html.replace(/\s*<meta name="robots" content="noindex, follow">/i, '')
    : noindex(html);
  // Hero cards sit right under the H1 as H4s; they are labels, not sections.
  html = html.replace(/<h4 style="(color:var\(--theme-ink, #fff\); font-size: 1\.05rem; font-weight: 700; margin-bottom: 0\.25rem;)">([^<]+)<\/h4>/g,
    (all, style, text) => `<p style="${HEADING_FONT} ${style}">${text}</p>`);
  // Trust badges between the H1 and the first H2 were H3s; also labels.
  const tb = html.indexOf('<section class="trust-badges"');
  if (tb >= 0) {
    const te = html.indexOf('</section>', tb);
    const part = html.slice(tb, te).replace(/<h3 style="([^"]*)">([^<]+)<\/h3>/g, (all, style, text) => `<p style="${HEADING_FONT} ${style}">${text}</p>`);
    html = html.slice(0, tb) + part + html.slice(te);
  }
  // Warning box follows an H2: H4 -> H3 (inline styles carry the look; margins are reset sitewide).
  html = html.replace(/<h4 (style="color: #f87171;[^"]*")>([\s\S]*?)<\/h4>/g, '<h3 $1>$2</h3>');
  return html;
}
function hub(html) {
  // Colorado hub template: footer "Quick Links" H4 directly under an H2.
  html = html.replace(/<h4 (style="color:var\(--theme-ink, #fff\); font-size: 1\.1rem;[^"]*")>Quick Links<\/h4>/g, '<h3 $1>Quick Links</h3>');
  // The featured card and the service grid both had an H3 "Emergency Plumbing".
  const s = html.indexOf('<section class="featured-services-section"');
  if (s < 0) return html;
  const e = html.indexOf('</section>', s);
  const part = html.slice(s, e).replace(/(<h3[^>]*>)Emergency Plumbing(<\/h3>)/, '$1Emergency Plumbing Help$2');
  return html.slice(0, s) + part + html.slice(e);
}
function blogPost(html) {
  // "Key Takeaway" was an H4 directly under the H1.
  return html
    .replace(/(?<!h2, )\.post-takeaway-box h4 \{/g, '.post-takeaway-box h2, .post-takeaway-box h4 {')
    .replace(/<h4><i class="fas fa-bolt"><\/i> Key Takeaway<\/h4>/g, '<h2><i class="fas fa-bolt"></i> Key Takeaway</h2>');
}
function homepage(html) {
  // Header dropdown title came before the H1 as an H4.
  return html.replace(/<h4 class="blog-featured-title">([\s\S]*?)<\/h4>/g, `<p class="blog-featured-title" style="${HEADING_FONT}">$1</p>`);
}
function stateHub(html) {
  return html
    .replace(/<h4>100% Satisfaction<\/h4>/g, '<h4>Compare Providers</h4>')
    .replace(/<h4>24\/7 Emergency<\/h4>/g, '<h4>Referral Phone Line</h4>')
    .replace(/Find Top-Rated Local Plumbing Experts in /g, 'Find Local Plumbing Referrals in ');
}

function apply(html, file, sizes) {
  if (file && /^(state|service-detail|city-zip)\.html$/.test(file)) return html;
  const p = canonicalPath(html);
  if (!p) return html;
  // City pages may be ZIP-level (/texas/austin-78735/) or merged city-level (/florida/miami/).
  if (isServicePath(p)) html = servicePage(html, p);
  else if (/^\/(texas|florida|alaska|colorado)\/[a-z0-9-]+\/$/.test(p)) html = hub(html);
  else if (/^\/blog\/[a-z0-9-]+\/$/.test(p)) html = blogPost(html);
  else if (p === '/') html = homepage(html);
  else if (/^\/state\/[a-z0-9-]+\/$/.test(p)) html = stateHub(html);
  // Top bar promised "Same Price, Holidays Included!" — not something a referral site can promise.
  html = html
    .replace(/24\/7 Emergency Plumbers in (<span class="(?:state|city)-name">[^<]*<\/span>) - Same Price, Holidays Included!/g, 'Plumbing referrals in $1 — confirm availability and pricing')
    .replace(/24\/7 Emergency Plumbers - Same Price, Holidays Included!/g, 'Plumbing referrals — confirm availability and pricing');
  html = gtm(html);
  return imageSizes(html, sizes);
}
module.exports = { apply, GTM_ID };
