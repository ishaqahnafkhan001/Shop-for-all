# Storefront and Store Builder fixes

This is the follow-up to the [original review](storefront-store-builder-review.md). Each number matches the corresponding finding. All checks used the working tree, including pre-existing local changes.

## What changes for merchants

- If someone updates the live store while a private draft exists, editing pauses. Compare the available copies, then restore one or discard the draft. Restoring an older draft keeps current policies, SEO, search aliases and discount by default. Clear the checkbox to recover those settings from the draft too.
- **Reload published version** reads the current shop and keeps the recovery copies. **Discard** requires confirmation and a successful version check. If another tab has saved changes, reload to review them.
- **Preview** in Version history opens a working draft. **Restore** asks for confirmation and then publishes a new live version. The review includes offer visibility, discount and search aliases.
- **Saved on this device only** means the server has not confirmed the edit. Keep the tab open and choose **Retry save** when the connection returns.

## Findings and evidence

| ID | Change | Regression coverage |
| --- | --- | --- |
| F01 | Older drafts require an explicit choice. A conflicting policy update during recovery restores the prior database document, including empty settings. | [Revision conflicts and rollback](../ecommerce-backend/backend/tests/integration/builder-recovery.integration.test.js) |
| F02 | Reload performs no draft writes. Both Discard buttons use the same version check and clear the corresponding local copy only on success. | [Menu, banner and two editors](../ecommerce-admin/tests/builder-recovery.browser.cjs) |
| F03 | Replacing a logo leaves the draft version intact. Cleanup protects temporary media used by a saved draft and gives Undo time to reuse images. | [Logo replacement and cleanup](../ecommerce-backend/backend/tests/integration/builder-media-recovery.integration.test.js) |
| F04 | Social image IDs use strings. The restore path repairs the known older ID shape and checks ownership. Retained revisions protect their media. | [Current and older image restores](../ecommerce-backend/backend/tests/integration/builder-media-recovery.integration.test.js) |
| F05 | Scheduled campaigns follow their start and end dates. The migration removes old duplicate imports and preserves manually created sections. Open shops refresh at campaign boundaries. | [Migration and publish](../ecommerce-backend/backend/tests/integration/builder-banner-schedule.integration.test.js) and [open storefront](../ecommerce-admin/tests/storefront-banner.browser.cjs) |
| F06 | All ten presets preserve explicit visibility and repeated sections. Review shows affected titles and devices. | [Preset and section-limit tests](../ecommerce-backend/backend/tests/storefront-banner-controls.test.js) |
| F07 | Stable row keys keep navigation, nested and footer inputs mounted during edits. | [Typing, autosave, moving and deleting rows](../ecommerce-admin/tests/builder-workflow.browser.cjs) |
| F08 | The settings panel follows the measured toolbar edge as the page scrolls and alerts appear. | [Close control at 1,440 × 960](../ecommerce-admin/tests/builder-workflow.browser.cjs) |
| F09 | Publish focuses Continue editing, contains Tab and Shift+Tab, and returns focus on Escape. | [Keyboard review](../ecommerce-admin/tests/builder-workflow.browser.cjs) |
| F10 | Manual zoom supports horizontal scrolling to the right edge. Fit remains available and the editor displays the document dimensions. | [75% and 100% zoom](../ecommerce-admin/tests/builder-workflow.browser.cjs) |
| F11 | Hero image controls reflect the layout. Slide actions remain distinct. Banners use the active device's images and focal points. | [Hero and banner controls](../ecommerce-backend/backend/tests/storefront-banner-controls.test.js) and [device changes](../ecommerce-admin/tests/storefront-banner.browser.cjs) |
| F12 | The standard header switches navigation modes at 1,024 CSS pixels. Larger menus keep overflow links accessible. | [Single links, long menus and dropdowns at 390–1,600 px](../ecommerce-admin/tests/storefront-navigation.browser.cjs) |
| F13 | The editor suggests real destinations and blocks known broken paths before publication. Automatic links respect hidden product grids. Both footer layouts show saved links beyond the sixth. | [Destination checks](../ecommerce-admin/tests/store-builder-links.test.mjs) and [both layouts](../ecommerce-backend/backend/tests/storefront-navigation.test.js) |
| F14 | Header search queries the full catalog, cancels obsolete requests and distinguishes request errors from zero results. | [15 products and a failed request](../ecommerce-admin/tests/storefront-navigation.browser.cjs) |
| F15 | Clear all resets search and pagination together. Changing pages moves focus to the catalog heading. | [Reset and page navigation](../ecommerce-admin/tests/storefront-navigation.browser.cjs) |
| F16 | Bootstrap and catalog requests use the same sale prices before filtering, sorting and pagination. | [IDs, order, totals, stock and sale boundaries](../ecommerce-backend/backend/tests/integration/storefront-price-parity.integration.test.js) |
| F17 | The review picker retains eligible reviews when filtering by product title, comment or selected ID. | [Visibility and shop boundaries](../ecommerce-backend/backend/tests/integration/builder-media-recovery.integration.test.js) |
| F18 | Historical preview remains private. Publish shows changed discounts, aliases and section visibility. Warnings stay on screen until dismissed. | [Publish with a simulated cache warning](../ecommerce-admin/tests/builder-publication.browser.cjs) |
| F19 | Failed saves distinguish local recovery from complete failure. Retry and the last confirmed time are visible. Autosave and publish use separate limits. | [Offline and HTTP 429](../ecommerce-admin/tests/builder-workflow.browser.cjs) and [61 saves followed by publication](../ecommerce-backend/backend/tests/integration/builder-recovery.integration.test.js) |

## Verification

**1,318 tests passed.** The totals count each selected test once. Repeat runs and the separate mobile walkthrough are excluded. No selected test was skipped in the passing runs.

| Group | Passed | Scope |
| --- | ---: | --- |
| Backend unit tests | 1,017 | Full backend test command |
| Admin unit tests | 78 | Full admin test command |
| Database and API tests | 206 | 31 builder and scheduled-sale checks, 25 storefront and domain checks, 64 catalog and inventory checks, 86 commerce and checkout checks |
| Chrome browser tests | 17 | 8 builder and domain checks, 2 storefront checks and 7 checkout checks |
| **Total** | **1,318** | |

Both lint commands, the admin Vite build, the Next.js deployment build with Turbopack and the Next.js Webpack build passed. The isolated environment used Node 22.23.5, MongoDB 7.0.14, Chrome and the repository's offline build fixtures. The browser and database runs used disposable shops. No migration command, live publication or deployment was run against an existing store.

A separate 390-pixel Chrome walkthrough checked home, category, collection, product, cart and checkout. Each returned HTTP 200 and remained within 390 CSS pixels. The product appeared in the cart and checkout after Add to cart. The robots and sitemap endpoints returned HTTP 200.

### Repeating the checks

Use a clean copy with the project's dependencies and isolated-test prerequisites. The repository's [verification runner](../scripts/verification/check.cjs) expects a fresh output directory for each build. Run each build in its own clean copy or start with a fresh output directory.

```powershell
node scripts/verification/check.cjs backend
node scripts/verification/check.cjs admin
node scripts/verification/check.cjs lint-admin
node scripts/verification/check.cjs lint-storefront
node scripts/verification/check.cjs build-admin
node scripts/verification/check.cjs build-deployment
```

The [isolated runner](../ecommerce-backend/backend/scripts/runIsolatedMongo.cjs) starts a private MongoDB replica set for each group. Use the deployment build for the storefront browser tests.

```powershell
node ecommerce-backend/backend/scripts/runIsolatedMongo.cjs accepted-pricing.integration.test.js promotion-management.integration.test.js promotion-policy.integration.test.js checkout-agreement.integration.test.js checkout-closure.integration.test.js checkout-recovery.integration.test.js checkout-order-safety.integration.test.js merchant-customer-commerce.integration.test.js checkout-identity.integration.test.js checkout-plan-fences.integration.test.js checkout-reconciliation.integration.test.js
node ecommerce-backend/backend/scripts/runIsolatedMongo.cjs asset-lifecycle.integration.test.js campaign-qualification.integration.test.js catalog-bulk.integration.test.js catalog-capacity.integration.test.js catalog-workspace.integration.test.js inventory-contract.integration.test.js product-editor.integration.test.js product-f06-f11.integration.test.js product-publishing.integration.test.js product-stock-reliability.integration.test.js public-boundaries.integration.test.js
node ecommerce-backend/backend/scripts/runIsolatedMongo.cjs builder-banner-schedule.integration.test.js builder-media-recovery.integration.test.js builder-recovery.integration.test.js builder-draft-media.integration.test.js builder-coordination.integration.test.js store-builder-safety.integration.test.js scheduled-sales-launch.integration.test.js
node ecommerce-backend/backend/scripts/runIsolatedMongo.cjs storefront-price-parity.integration.test.js banner-cache-window.integration.test.js collection-filters.integration.test.js atelier-release-hardening.integration.test.js public-media.integration.test.js custom-domain-access.integration.test.js domain-plan-constraints.integration.test.js
node ecommerce-backend/backend/scripts/runIsolatedMongo.cjs --browser builder-access.browser.cjs builder-history.browser.cjs builder-beginner.browser.cjs store-editor.browser.cjs custom-domain.browser.cjs
node ecommerce-backend/backend/scripts/runIsolatedMongo.cjs --browser builder-workflow.browser.cjs builder-publication.browser.cjs builder-recovery.browser.cjs
node ecommerce-backend/backend/scripts/runIsolatedMongo.cjs --browser storefront-banner.browser.cjs storefront-navigation.browser.cjs
node ecommerce-backend/backend/scripts/runIsolatedMongo.cjs --browser checkout-coupon.browser.cjs keyboard-checkout.browser.cjs checkout-recovery.browser.cjs storage-disabled-checkout.browser.cjs
```

For the additional Webpack build, run `node scripts/verification/check.cjs build-storefront` in a separate fresh copy.

### Limits

- These results cover the two full unit suites and the selected integration and browser suites above. The tests simulated provider failures, DNS verification, HTTP 429 and cache warnings. They do not measure production throughput or real device behavior in Safari or Firefox.
- Sale-dependent pricing currently processes matching product cards before paging. Large shops should be profiled with representative catalog sizes.
- Existing media can be protected while references exist. An image already deleted from its provider would still need to be uploaded again.
