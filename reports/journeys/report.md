# ScaleUp shopping journeys

**25 December 2026 · Local release verification**

All five stores passed the local ordering and fulfillment checks in Chrome, Firefox and WebKit at both requested widths. Publication to a live shop remains outside this work. Production qualification is **PARTIAL** pending environment checks and a physical FORMA print.

[Compare all 16 public themes](index.html) · [224 captures](manifest.json) · [16 grayscale studies](structure.json) · [10 Chrome orders](orders.json) · [30 browser cases](engines.json) · [Test record](verification.txt)

## What changed

The follow-up started with 20 definitions, including hidden Atelier Editorial. **17 remain, of which 16 are selectable.** Modern Fashion, Luxury Jewellery and Minimal Jewellery were removed from the registry, picker, recommendations and preview assets. Their saved configurations remain readable. No store was reassigned. Atelier is still hidden. The full list and design notes are in [Design and engineering](design-and-engineering.md).

| Store | Signature | 390 px COD | 1440 px COD | Merchant | Preview | Switch | Regression | Release decision |
|---|---|---|---|---|---|---|---|---|
| [JORA](jora.json) | PASS · sized look | PASS ৳6,905 | PASS ৳6,905 | PASS | PASS | PASS | PASS | Ready for staging with merchant sizes |
| [PITSTOP](pitstop.json) | PASS · fitment | PASS ৳4,080 | PASS ৳4,080 | PASS | PASS | PASS | PASS | Ready for staging with verified vehicle records |
| [BOXLY](boxly.json) | PASS · two gifts | PASS ৳2,820 | PASS ৳2,820 | PASS | PASS | PASS | PASS | Stage with the merchant’s available capacity |
| [CHAPTER](chapter.json) | PASS · sample and format | PASS ৳680 | PASS ৳680 | PASS | PASS | PASS | PASS | Stage with authorized samples |
| [FORMA](forma.json) | PASS · two designs | PASS ৳2,760 | PASS ৳2,760 | PASS | PASS | PASS | PASS | Hold physical fulfillment for printer sign-off |

Each amount includes ৳80 delivery. Ten cases per browser engine were compared by store and width. For all 30, the quote, shopper receipt, persisted order, variant quantities, stock deductions, merchant summaries and protected tracking agreed. Touch submission was used at 390px and keyboard activation at 1440px. The orders used synthetic identities, isolated shops and simulated OTP delivery. No real payments, messages, shipments, deployments or pushes occurred.

## Verified behavior

- **JORA** retained the chosen saree and bangle size through a swap, removed earrings and a failed availability check. The boutique search and collection pages now surface the occasion and give more room to photography.
- **PITSTOP** applies fitment and assembly filters across the matching catalog before pagination. A separate 16-product test covers page boundaries, SKU lookup, sales, stock and unknown parts. Changing the garage never rewrites a cart item's original vehicle.
- **BOXLY** supports optional delivery windows in Dhaka time. Two transactions competing for the final opening produced one accepted order and one conflict. Cancellation released the place. The test order carried a scheduled box and a standard one. Only the agreed window label is exposed to the verified shopper.
- **CHAPTER** supports authorized text or merchant-approved fixed pages. In a separate PDF test only the chosen second page left the browser. Preview, zoom, publication and withdrawal worked. The public page returned 404 after withdrawal.
- **FORMA** accepts valid local images with an empty browser file type after checking the bytes. Server-side validation and final raster checks remain mandatory. A 1200 × 960 front PNG at 240 dpi matched the archived file hash after a template change. A second merchant was denied access. Two personalized copies of one SKU retained separate files.

## Test record

| Check | Status | Result |
|---|---|---|
| Units | PASS | 1,100 backend and 117 admin. Previous delivery had 1,102 and 115. Coverage changed with the inventory. All 48 historical route snapshots for the retired designs still run. |
| Database | PASS | 499 integration tests in 100 files and 81 model index checks. Includes tenant boundaries, storefront entitlements, replay, price changes, interrupted writes, scheduling, cancellations, older configuration and private assets. |
| Builds | PASS | Both application lint checks, Vite admin production build, Next 16.2.10 webpack and default Turbopack builds, framework TypeScript step and font verification. No separate type-check command in these JavaScript apps. |
| Chrome | PASS | 82 cases across 66 browser files after retests. All 17 active or internal definitions received a storefront smoke test. The internal theme used an allowlisted local tenant. Ordinary carts, coupon recovery, restricted users, empty data and failed search were included. |
| Builder | PASS | All 24 dedicated Builder suites plus advanced preset editing and PDF approval. Local apply, reset, save, publish, reload, preview without purchases and switching through Minimal General were verified. Saved themes retained their own records. |
| Preview | PASS | Actual Builder component canvas measured 390 and 1440 CSS px inside a page 380px wider. Compared hero, typography, links and layout with the storefront. At 768px the fallback fixture compared heading, grid and links. No pixel-equality claim. |
| Responsive | PASS | 225 geometry samples per engine across home, collection, product, cart and checkout. Widths 320, 375, 390, 430, 768, 1024, 1440 and 1920 plus 844 × 390 landscape. No page overflow or tested edge collision. Fixtures exercised Bangla, English, large prices, missing photos and reduced motion. |
| Accessibility | PARTIAL | No axe findings on 60 Chrome shopper states using the selected WCAG A and AA tags. Keyboard, Escape, focus return, zoom, tap reachability and mobile checkout were checked. A separate scan inside the scriptless reader frame timed out. Direct keyboard checks passed. Screen readers and physical phones remain unverified. |
| Gallery | PASS | All 16 visible themes have seven views each at 1440px and 390px, plus a grayscale homepage study. The offline browser test verified 240 distinct images, side-by-side layouts at eight widths, selection, synchronized scrolling, zoom and reload. The order and fulfillment results in this report cover the five stores above. |

All totals exclude repeated passes of the same case. The [run record](verification.txt) identifies the reruns. Browser engine versions were Chrome 159, Firefox 153 and WebKit 26.5 on Windows. Tests were staged across successive local builds. The expanded gallery retains the five Turbopack captures per view and device from this release and adds five premium themes from Turbopack and six classic themes from webpack. The Firefox and WebKit records combine the successful per-theme runs, including targeted retests after fixes.

## Lab performance

Each row displays **390 / 1440**. These are single homepage samples during local browser runs, with local images, concurrent tests and no artificial throttling. Shift is the sum of observed shifts excluding recent input. The last column records the longest early interaction observed, with a dash when none qualified. It cannot establish field INP.

| Store | LCP ms | Shift sum | Resource entries | Decoded JS bytes | Event ms |
|---|---|---|---|---|---|
| JORA | 452 / 1296 | 0.05883 / 0.00010 | 39 / 45 | 940,461 / 940,461 | 16 / 16 |
| PITSTOP | 424 / 844 | 0.00000 / 0.00000 | 38 / 42 | 942,892 / 942,892 | 16 / 16 |
| BOXLY | 544 / 1012 | 0.00018 / 0.00022 | 36 / 44 | 947,614 / 947,614 | 16 / 128 |
| CHAPTER | 284 / 1160 | 0.06280 / 0.00003 | 37 / 37 | 941,706 / 941,706 | – / 16 |
| FORMA | 548 / 1748 | 0.00005 / 0.01520 | 35 / 47 | 958,613 / 958,613 | 24 / – |

The same Modern General fixture used three cold contexts per width on webpack. Numbers show the median before and after this follow-up.

| Width | LCP ms | Shift sum | Resource entries | Decoded JS bytes |
|---|---|---|---|---|
| 390 | 496 → 520 | 0.16304 → 0.00002 | 22 → 22 | 846685 → 852057 |
| 1440 | 444 → 424 | 0.00004 → 0.00004 | 22 → 22 | 846685 → 852057 |

Across the five storefronts the sampled LCP range was 284–1,748 ms. The largest recorded shift sum was 0.06280. The earlier mobile control exceeded 0.1. The consent overlay now leaves the page in place and gives purchase controls room at the bottom. No control sample fetched the print editor. The control loaded 5,372 more decoded JavaScript bytes. Timing varies with machine load. See [previous](control-previous.json), [current](control-current.json) and [Turbopack](control-turbopack.json). Field LCP, CLS and INP are **NOT TESTED**.

## Corrections during verification

Early runs exposed a stale schema inventory, an eager admin import, an outdated hidden-studio fixture, an invalid CSS minifier selector, missing checkout labels, weak contrast and a consent overlay blocking Add. A tracking test had to verify the new public window label while still rejecting private fields. WebKit also exposed missing file types and interrupted background requests during forced navigation. Tests now await the deferred session check and pending requests. Initial timeouts and interrupted browser runs were excluded and the affected scenarios rerun. No known failing local release test remains. Automatic command review blocked deleting a disposable CHAPTER test directory, so local scratch builds and dependencies remain outside the repository. They are excluded from the gallery archive.

## Release gates

1. **Database and storage** require an authorized environment. Preflight and apply the additive `012-storefront-journeys` manifest, verify its receipt, confirm private storage recovery and preserve the file keys. No production migration was performed. Use a schema-compatible rollback build.
2. **Merchant readiness** requires verified fitment and rights to sample material. Confirm the carrier can honor any BOXLY delivery windows before enabling them. Load-test the real catalog size.
3. **Physical fulfillment** remains unverified. Follow the [FORMA print checklist](print-qualification.md) for placement, color, dimensions and output on the actual material. Only transparent sRGB PNG output is supported.
4. **Production qualification** still needs real handset and assistive-technology checks, approved provider testing and field telemetry. The local suite does not validate live messaging, payment or courier services.

[Implementation, APIs and rollback](design-and-engineering.md) · [Reproduce the checks](reproduce.md) · [Changed files](files.txt)
