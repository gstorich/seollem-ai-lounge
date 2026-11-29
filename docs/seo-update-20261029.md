# Entry flow and search visibility — 2026-10-29

## Findings

A fresh 390×844 browser reproduced overlapping cookie and partner-selection
panels. The cookie panel obscured the partner choices. Selecting a partner only
saved a filter even though the button said to start a conversation. These are
confirmed usability problems, not proof that every recorded visitor abandoned
for the same reason. No real customer conversation was used for this audit.

## Changes

- Show automatic partner selection after an outstanding cookie choice resolves.
  Denial remains supported and does not restrict chat.
- Continue partner selection into the existing matching and legal-acceptance flow.
  The legal gate, heart charging rules, payment prerequisites and chat charges remain
  enforced by their existing server paths.
- Add a static, readable `/guide` covering starting chat, guest continuity,
  account connection, heart costs and support. It creates no guest account.
- Guide start links preserve only allowed campaign fields and limited known
  search-referrer attribution. No arbitrary query or referrer query is forwarded.
- Consume explicit `start=1` intent once, preserving campaign fields so refresh
  does not repeatedly start another room.
- Improve homepage visible service description/title/snippet; link the guide
  from home and about; add WebPage/BreadcrumbList guide markup without fabricated
  ratings or promises of search rich results.
- Add guide to the sitemap (12 URLs), update changed home/about lastmod and
  correct privacy's lastmod to its actual 2026-10-28 disclosure update.

## Verification

SEO, public-entry attribution, matching, acquisition, advertising browser,
analytics, room list, content-access UI, commerce-entry and OCI smoke checks pass.
Isolated synthetic database and mocked generation were used for mobile browser
QA. Cookie denial -> partner choice -> terms -> match -> free greeting retained
50 hearts; first normal response left 46.3 hearts. Guide campaign parameters
survived entry and `start=1` was removed from the resulting URL. No production
customer/test-account or advertising configuration was changed by QA.

Screenshots: `output/playwright/seo-before.png`, `seo-after-choice.png`,
`seo-after-chat.png`, `seo-guide.png`.

## Deployment

Targeted release: `/opt/seollem-ai-lounge/releases/20261029T003112Z-seo-entry`.
Previous release: `/opt/seollem-ai-lounge/releases/20261027T162053Z-9c010f2`.
The four replaced existing files matched HEAD SHA-256 before deployment.
Unchanged files are hardlinked; replaced files were unlinked before installation.
Existing local stylesheet work was not rebuilt or deployed.

Public home, guide, about, sitemap and entry script return 200; self canonicals
and 12 sitemap URLs verified. Deployment/log/hash artifacts are saved in
`../artifacts/deployments/2026-10-29-seo/`.

Search Console submission/indexing was not verified in this release. Updated
HTML/sitemap being reachable does not establish a search ranking improvement.
Google's search and JavaScript guides informed static readable content, useful
internal links, distinct snippets and canonical handling:
https://developers.google.com/search/docs/fundamentals/seo-starter-guide
https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics
