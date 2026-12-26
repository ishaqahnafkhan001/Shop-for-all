# ScaleUp storefront expansion
Base 3ee30ca. Clean working tree at kickoff. Local only. No remote changes, deployments, production orders or production databases.

## 1–2 Audit and baseline
Nine active definitions and one hidden Atelier matched the brief. The public renderer receives a normalized theme through tenant-scoped Next server settings and revisioned bootstrap. Only the admin imports presets. The gallery renders actual scaled previews. Builder settings, drafts and published Shop snapshots pass through the shared contract, access checks and strict Mongoose schema. The limited tier preserves layout and the presentation identity. Atelier has a separate server availability gate.

One hard-coded presentation identifier, two-column phone grids, three card styles, and string checks in presentation components limit independent journeys. Product cards intentionally omit variant lists. The existing public batch endpoint can deliver eligible options with current scheduled prices. Use tenant-scoped reads for scenes and featured items. Preserve existing SEO metadata, canonical and structured-data routes, cart context, quote, OTP and order services. Use the same presentation components with isolated in-memory shopper actions in the editor.

Baseline on Node 22 using scripts/verification/check.cjs in an isolated copy passed 1,032 backend and 109 admin tests. The first incomplete archive lacked CI and Railway files. Restoring them cleared all seven setup failures.

## 3 Design systems
- Express Market uses tightly spaced Inter, forest green counters, orange controls and white shelves. The search bar stays within reach while a desktop aisle rail and basket become horizontal aisles and a floating mobile total. Quantity changes happen in place.
- Nordic Living uses broad ivory margins, walnut Georgia headlines and olive details. A room photograph maps directly to a quiet two-column gallery. Touch points open a product without moving the scene.
- Brutalist Streetwear uses compressed, uppercase black display type, square rules and acid yellow feedback. A full campaign leads into varied tiles. A mobile size sheet keeps the shopper in the drop.
- Neon Gaming uses dark technical surfaces, violet and cyan edge lines and tabular labels. Hardware panels, spec filters and a three-item comparison tray support informed choice. A scrolling table keeps phone comparisons legible.
- Single Product uses a color-adjustable backdrop, large DM Sans and one continuous product narrative. Feature exploration and a persistent purchase dock share one selection. The rest of the catalog stays reachable.

## Implementation log
Phases 4–10 implemented. The catalog now resolves fourteen active presets plus gated Atelier. Shopping settings live under studio, with previous design snapshots retained privately. The existing Builder API validates published product references. Tenant-scoped bootstrap and batch responses feed the same components as the in-memory editor. No new database collection, destructive migration or checkout endpoint.

Phases 11–14 in review. Node 22 in an isolated git archive, MongoDB 7 owned replica, local Chrome with blocked external requests. The first complete browser run (browser4) passed five isolated stores and both screen sizes, including variant changes, cart persistence, quantity changes, delivery quotes, COD confirmation, inventory checks, iframe widths and A → legacy preset → A publication. Further runs added signature, navigation, discovery, stock, foreign-reference, performance and accessibility probes. Backend 1,057 and admin 109 tests passed before final refinements.

Round 1 fixed text over the market photograph, overlapping scene coordinates and the neon foreground. Round 2 differentiated footers, product pages, collection filters and cart layouts. The mobile consent prompt inserted content after hydration and caused displacement. The next run measures the anchored prompt. Review the latest JSON per theme before generating the gallery and final report.

Verification uses scripts/verification/check.cjs for backend, admin, lint-admin, lint-storefront, build-admin and build-storefront. From the clean backend run node scripts/runIsolatedMongo.cjs --browser premium-storefront.browser.cjs with SFA_TEST_MONGOD, SFA_TEST_PLAYWRIGHT_MODULE and SFA_TEST_CHROME set to local absolute paths. Test images and browser fixtures are restricted to ecommerce-admin/tests. Output is under reports/premium. No production environment files are loaded.

## Final local verification

Phases 11–15 concluded with local results and remaining release limitations in [the report](../reports/premium/report.md). Both application builds and lint targets passed. Backend passed 1,064 tests and admin passed 109. The five purchase tests completed ten local COD orders. The two editor and resilience tests covered real Builder changes, legacy homepages, missing data and plan denial. Six existing browser regressions passed. No remote repository, deployment, live payment or production data changes.

The last pass corrected selected-variant contrast, rebuilt the storefront, reran the purchase tests and generated [the gallery](../reports/premium/index.html) with 60 distinct screenshots. Browser checks decoded all 60 and exercised zoom, Escape, comparison and selection controls. All 225 responsive samples passed. Homepage axe checks found zero violations across the ten samples. The highest local shift sum was 0.000923 and the slowest local LCP was 712 ms. No field INP results are available.

For a future session, start with the release limitations in the report. Priorities include physical phone and screen-reader tests, cross-browser layout, larger catalogs, real merchant content, broader editor combinations and authorized field measurements. The code is in the working tree and has not been pushed.
