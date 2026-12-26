# Storefront & Store Builder

**Scaleup | 23 December 2026 | Local review**

> The mobile purchase path worked in the local shop. I recommend holding a wider Store Builder rollout until saved work survives ordinary edits and scheduled offers appear only when intended.

**1,194** existing tests passed · **19** findings to address · **9** high priority

### What should change first

**Protect unpublished work**  
Changing a policy, returning to the editor and changing a font silently replaced a saved hero. The two commands for discarding and reloading work also had surprising effects. See page 3.

**Make media recoverable**  
Replacing a saved logo caused a conflict in a single editing session. Restoring two revisions with uploaded social images failed. See page 4.

**Check every offer before publication**  
An unmigrated test shop displayed an expired campaign and a future one. It displayed the current campaign twice. Several theme presets also changed which offers were visible in the draft. See page 5.

**Keep products discoverable**  
The standard header lost navigation at laptop widths. Its search missed an available item, and two catalog requests disagreed about a discounted product. See pages 8 and 9.

### What is already working

Both apps built and passed lint. The tests covered private saves, publishing, conflict handling, checkout recovery and shopping during a theme change. Keep the shared renderer, version checks and transactional publication.

**Scope**  
This review covers the local working tree, including uncommitted code, based on c722f5b. Tests used synthetic shops and a disposable database. Production exposure and merchant impact have not been measured.

## What the builder controls

> Merchants edit a shop theme in the admin app. The public site and editor share rendering code, but they obtain different data and support different interactions.

### Merchant workspace

**Structure**  
Navbar, hero, movable homepage sections, All Products and footer. The editor supports reordering, duplication, device visibility, section settings and up to five hero slides.

**Design and content**  
Brand logo and icon, color palette, fonts, spacing, product cards, checkout branding, mobile settings, social links and policy copy. SEO and domain workflows have their own publication or verification rules.

**Section registry**  
Ten types are enabled for editing by the registry, subject to plan access. They cover featured products, categories, banners, text, newsletter, reviews, FAQ, trust badges, brand story and promotions. Three other types remain in the registry for rendering or preset use.

**Theme library**  
Nine general presets plus Atelier Editorial, which has a separate availability check. The general presets cover general retail, fashion, jewellery, beauty, electronics and grocery.

### Access and preview

|Plan defaults|Builder access|Important limits|
|---|---|---|
|Beginner|None|The editor stays locked on direct entry.|
|Starter|Limited|Basic layout and branding, with structural restrictions.|
|Growth and Pro|Full|Advanced layout, section ordering and scheduled banners.|

The default plan definitions can differ from a specific store's effective access. The editor offers Home, Product, Cart, Checkout and Policy previews at widths of 320, 390, 768 and 1,180 CSS pixels.

### From edit to shopper

Local recovery and a queued server save follow an edit. Publishing checks the live revision and draft version, then records a new revision. Open storefronts check for updates on focus and every 30 seconds while visible. Checkout is excluded to protect the form.

**Source**  
[ecommerce-admin/src/pages/dashboard/StoreBuilder/storeBuilderConstants.jsx](../ecommerce-admin/src/pages/dashboard/StoreBuilder/storeBuilderConstants.jsx) 13-14, 159-174, 233-281  
[ecommerce-backend/backend/config/subscriptionPlans.js](../ecommerce-backend/backend/config/subscriptionPlans.js) 5-46, 48-219  
[packages/storefront-theme/index.cjs](../packages/storefront-theme/index.cjs), [packages/storefront-theme/prebuilt.cjs](../packages/storefront-theme/prebuilt.cjs) 711-746  
[packages/storefront-renderer/viewports.js](../packages/storefront-renderer/viewports.js) 3-8  
[ecommerce-storefront/src/components/storefront/StorefrontRevisionWatcher.jsx](../ecommerce-storefront/src/components/storefront/StorefrontRevisionWatcher.jsx) 8-32

## Saved work can disappear

> The most consequential failures happened in a single editor. They do not require two merchants to make simultaneous changes.

### F01 · A policy update can erase a private draft

**High priority** · Browser + database

Save a hero titled “Private draft” at revision 0. Update the privacy policy through basic store settings. Reopen the builder at revision 1. The server still holds the draft and marks it stale. The editor offers no recovery choice.

Choose Arial for the heading. The next autosave returned HTTP 200. The database now contained the published title “Shop A Hero” in place of the private text. The editor took the hidden draft's timestamp while initializing from the published theme.

**Fix**  
Require a compare, merge or discard decision before autosave. Check the stored draft's base revision as well as the incoming revision and timestamp. A rejected edit must leave the old draft recoverable.

**Source**  
[ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx](../ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx) 174-185, 224-232, 495-508  
[ecommerce-admin/src/pages/dashboard/StoreBuilder/hooks/useAutosaveRecovery.js](../ecommerce-admin/src/pages/dashboard/StoreBuilder/hooks/useAutosaveRecovery.js) 39-76  
[ecommerce-backend/backend/services/storeBuilder/storeBuilderService.js](../ecommerce-backend/backend/services/storeBuilder/storeBuilderService.js) 249, 262-304  
[ecommerce-backend/backend/controllers/basicStoreSettingsController.js](../ecommerce-backend/backend/controllers/basicStoreSettingsController.js) 87-94

### F02 · Discard keeps a draft and Reload deletes it

**High priority** · Browser + database

After Arial autosaved, I confirmed “Discard all draft changes”. The editor reset, but Arial remained in the database and the recovery banner returned after refresh. With that banner unopened, “Reload published version” sent a successful DELETE without confirmation. The server draft count fell to zero.

**Fix**  
Make Reload read-only. Give Discard a single, explicit scope. Clear both local and server copies only after confirmation and a successful version check. Test the menu and the recovery banner independently.

**Source**  
[ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderHeader.jsx](../ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderHeader.jsx) 103-107  
[ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx](../ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx) 1180-1191, 1210-1249, 1769-1784  
[ecommerce-admin/src/pages/dashboard/StoreBuilder/hooks/draftWriteQueue.js](../ecommerce-admin/src/pages/dashboard/StoreBuilder/hooks/draftWriteQueue.js) 25-39

## Image replacement and rollback

> The revision system works for ordinary theme changes. Two image-specific tests found failures in the lifetime of uploaded files and their saved references.

### F03 · Replacing a logo can invalidate its own draft

**High priority** · API + database

I registered two temporary images in the local database, saved logo A, then followed the editor's sequence for replacing it with B. I substituted a recorder for the remote deletion service.

|Step|Result|Observed state|
|---|---|---|
|Save A|200|The editor received a draft timestamp.|
|Remove A|200|Deletion was requested. The draft still held A's URL.|
|Save B|409|DRAFT_CONFLICT in the same session.|

Removing the asset ID advanced the draft timestamp without returning a fresh version to the write queue. The editor could also undo into an image marked for deletion.

**Fix**  
Save the replacement with the expected version first. Retire unused assets after that write succeeds. Keep images needed by Undo, recovery and retained revisions.

**Source**  
[ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx](../ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx) 1335-1361  
[ecommerce-admin/src/pages/dashboard/StoreBuilder/hooks/useThemeMedia.js](../ecommerce-admin/src/pages/dashboard/StoreBuilder/hooks/useThemeMedia.js) 25-38  
[ecommerce-backend/backend/services/storeBuilder/storeBuilderAssetService.js](../ecommerce-backend/backend/services/storeBuilder/storeBuilderAssetService.js) 155-186  
[ecommerce-backend/backend/models/StoreBuilderDraft.js](../ecommerce-backend/backend/models/StoreBuilderDraft.js) 19

### F04 · Restoring a social image fails even on the latest revision

**High priority** · API + database

Published A and then B with valid shop-owned social images. Both publishes succeeded. Restoring B and then A each returned HTTP 400 with INVALID_SOCIAL_IMAGE. The revision contained an object that Mongoose rejected as an asset ID. The earlier asset was also retired.

The service retains 20 revisions, while replaced assets have a seven-day cleanup window. The cleanup logic checks live references and draft assets, leaving older revision media at risk. Long-term cleanup was assessed in code.

**Fix**  
Store canonical ID strings and handle existing malformed snapshots. Keep referenced files until revisions expire. Prove current and older images restore both before and after a simulated cleanup.

**Source**  
[ecommerce-backend/backend/services/storeBuilder/storeBuilderService.js](../ecommerce-backend/backend/services/storeBuilder/storeBuilderService.js) 42, 316-330, 368-377, 570-578, 623-636  
[ecommerce-backend/backend/services/storeBuilder/storeBuilderAssetService.js](../ecommerce-backend/backend/services/storeBuilder/storeBuilderAssetService.js) 8-9, 48-86, 121-131, 189-244

## When a hidden offer returns

### F05 · Campaign dates are lost during banner migration

**High priority** · Browser + database

On a full-access shop with bannerSectionsV1 set to false, I created one active, one expired and one future banner. The scheduled list correctly contained one entry. The theme also imported all three as enabled sections. Chrome showed the active title twice and each out-of-window title once.

The migration uses isActive without consulting start or end dates. Publishing can preserve the copied sections. This can put a future launch or outdated offer in front of customers.

**Fix**  
Keep scheduled banners in one time-aware rendering path. Reconcile existing imported sections by source ID. Assert the final visible count before, during and after each campaign, including after a publish.

**Source**  
[ecommerce-backend/backend/services/themeSectionService.js](../ecommerce-backend/backend/services/themeSectionService.js) 60-85, 94-128  
[ecommerce-backend/backend/services/storeBuilder/effectiveThemeService.js](../ecommerce-backend/backend/services/storeBuilder/effectiveThemeService.js) 9-11  
[ecommerce-backend/backend/controllers/storeController.js](../ecommerce-backend/backend/controllers/storeController.js) 252-262, 379-387  
[ecommerce-storefront/src/app/[subdomain]/StorefrontHomeClient.jsx](../ecommerce-storefront/src/app/%5Bsubdomain%5D/StorefrontHomeClient.jsx) 393-406

### F06 · Presets can switch which offer is visible

**High priority** · Theme function

A full-access fixture had a hidden old promo first, a visible current promo second and a hidden old banner. Five of ten preset definitions changed visibility in that example. Applying a preset changes the draft. Shoppers see the result only after publication.

|Presets tested|Observed result|
|---|---|
|Modern General, Modern Electronics, Fresh Grocery|The old promotion replaced the current one.|
|Modern Fashion, Soft Beauty|The hidden banner became visible.|
|Remaining five definitions|These three visibility flags were preserved.|

**Fix**  
Preserve explicit visibility and repeated blocks by ID. Show titles and before/after visibility in the publish review. Require a decision before reactivating previously hidden offers.

**Source**  
[packages/storefront-theme/prebuilt.cjs](../packages/storefront-theme/prebuilt.cjs) 594-651  
[packages/storefront-theme/index.cjs](../packages/storefront-theme/index.cjs) 1118-1129  
[ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx](../ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx) 279-282, 304-317

## Typing, panels and accessibility

### F07 · Editing a link stops after one letter

**Medium priority** · Browser

I selected the label and typed “Journal” one key at a time. Both Navbar and Footer stored just “J” and focus left the field. The React row key includes the label, so the first edit replaces the input. Nested links use the same pattern.

**Fix**  
Assign a stable ID to each row and preserve it when reordering. Test typing, pasting, deletion, nested links and keyboard focus across autosaves.

**Source**  
[ecommerce-admin/src/pages/dashboard/StoreBuilder/editors/NavigationEditor.jsx](../ecommerce-admin/src/pages/dashboard/StoreBuilder/editors/NavigationEditor.jsx) 46-69  
[ecommerce-admin/src/pages/dashboard/StoreBuilder/editors/FooterEditor.jsx](../ecommerce-admin/src/pages/dashboard/StoreBuilder/editors/FooterEditor.jsx) 29-43

### F08 · The toolbar can cover the settings panel

**Medium priority** · Browser

At 1,440 x 960 with the verification notice present, the sticky toolbar covered the fixed inspector header. After editing the navigation label, a click on Close settings panel timed out because the toolbar intercepted it. This depended on scroll position. The control worked in a different scroll state.

**Fix**  
Anchor the inspector below the measured bottom of the toolbar or use a common grid. Check the close button at the top of the page, after scrolling and with status banners visible.

**Source**  
[ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderEditorPanel.jsx](../ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderEditorPanel.jsx) 13-53  
[ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderHeader.jsx](../ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderHeader.jsx) 78-97  
[ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx](../ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx) 1803-1805

### F09 · Publish confirmation leaves focus behind

**Medium priority** · Browser

With the publish dialog open, focus stayed on the original Publish button outside the dialog. Escape left it open. Keyboard users can lose track of which control they are about to activate.

**Fix**  
Reuse the drawer's focus management. Focus Continue editing, contain Tab and Shift+Tab, allow Escape when idle and return focus after closing.

**Source**  
[ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx](../ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx) 1908-1939  
[ecommerce-admin/src/pages/dashboard/StoreBuilder/shell/BuilderDrawer.jsx](../ecommerce-admin/src/pages/dashboard/StoreBuilder/shell/BuilderDrawer.jsx) 12-55

## What the preview can prove

### F10 · Manual zoom clips the desktop preview

**Medium priority** · Browser

At 1,440 px with settings open, the preview window measured 416 px. Fit scaled the whole document to that width. At 75% the contents measured 885 px and at 100% they measured 1,180 px. Horizontal overflow was hidden in both modes.

**Fix**  
Provide a full-screen preview or horizontal panning, preserve Fit and expose the effective viewport size. Verify that the rightmost controls remain reachable.

**Source**  
[ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPreviewPanel.jsx](../ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPreviewPanel.jsx) 61-74  
[ecommerce-admin/src/pages/dashboard/StoreBuilder/StorefrontPreviewFrame.jsx](../ecommerce-admin/src/pages/dashboard/StoreBuilder/StorefrontPreviewFrame.jsx) 12-18, 36-44  
[packages/storefront-renderer/viewports.js](../packages/storefront-renderer/viewports.js) 3-8

### F11 · Some hero and banner controls have no effect

**Medium priority** · Renderer

With imagery present, switching Compact to Tall and overlay 0 to 80 produced identical markup for Split, Minimal and Editorial heroes. Centered and Full Bleed responded, but kept a gradient at zero. Two slides differing only in button text and links collapsed into one.

With one desktop banner image and three mobile images, the renderer emitted no Next button. A three-by-three control case did. The image controls use the desktop count whenever desktop images exist.

**Fix**  
Offer only applicable hero controls, explain the readability gradient, preserve distinct slide actions and calculate carousel length for the active device.

**Source**  
[ecommerce-admin/src/pages/dashboard/StoreBuilder/editors/HeroEditor.jsx](../ecommerce-admin/src/pages/dashboard/StoreBuilder/editors/HeroEditor.jsx) 38-49  
[packages/storefront-renderer/reference/StorefrontHero.jsx](../packages/storefront-renderer/reference/StorefrontHero.jsx) 183-207, 220-256, 326-329  
[packages/storefront-renderer/reference/referenceCore.jsx](../packages/storefront-renderer/reference/referenceCore.jsx) 173-186  
[packages/storefront-renderer/reference/StorefrontSectionVariants.jsx](../packages/storefront-renderer/reference/StorefrontSectionVariants.jsx) 341-352

### Preview boundaries

The preview disables navigation and uses the first product, sample cart items, example checkout state and the refund policy. It does not reproduce the full live campaign layer. Label sample data and offer a choice of product and policy.

**Source**  
[ecommerce-admin/src/pages/dashboard/StoreBuilder/StorefrontPreview.jsx](../ecommerce-admin/src/pages/dashboard/StoreBuilder/StorefrontPreview.jsx) 23-29, 96-130  
[ecommerce-admin/src/pages/dashboard/StoreBuilder/PreviewCommercePages.jsx](../ecommerce-admin/src/pages/dashboard/StoreBuilder/PreviewCommercePages.jsx) 13-51

## The missing menu at laptop widths

### F12 · The standard header loses both ways to navigate

**High priority** · Browser

I added a Shipping info link to the test shop. The mobile menu disappeared at 1,024 px, while the desktop link only appeared at 1,280 px. The builder's 1,180 px desktop preset falls in this gap. The issue applies to the standard header. Other layouts use different arrangements.

|Widths tested in CSS pixels|Menu button|Merchant link|
|---|---|---|
|390, 768, 1,023|Visible|Collapsed|
|1,024, 1,180, 1,279|Hidden|Hidden|
|1,280, 1,440|Hidden|Visible|

**Fix**  
Give both navigation modes the same switch point. Test a single link, a long menu and a dropdown on either side of both breakpoints. Change the preview width only after fixing the actual header.

**Source**  
[packages/storefront-renderer/reference/StorefrontHeader.jsx](../packages/storefront-renderer/reference/StorefrontHeader.jsx) 272-288, 311-318, 333-340  
[packages/storefront-renderer/viewports.js](../packages/storefront-renderer/viewports.js) 3-8

### F13 · Suggested links can lead nowhere

**Medium priority** · Browser + renderer

The builder suggests /products, /collection and /policy/refund as input examples. Each returned 404 in the test shop. The real destinations include /#products when the grid is enabled, /collections/launch-picks for the test collection and /policies/refund.

When All Products was hidden, rendered featured and bottom navigation links still targeted the missing products anchor. In both tested footer presentations, six custom support links appeared and the seventh was omitted.

**Fix**  
Offer route and section pickers, verify targets on publish and display the effective footer limit. A hidden grid should remove automatic links to it or provide a working alternative.

**Source**  
[ecommerce-admin/src/pages/dashboard/StoreBuilder/editors/NavigationEditor.jsx](../ecommerce-admin/src/pages/dashboard/StoreBuilder/editors/NavigationEditor.jsx) 56-69  
[ecommerce-admin/src/pages/dashboard/StoreBuilder/editors/FooterEditor.jsx](../ecommerce-admin/src/pages/dashboard/StoreBuilder/editors/FooterEditor.jsx) 29-43  
[packages/storefront-renderer/reference/StorefrontAllProducts.jsx](../packages/storefront-renderer/reference/StorefrontAllProducts.jsx) 142, 207  
[packages/storefront-renderer/reference/StorefrontSectionRenderer.jsx](../packages/storefront-renderer/reference/StorefrontSectionRenderer.jsx) 90  
[packages/storefront-renderer/reference/StorefrontFooter.jsx](../packages/storefront-renderer/reference/StorefrontFooter.jsx) 81-86, 111-115, 132, 221

## Search and price filters disagree

### F14 · The header searches only twelve products

**High priority** · Browser

In a 15-product shop, I searched for “Shop A Product” in both controls. The header fetched the newest 12 items and filtered them in the browser. It reported no matches. The catalog queried the server and showed the exact product.

**Fix**  
Send the query to the same catalog service, debounce typing, ignore late responses and distinguish failed requests from zero matches. Test an item beyond the initial 12.

**Source**  
[ecommerce-storefront/src/components/storefront/Navbar.jsx](../ecommerce-storefront/src/components/storefront/Navbar.jsx) 31-46  
[ecommerce-storefront/src/components/search/SearchModal.jsx](../ecommerce-storefront/src/components/search/SearchModal.jsx) 28-40, 134-140

### F15 · Clear all retains the search term

**Medium priority** · Browser + code

After the catalog found one item, Clear all left the query in the search input. The search chip's own remove action exists. The general reset clears other filters only. Separately, pagination scrolls to 520 px even when a merchant places the grid far below that position.

**Fix**  
Reset the input, debounced query and page together. Scroll to the grid's actual location after a page change and restore keyboard focus to its heading.

**Source**  
[ecommerce-storefront/src/app/[subdomain]/StorefrontHomeClient.jsx](../ecommerce-storefront/src/app/%5Bsubdomain%5D/StorefrontHomeClient.jsx) 264-272, 386  
[packages/storefront-renderer/reference/StorefrontAllProducts.jsx](../packages/storefront-renderer/reference/StorefrontAllProducts.jsx) 183-192, 242-258

### F16 · A sale item vanishes under an identical price cap

**High priority** · API + database

A 1,200 BDT product had a 50% sale price of 600 BDT. Both requests used a maximum of 800 BDT. The products endpoint returned it. The bootstrap endpoint returned zero items. The latter filters and paginates before applying the sale.

The browser uses the products endpoint for filter edits and bootstrap for forced refreshes. This affects discovery. The check did not show an incorrect checkout charge.

**Fix**  
Use identical effective-price filtering, sorting and pagination in both endpoints. Compare returned IDs, totals and order before and after a sale boundary.

**Source**  
[ecommerce-backend/backend/controllers/storeController.js](../ecommerce-backend/backend/controllers/storeController.js) 230-243, 263-270, 316  
[ecommerce-backend/backend/controllers/productController.js](../ecommerce-backend/backend/controllers/productController.js) 485-518  
[ecommerce-storefront/src/hooks/useShopData.js](../ecommerce-storefront/src/hooks/useShopData.js) 87-103, 125-149

## What worked on a phone

> At a 390 px viewport I opened the home, category, collection and product pages, added a variant to the cart and opened checkout. All six pages returned HTTP 200, showed the product and fit the viewport.

### Purchase continuity

The cart retained one item and its 1,200 BDT subtotal. Checkout showed the item and waited for delivery information. Separate automated tests exercised synthetic order placement, guest and account coupons, a lost acknowledgement, unavailable browser storage and consent after a price change.

A guest checkout retained its address and coupon through a theme publication. This is worth keeping as a release test. No real order, payment or customer communication was involved.

### Search visibility and account pages

Home, category, collection and product pages each had one canonical link and two structured-data scripts. The shop's robots.txt and sitemap.xml returned 200 with the expected content types. These checks establish presence only. They do not verify indexing or rich-result eligibility.

The refund policy, order tracking and signed-out account pages also loaded. Refund content editing, a full signed-in customer journey and receipt delivery were outside this browser pass.

**Source**  
[ecommerce-storefront/src/app/[subdomain]/page.jsx](../ecommerce-storefront/src/app/%5Bsubdomain%5D/page.jsx) 51-88  
[ecommerce-storefront/src/app/[subdomain]/products/[id]/page.jsx](../ecommerce-storefront/src/app/%5Bsubdomain%5D/products/%5Bid%5D/page.jsx) 51-98  
[ecommerce-storefront/src/components/storefront/StorefrontRevisionWatcher.jsx](../ecommerce-storefront/src/components/storefront/StorefrontRevisionWatcher.jsx) 8-32  
ecommerce-admin/tests/checkout-coupon.browser.cjs, checkout-recovery.browser.cjs, storage-disabled-checkout.browser.cjs

## Review selection and publication

### F17 · Search drops valid product reviews

**Medium priority** · API + database

I created one visible five-star review linked to an existing product. The initial builder response included it. Searching by unique comment text and requesting its ID both returned HTTP 200 with zero rows.

The lookup scopes products to the shop, then keeps only the title and ID. A later filter requires the discarded shop ID. The picker also lacks the visibility and deletion criteria used for the initial data.

**Fix**  
Keep the scoped lookup and remove the contradictory test, or retain the field it needs. Share eligibility rules across the picker, preview and public site. Test selected IDs, hidden reviews and missing products.

**Source**  
[ecommerce-backend/backend/controllers/storeBuilderController.js](../ecommerce-backend/backend/controllers/storeBuilderController.js) 440-491  
[ecommerce-backend/backend/services/storeBuilder/storeBuilderService.js](../ecommerce-backend/backend/services/storeBuilder/storeBuilderService.js) 202-204  
[ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx](../ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx) 412-445

### F18 · Publication can omit material changes from the summary

**Medium priority** · Code review

Opening a historical revision can bring back an older discount and search aliases. The publish dialog compares only the theme. The request also sends the discount and aliases. The success path does not display returned publication warnings.

**Fix**  
Show exact before and after values, newly visible sections and cache warnings. Make the distinction between previewing a revision as a draft and publishing it immediately explicit.

**Source**  
[ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx](../ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx) 279-282, 1270-1300, 1457-1504, 1923-1932  
[ecommerce-backend/backend/controllers/storeBuilderController.js](../ecommerce-backend/backend/controllers/storeBuilderController.js) 219-249

### F19 · Local-only saves look like ordinary edits

**Medium priority** · Code review

After a failed server save, the recovery hook can report local-only. The header lacks a specific message for this state. Autosave waits 1.4 seconds and shares a 60-write, five-minute allowance with several other actions. A sustained editor may reach it. No load test established how often this happens.

**Fix**  
Display “Saved on this device only” with retry and last server save time. Give publishing capacity independent of autosave. Test offline editing and a simulated rate-limit response.

**Source**  
[ecommerce-admin/src/pages/dashboard/StoreBuilder/hooks/useAutosaveRecovery.js](../ecommerce-admin/src/pages/dashboard/StoreBuilder/hooks/useAutosaveRecovery.js) 52-76  
[ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderHeader.jsx](../ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderHeader.jsx) 5-15  
[ecommerce-backend/backend/routes/storeBuilderRoutes.js](../ecommerce-backend/backend/routes/storeBuilderRoutes.js) 35-41, 93-117, 142-213

## Coverage gaps and operating cost

> These observations guide the next engineering pass. They are separate from the 19 numbered findings and include scenarios that still need direct testing.

### Reduce repeated loading

A single local shop with a draft produced 53,138 characters of serialized JSON for the full builder response. Its bootstrap object alone used 27,418. The endpoint also sends much of the same shop, product, review and history data in the legacy data field. These are uncompressed character counts, not network or latency measurements.

The editor requests the SEO bootstrap on window focus to check freshness. That path collects much more than a revision. Add a small version response, measure with a realistic catalog and keep the legacy shape only for clients still using it.

**Source**  
[ecommerce-backend/backend/controllers/storeBuilderController.js](../ecommerce-backend/backend/controllers/storeBuilderController.js) 135-150  
[ecommerce-backend/backend/services/storeBuilder/storeBuilderSeoService.js](../ecommerce-backend/backend/services/storeBuilder/storeBuilderSeoService.js) 91-95  
[ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx](../ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx) 191-222  
[ecommerce-admin/src/pages/dashboard/StoreBuilder/hooks/useStoreBuilderBootstrap.js](../ecommerce-admin/src/pages/dashboard/StoreBuilder/hooks/useStoreBuilderBootstrap.js) 10-32

### Three scenarios to add to the test plan

**Reorder during upload**  
The banner upload captures the starting section index and image array. Delay the response, reorder the section, then delete an existing image. Verify the result merges into the correct section by stable ID and respects the deletion.

**History beyond ten entries**  
The server retains 20 revisions. Initial load and the editor's update path expose the newest ten. Test access to revision 11 and add pagination if older retained versions should be selectable.

**Real product previews**  
The initial product projection omits description and variant SKU. Builder reviews start with five-star entries. Compare SKU, description, related products and review counts against a public product with mixed ratings.

**Source**  
[ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx](../ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx) 805-825, 1397-1432, 1487-1489  
[ecommerce-backend/backend/services/storeBuilder/storeBuilderService.js](../ecommerce-backend/backend/services/storeBuilder/storeBuilderService.js) 42, 50, 188-207  
[ecommerce-backend/backend/controllers/storeBuilderController.js](../ecommerce-backend/backend/controllers/storeBuilderController.js) 655-668  
[ecommerce-admin/src/pages/dashboard/StoreBuilder/PreviewCommercePages.jsx](../ecommerce-admin/src/pages/dashboard/StoreBuilder/PreviewCommercePages.jsx) 20-30

### What still needs a deployed environment

Measure image delivery and load times with real assets, network throttling and production caches. Check Safari and Firefox, real touch devices, live domain propagation and external provider failures in a safe staging shop. No production traffic, customer data or credentials were used here.

## A practical release checklist

### Recommended sequence

**1   Protect drafts and images**  
Admin and backend teams should address 01-04 together. Repeat the policy change, discard, reload and two-logo sequence. Restore both social images after cleanup. No draft should be lost, resurrected or rejected unexpectedly.

**2   Control campaign visibility**  
Fix 05-06 before enabling further campaigns. Use a test clock to check future, current and expired banners in both data sources and the final page. Run all presets against hidden and repeated content.

**3   Fix product discovery**  
Prioritize 12, 14 and 16. Keep a navigation path at every width. Compare header and catalog results in a shop with more than twelve products. Require matching sale filters and totals after refresh.

**4   Finish editor quality**  
Cover 07-11, 13, 15 and 17-19. Type full labels, reach inspector controls, dismiss dialogs by keyboard, pan the preview, verify links, check reviews and simulate failed saves before another rollout.

### Checks run on 23 December 2026

|Existing test group|Passed|Scope|
|---|---|---|
|Backend unit|1,009|Full backend unit command|
|Admin unit|73|Full admin unit command|
|Integration|100|15 selected files, including builder, sales and checkout|
|Chrome browser|12|9 selected files, including builder and checkout|
|Total|1,194|Zero failed or skipped in these suites|

The two lint commands, Vite build and Next.js 16.2.10 Turbopack build passed with Node 22.23.5. Browser and API checks used isolated MongoDB 7.0.14. Extra diagnostic scenarios are excluded from the totals. One custom browser run timed out on the covered Close control in 08. Label checks continued at 1,600 px.

### Reading the evidence

High means a risk of lost work, unintended offers, broken rollback or blocked discovery. Medium covers narrower editing, accessibility or consistency problems. Browser, API and renderer evidence describes local observations. Code review indicates a risk inferred from the implementation.

## Verification record

The snapshot included local modifications and untracked source files. I ran the project commands in a separate copy with installed dependencies, local package links, empty build directories and no local dotenv files. Commands below assume the same isolated setup with Node 22, the project loopback runner, Chrome, Playwright and MongoDB 7 configured.

~~~powershell
node scripts/verification/check.cjs admin
node scripts/verification/check.cjs backend
node scripts/verification/check.cjs lint-admin
node scripts/verification/check.cjs lint-storefront
node scripts/verification/check.cjs build-admin
node scripts/verification/check.cjs build-deployment
node ecommerce-backend/backend/scripts/runIsolatedMongo.cjs builder-coordination.integration.test.js builder-draft-media.integration.test.js store-builder-safety.integration.test.js custom-domain-access.integration.test.js domain-plan-constraints.integration.test.js
node ecommerce-backend/backend/scripts/runIsolatedMongo.cjs accepted-pricing.integration.test.js banner-cache-window.integration.test.js scheduled-sales-launch.integration.test.js promotion-management.integration.test.js promotion-policy.integration.test.js checkout-agreement.integration.test.js checkout-closure.integration.test.js checkout-recovery.integration.test.js checkout-order-safety.integration.test.js merchant-customer-commerce.integration.test.js
node ecommerce-backend/backend/scripts/runIsolatedMongo.cjs --browser store-editor.browser.cjs builder-history.browser.cjs builder-access.browser.cjs builder-beginner.browser.cjs custom-domain.browser.cjs checkout-coupon.browser.cjs keyboard-checkout.browser.cjs checkout-recovery.browser.cjs storage-disabled-checkout.browser.cjs
~~~

The temporary diagnostic probes and screenshots used new test shops. The commands above cover the existing regression tests. The numbered findings document separate manual or programmatic reproductions. The PDF includes selected screenshots.

### Browser cases that passed

- EA-17 builder rejects changed actors and recovers a draft across interrupted navigation
- Beginner direct editor navigation and reload keep the Store Builder locked with no saved changes
- EA-17 FE-09 FE-27 FE-28 FE-29 visual reset, immediate history, two editors and interrupted publication
- FE-02 account checkout restores delivery charges when a coupon is retired after review
- FE-02 guest checkout restores delivery charges when a coupon is retired after review
- R13 guest checkout retains address and coupon through theme publication and confirms one order
- guest checkout recovers a lost acknowledgement after reload, despite storage failure, without a second purchase
- a changed checkout price needs fresh consent before one exact COD commitment
- a provisioned owner can save and verify a custom hostname with simulated DNS, but restricted staff cannot see it
- FE-08 search and checkout own keyboard focus across mobile, tablet and desktop
- checkout without Web Storage recovers a lost order, re-verifies expired guest proof and supports signed-in buyers
- Starter Store Builder autosaves typography privately and publishes one revision without adding sections
