# ScaleUp shopping journeys

## Baseline and design
Started at 3ee30ca with the first five premium layouts, their evidence, and unrelated super-admin invitation and registration changes in the working tree. No working-tree reset. The live registry listed 14 active themes and the hidden Atelier. No duplicates of this assignment. Storefront AGENTS and the installed Next client component guide were read.

A gallery preset flows from prebuilt.cjs through resolvePrebuiltTheme to an editable, revisioned Builder theme. normalizeTheme, plan projection, Shop persistence and tenant bootstrap feed both renderer and preview. Atelier uses a separate allowlist and conditional presentation. Use the newer registry, scoped styles and per-theme browser imports. Keep locked slots, dynamic section positions, metadata, crawlable links and shared checkout. Existing search and card payloads are summaries. Curated records need full published detail, not new product catalogs.

A variant normally keys cart state by product and variant. Checkout refreshes inventory, quotes, verifies OTP and commits orders in a transaction. Group identities need to survive refresh, server repricing, retries, merchant order detail and later template changes. Private artwork needs a protected asset grant, proof and reproducible output. No external checkout or live data.

- JORA pairs an editorial silk portrait with a short column of selectable fine jewellery. Swipe through alternatives and open the phone tray. Persist occasions, slot eligibility and quantities.
- PITSTOP starts with a graphite vehicle bar and a technical drawing beside part groups. A phone selector changes active fitment, never already selected parts. Store explicit rules and original vehicle context.
- BOXLY pairs a wrapping surface with an item shelf and itemized running budget. Phones move one step at a time. Inventory products supply each billable component.
- CHAPTER uses blue, paper and a typographic shelf with an adjoining specimen reader. Single-page phone samples, bookmarks and editions share title metadata.
- FORMA uses a cobalt tool rail and a printable rectangle on a centered mockup. Touch and numeric controls share normalized geometry. Purchase requires production approval and private output.

In an isolated working copy without environment files, Node 22.23.5 ran node scripts/verification/check.cjs with backend, admin, lint-admin, lint-storefront and build-admin. All passed with 1,064 backend and 109 admin tests. The prior build of the same storefront supplied a local reference. The local Chrome, Playwright and isolated Mongo tools are documented in premium-storefront-progress.md.

## Implementation log

JORA passed both purchase runs and the unavailability recovery. PITSTOP passed both runs with all four statuses and a retained original vehicle. BOXLY passed both runs with two independent gifts, capacity, stock recovery, draft restoration, delivery and OTP tracking. CHAPTER passed both local hardcover orders including sampling, stored reading list, bookmarks and focus. The editor uses separate merchant record management and appearance controls. The authenticated dashboard receives order-time snapshots. Application code and synthetic test images are separate.

The isolated Mongo entry point is node scripts/runIsolatedMongo.cjs --browser followed by journey-jora.browser.cjs, journey-pitstop.browser.cjs, journey-boxly.browser.cjs, journey-chapter.browser.cjs and journey-forma.browser.cjs as applicable. Build with node scripts/verification/check.cjs build-storefront in a fresh isolated checkout. Evidence is recorded in reports/journeys. The first JORA run had an overly narrow exact match count for catalog search, and initial cart captures caught a transient recommendation loading state. BOXLY needed a visible-action locator during a Next reload. Rerun all cases after refinement.

## First delivery checks

FORMA passed desktop and mobile, including two independent instances of a single SKU, protected production retrieval after changing the source template and a foreign merchant denial. A later pass carried PITSTOP garage state through direct visits, rejected substitutions of withdrawn variants in saved compositions, added the desktop CHAPTER spread, exercised keyboard and touch submission and captured real viewport overlays.

The initial delivery had 19 visible presets and one hidden. All 10 isolated customer orders reconciled. Backend 1,102, admin 115 and selected Mongo integrations 156 passed. All 20 published fixture smoke checks, full Builder, both lint targets, Vite and both Next production builds passed. The offline gallery decoded all 75 images. Review the [report](../reports/journeys/report.md), [commands](../reports/journeys/reproduce.md) and [gallery](../reports/journeys/index.html) for evidence, scoped results and release boundaries. No production work performed.

## Release follow-up

The merchant catalog now contains 16 selectable themes. Atelier Editorial remains internal, giving 17 definitions. The requested retirement of Modern Fashion, Luxury Jewellery and Minimal Jewellery removes three picker cards and their original preset definitions. Saved render snapshots remain valid. No data rewrite was performed. This workspace includes independent invitation and registration changes outside this task.

- PITSTOP applies fitment and assembly filtering in the shop-scoped catalog query before pagination. BOXLY adds optional Dhaka delivery windows with reservation checks in the existing order transaction. CHAPTER imports selected PDF pages in the merchant browser and serves only authorized raster samples. FORMA checks the final file profile, alpha, density and size. Each journey has a search interface shared with preview.
- Run the additive 012-storefront-journeys contract through the documented release procedure in an authorized environment before switching runtime versions. No live migration has run. The local suite installs and tests indexes on isolated replicas.
- Browser evidence is collected by the five journey scripts, the full Builder and regression scripts. Chromium produces the gallery assets. Firefox and WebKit use their own subdirectories. Keep the print qualification checklist and field-device checks as external release gates.
- The release run passed 1,100 backend unit checks, 117 admin tests, 499 Mongo integration cases, 81 model index checks and 82 Chrome cases after fixes. All five purchases completed on desktop and mobile in Chrome, Firefox and WebKit. The gallery cross-checks 30 engine, store and width combinations. No axe findings remained across 60 shopper captures. The webpack mobile control’s median shift fell from 0.16304 to 0.00002. Both builds and the offline gallery passed. The release boundaries are recorded in the [current report](../reports/journeys/report.md).
