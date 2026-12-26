# ScaleUp storefront expansion

[Compare the storefronts](index.html) · [File manifest](files.txt) · [Verification log](verification.txt) · [Implementation progress](../../docs/premium-storefront-progress.md)

**Five new shopping experiences passed the local purchase tests.** All five are candidates for staging. Readiness for a public release is **PARTIAL**. The browser tests ran on a Windows workstation in Chrome with local media, an isolated database and a simulated SMS provider. They exercised the existing order service. No changes were deployed, no production data was accessed for the tests, and no money moved.

## Inventory and baseline

The original inventory matched the brief at `3ee30ca`. There were nine public definitions and one hidden definition. There are now **14 visible themes subject to plan access, plus Atelier Editorial behind its existing gate**. Availability to a particular merchant still depends on their plan. All 15 rendered in the isolated regression run.

| Original theme | Existing design and shopping focus |
|---|---|
| Modern General | Split introduction and balanced catalog for a mixed range |
| Minimal General | Restrained navigation and an airy three-column catalog |
| Modern Fashion | Centered brand and full-width fashion campaign |
| Editorial Fashion | Serif display type and an asymmetric editorial mosaic |
| Luxury Jewellery | Gold accents and boutique product presentation |
| Minimal Jewellery | Restrained styling and circular category imagery |
| Soft Beauty | Portrait imagery and product storytelling |
| Modern Electronics | Compact four-column discovery grid |
| Fresh Grocery | Centered promotion and round category shortcuts |
| Atelier Editorial | Hidden editorial layout with its own presentation hooks and rollout check |

The earlier system provided multiple presets but limited most of them to the same shopping sequence. A single recognized structural variant, fixed card and phone-grid choices, and product summaries without full variant data made it difficult to build different buying interactions. Atelier showed where to attach presentation components without replacing shop resolution, pricing or order creation.

Before application changes, 1,032 backend tests and 109 admin tests passed. Seven setup failures in the first isolated archive came from missing CI and Railway files. Restoring those inputs cleared all seven before the baseline. Existing Atelier and legacy checks still run. Inventory assertions now cover the expanded registry, and the original nine preset snapshots retain their original comparison scope.

## Comparison and release assessment

PASS indicates a behavior exercised in the isolated environment. Each theme has two verified COD journeys, twelve unique screenshots and an individual machine-readable result. PARTIAL identifies outstanding scope or verification. BLOCKED identifies evidence that requires an unavailable environment. Tests of a shared service are distinguished from per-theme browser assertions.

| Theme and results | Defining workflow tested at 1440 and 390 | Signature | COD and stock | Builder save and return | Release assessment |
|---|---|---|---|---|---|
| [Express Market](express-market.json) | Added three different products, increased each to two and confirmed a ৳558 basket without leaving the catalog | PASS | PASS | PASS | PARTIAL — check a large, frequently repriced catalog and real delivery zones |
| [Nordic Living](nordic-living.json) | Inspected a product from a four-pin room, closed the dialog and returned to the same scene position | PASS | PASS | PASS | PARTIAL — review real room crops and keyboard placement with merchants |
| [Brutalist Streetwear](brutalist-streetwear.json) | Chose an available size on the campaign tile or phone sheet, added the matching variant and preserved scroll | PASS | PASS | PASS | PARTIAL — test dense size runs and campaign typography on physical phones |
| [Neon Gaming](neon-gaming.json) | Compared three items, checked highlighted differences and confirmed a fourth selection was disabled | PASS | PASS | PASS | PARTIAL — specification filters apply to the loaded page and require consistent merchant labels |
| [Single Product](single-product.json) | Selected Graphite × 2, moved through the story, then verified the dock’s checkout variant, quantity and price | PASS | PASS | PASS | PARTIAL — test real video, comparison assets and unavailable variant combinations |

## Merchant guide and design decisions

Choose a theme from **Store Builder → Themes** and apply it to the draft. Use **Layout** for the shopping controls below, **Hero** for slides and imagery, **Product Cards** for image fit and **Mobile** for expanded rows and sticky product controls. The editor retains its typography, color, navigation, section visibility, dynamic content and publish controls. Reset applies to the current group. Merchant content stays shared across designs.

- **Express Market** uses a search-led header, green counter, orange basket, compact shelves and an aisle rail. A wide display has five or six columns. On phones the rail scrolls horizontally and the subtotal floats over the catalog. The merchant can change density, promotions, aisle visibility, basket and quick add. Unit prices depend on supplied product facts. The shopping advantage over Fresh Grocery is the ability to build a multi-item order in place.
- **Nordic Living** uses ivory space, warm serif headings, room photography and paired or staggered galleries. Use Hero for room images, then select the room and a published product in Layout. Click the image or use center placement and edit the X and Y percentages. Up to 20 points are stored as normalized coordinates from 0 to 1. The same photograph preserves placement on phones. Linked pieces appear beneath a room when there are no usable hotspots. Finish choices use labeled variant buttons. Dimensions, care and materials depend on merchant data.
- **Brutalist Streetwear** places a ticker above a full-height campaign and alternates tile widths. On desktop, hover reveals alternate photography where available. Phones use a selection sheet. Configure the announcement, campaign switcher, mixed or uniform pattern, display scale and text size guide. Products use their own options.
- **Neon Gaming** uses dark hardware panels, a technical grid or list, and a comparison tray with a horizontally scrollable table. Merchants can adjust lighting, panels, comparison and specifications. Two or three items can be compared. Rows group matching labels, flag differing supplied values and say “Not provided” for gaps. Price, stock and category provide a fallback. The tray lives in the mounted shop context. There is no cross-session comparison history or unit conversion.
- **Single Product** starts with one product and a persistent purchase bar. Select the product explicitly, add benefit lines, and choose whether to show the story, video, slider and dock. The demonstration uses a supplied HTTPS product video. Enable the comparison only if the first two product images are a meaningful before-and-after pair. FAQ and reviews use the existing dynamic sections. Unavailable or withdrawn products direct customers to the rest of the catalog. No substitute review, price or stock count is invented.

Broad references for the design study included [IKEA room navigation](https://www.ikea.com/us/en/rooms/) and [Sonos product presentation](https://www.sonos.com/en-us/shop/roam-2). The fictional Greenbasket, Linden, SPLICE, VECTOR and Sonora fixtures use [45 original WebP test images](../../ecommerce-admin/tests/fixtures/premium/README.md). The browser fulfills those fixture paths from disk. Real stores never use these images as a fallback.

## Engineering and persistence

- **Theme contract.** The prebuilt registry, capabilities and effective theme resolution recognize the five identifiers. The Shop schema extends the presentation enum and adds optional `theme.studio`. Each identifier has validated options and a retained design snapshot. Public output omits inactive settings and private snapshots. Old stores need no backfill, new collection or destructive migration.
- **Merchant access.** The existing Store Builder endpoint validates product identifiers, coordinates, option values, permissions, plan restrictions and the revision when publishing. The server checks newly referenced products against the current tenant. Inactive or deleted products are excluded from storefront detail reads. The test merchant received HTTP 400 for a foreign reference and HTTP 403 when the limited plan attempted each advanced layout.
- **Data flow.** Existing bootstrap responses can include `sectionProducts.__studio` for the active page and selected items. The existing batch endpoint also supplies customer-facing specifications, notes, feature text, description and video fields. Scheduled sales and the public product sanitizer still apply. No new payment, order or checkout endpoint was added.
- **Presentation.** The renderer uses a registry for navigation, hero, card, catalog, merchandising and additional controls. Browser imports load the chosen theme module on demand. Server imports support initial rendering. Scoped styles share a stylesheet. The fixed sequence remains navigation → hero → reordered dynamic sections → all products → footer. Product details, search, cart, checkout and error handling retain common components with variant-specific composition and styling. Some form and dialog structures intentionally remain shared.
- **Commerce.** StudioBridge adapts existing product reads, variant choices, cart actions and checkout navigation. The editor supplies in-memory shopper actions. Authentication, tenant resolution, stock, discounts, shipping, OTP, order creation, payment and tracking services remain authoritative. Existing Next metadata, canonical routes, structured data and sitemap infrastructure remain in place. Product links and breadcrumb navigation are available without a card click handler.
- **Media and motion.** Images have reserved dimensions, responsive sources and lazy or priority loading. The renderer provides keyboard focus indicators, native dialogs, reduced motion rules and scrollable comparison content. The proof below covers only the tested combinations.

## Verification scope

| Local check | Result | Evidence and boundaries |
|---|---|---|
| Backend and admin suites | PASS | 1,064 backend and 109 admin tests, zero skipped or failed |
| Admin and storefront lint and production builds | PASS | Both verification commands for each application exited successfully. Storefront font checks matched the locked files |
| Five isolated purchase scenarios | PASS | Five browser tests with desktop and touch-enabled phone contexts, ten confirmed local COD orders |
| Real Builder and resilience scenarios | PASS | Two browser tests covering all new editors and 15 published theme homepages |
| Existing browser regression selection | PASS | Six more tests covering restricted Builder access, isolated preview checkout, account and guest coupon changes, theme publication during checkout, and custom pages |
| Responsive geometry | PASS | 225 samples across homepage, collection, product, cart and checkout. No document overflow or flagged edge violations in the measured elements |
| Gallery evidence | PASS | 60 unique SHA-256 digests, verified dimensions and 60 browser decodes. Theme, page, device, comparison, zoom and Escape controls exercised |
| Accessibility coverage | PARTIAL | Automated homepage checks and selected keyboard interactions. No screen-reader or exhaustive AA audit |
| Real-user Core Web Vitals | BLOCKED | Local browser samples only. No production field telemetry was available |

Each demo was seeded in a fresh test context through the repository’s private MongoDB 7 replica guard. The guarded localhost shop name was reused across isolated runs. A second tenant supplied negative cases. Browser tests used local Chrome and Playwright, the real storefront build, merchant sessions and local API. No live provider was contacted.

**Shopping.** Both widths exercised opening navigation and search, an empty search and a matching query, price sorting, stock filtering, collection and category pages, BDT discount markup, a zero-stock item, variant selection, cart persistence, quantity changes and removal. Tests checked the empty checkout form, focus navigation, the Dhaka delivery quote of ৳80, test OTP, HTTP 201, the confirmation screen, one order per submission and a one-unit decrement on the selected variant. Coupon retirement was tested separately through shared checkout regressions. No live payment or carrier integration was tested.

**Editor.** A signed-in merchant selected each preset, edited a theme-specific field, reset it, edited again, published locally and confirmed the value after reload. The test also counted orders to ensure no editor order was created. A separate authenticated round trip customized A, saved, switched to Minimal General, saved, returned to A and reloaded. Theme settings and typography were compared after restoration. Contract tests cover switching between the new designs and private snapshot isolation.

**Preview.** The ten Builder screenshots use the actual preview frame and content components in a test wrapper with authenticated Builder data. They show the preview canvas. The full dashboard was exercised separately. Browser assertions measure the inner frame at exactly 1440 or 390 CSS pixels. The outer captures are 1516 or 466 pixels wide including the frame. This leaves the editor’s normal desktop default unchanged. Desktop and phone parity checks compare hero text, product links, grid columns and heading font. A separate 768-pixel comparison checks width, heading, links and columns. These comparisons cover structure. Pixel-level parity across every editor state remains unverified.

**Responsive and degraded content.** Widths were 320, 375, 390, 430, 768, 1024, 1440 and 1920, plus landscape at 844 × 390. A second run checked a shared catalog with long English and Bangla text, a large BDT price and missing photography at all eight requested widths. A simulated HTTP 503 exposed a visible catalog error. Withdrawing the featured item removed the purchase bar and left a working alternative. Removing the remaining inventory showed an empty catalog. Atelier was admitted only for the local shop through its internal allowlist, with unavailability asserted before that test.

**Visual review.** The first pass corrected market hero legibility, room anchor positioning and the Neon foreground. The second compared the themes side by side and refined product layouts, footers, filters, cart and checkout treatment. It also fixed a mobile consent prompt that displaced content after hydration and made the specifications strip keyboard reachable. A final review corrected selected-variant contrast for Streetwear and Neon and regenerated the complete evidence set.

## Local performance and accessibility

The figures below come from one initial homepage visit per size with local images, no simulated network or CPU throttling and a production storefront build. PerformanceObserver recorded the last observed largest contentful paint, the sum of layout shifts without recent input and the longest observed event with an interaction ID. The shift sum is a CLS estimate. The event sample does not measure INP. Neither is a field percentile.

| Theme | Desktop LCP ms | Phone LCP ms | Desktop shift | Phone shift | Desktop event ms | Phone event ms |
|---|---:|---:|---:|---:|---:|---:|
| Express Market | 692 | 216 | 0.000778 | 0.000923 | 32 | 56 |
| Nordic Living | 712 | 156 | 0.000188 | 0.000050 | 160 | 16 |
| Brutalist Streetwear | 688 | 160 | 0 | 0 | 56 | 24 |
| Neon Gaming | 604 | 384 | 0 | 0 | 104 | 16 |
| Single Product | 560 | 176 | 0.000081 | 0.000054 | 32 | 64 |

All sampled paints were under 2.5 seconds and all shift sums below 0.1. Maximum event durations ranged from 16 to 160 ms. The 200 ms field INP target remains unverified. These figures cannot predict a merchant’s delivery network, catalog size, consent state or device mix.

Axe-core 4.11.3 ran WCAG 2 A and AA, 2.1 A and AA and 2.2 AA tags on the ten homepages and reported zero violations. Keyboard checks included Escape for navigation and modal dismissal plus checkout focus. These results do not establish full WCAG conformance for all routes or merchant-created palettes.

## Remaining work before a production decision

- **PARTIAL** — Shipping, stock and order checks used the supported test services and COD. A live gateway and real SMS were outside the test boundary. Legacy coverage includes every homepage and targeted shared flows, without ten additional full purchase journeys.
- **PARTIAL** — The interaction design varies most on the homepage and catalog. The search dialog, portions of product details, some loading and error states and checkout form structure still share UI. Nordic uses text options for finishes without photographic swatches. Single Product uses a sequential story with tappable benefits and phone swiping, without a scroll-scrubbed animation. Its media, FAQs and reviews require merchant content. Neon has no full-catalog specification index.
- **PARTIAL** — The Editor tests cover a representative setting for each theme and selected preview properties. Browser coverage is incomplete for combinations of controls, section reordering, dynamic reviews, video and before-and-after assets. The builder screenshots use a measured wrapper. Test storefront support for cross-browser CSS, keyboard order across every page, physical mobile devices, screen readers, long catalog pagination and custom colors before launch.
- **BLOCKED** — Real-user performance percentiles need an authorized deployment and representative traffic. No deployment was made.

## Reproduction

The [progress document](../../docs/premium-storefront-progress.md) records the baseline and workflow. Use an isolated checkout, Node 22, the locked dependencies, the repository verification scripts and local executables for MongoDB, Playwright and Chrome. Run the existing `check.cjs` targets from the repository root. For the browser cases, use `scripts/runIsolatedMongo.cjs --browser` from the backend folder with the test filenames in the verification log. The fixture reads axe-core from `runtime/node_modules/axe-core/axe.min.js` in the isolated root when installed. The captured run used 4.11.3. No runtime dependency was added to either application.

After the successful browser run, `node scripts/verification/premium-gallery.cjs` reads the five JSON files and verifies capture widths, heights, counts and uniqueness before writing an offline gallery. Keep its JPEG and JSON neighbors together with `index.html` when sharing it. The source file list is relative to the repository. The portable gallery omits application source.
