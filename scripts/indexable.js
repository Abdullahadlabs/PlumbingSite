'use strict';
// Which city service pages stay indexable. Used by page-fixes (robots tag) and generate-sitemaps.
// Everything else at service level is noindex, follow (templated duplicates).
//
// Evidence (Search Console, 16 months to 4 Dec 2026): of the new static service pages, only
// water-heater-repair pages ranked (34 pages at positions 5-30), plus two sewer-line pages.
const INDEXABLE_SERVICES = new Set(['water-heater-repair']);
const INDEXABLE_PATHS = new Set([
  '/texas/houston-77027/sewer-line-repair/',     // position 6.5
  '/florida/jacksonville-32225/sewer-line-repair/' // position 7.7
]);
const SERVICE_PATH = /^\/(?:texas|florida|alaska|colorado)\/[a-z0-9-]+\/([a-z0-9-]+)\/$/;

function isServicePath(p) { return SERVICE_PATH.test(p); }
function serviceIndexable(p) {
  const m = SERVICE_PATH.exec(p);
  return !!m && (INDEXABLE_SERVICES.has(m[1]) || INDEXABLE_PATHS.has(p));
}
module.exports = { isServicePath, serviceIndexable, INDEXABLE_SERVICES, INDEXABLE_PATHS };
