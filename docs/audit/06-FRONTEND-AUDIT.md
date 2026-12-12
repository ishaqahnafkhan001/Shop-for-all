# Frontend, store builder and synchronization

**Block the checkout and publishing workflows pending regression tests.** The most immediate buyer risk is an implicit variant choice. The most damaging editor risk is losing a saved draft when another editor publishes. The deeper [frontend walkthrough](frontend-review.md) distinguishes intentional preview adaptations from mismatches and describes the relevant component, hook and request paths.

## Rendering and data flow

| Step | Administration | Public storefront | What to verify |
|---|---|---|---|
| Settings | Vite builder edits local and remote draft snapshots. Essential branding, SEO and policy edits have separate actions. | Next tenant layout reads published settings and the homepage checks the expected revision. | Live revision and draft timestamps represent different concurrency controls (EA-17, FE-25, FE-27). |
| Defaults | Shared theme package exports CommonJS and ESM normalization, capabilities, presets and composition. | Server plan projection can hide unavailable features. Renderer consumes normalized inputs, presentation wrappers and product data. | Both use the common schema. Sparse historical themes, custom fonts, color tokens and layout fallbacks must be compared at equal plan and revision. |
| Preview | Preview adapts viewports, controls, sample products and draft-only state in the admin application. | Public bootstrap queries active products, scheduled banners, collections and reviews. Client interactions use actual navigation and storage. | FE-07–11, FE-28–32 show different data or actions even with common components. No pixel-parity conclusion is supported. |
| Save and publish | Draft saves have a timestamp token. Publish and restore use the live revision and expected shop. | Store service validates ownership, stores revisions and promotes assets. Full publish cleanup is shop-wide. The watcher observes published revision. | Compare two tabs, overlapping settings writers, stale errors and interrupted cleanup. Assert exact revision IDs and explicit warnings. |
| Cache | Editor state and local recovery data differ from server draft state. | Server helper can bypass cache for fresh/custom hosts. Backend bootstrap cache uses revision, shop, access and filters. | A changed stock balance or branding field need not advance the same version. Test immediate reload and open-tab convergence (CO-40, FE-27). |

## Functional gates

- A cart, checkout and order detail must use the same variant, quantity, signed quote, discount, address, supported payment option and server-confirmed receipt. Exercise stale catalog, storage denial and post-commit response loss. Preserve a completed order even if browser cleanup fails.
- Never show successful deletion, reset or refresh from a failed or zero-change response. Check FE-12–17, FE-21 and FE-25–26 with delayed, conflicting and out-of-order responses. Separate empty, unauthorized, offline and missing states.
- Confirm responsive layout, keyboard navigation, screen-reader labels, focus restoration and error announcements across all themes. Replay hydration with a dismissed popup. Check search coverage, metadata, updated slugs and image fallback. No browser, device or accessibility-engine measurements were made.
- Test session restore while login or navigation is pending (EA-38), expired CSRF after a long edit (EA-29), multi-merchant selection (EA-06) and redundant root providers (EA-34). The HTML client layer remains separate from authorization enforcement.

## Frontend findings

| ID | Priority | Module | Observed or predicted effect | When |
|---|---|---|---|---|
| [EA-06](02-MASTER-ISSUE-REGISTER.md#ea-06) | P2 | Dashboard access | Repeating the dashboard form repeats the conflict. | Later |
| [EA-17](02-MASTER-ISSUE-REGISTER.md#ea-17) | P1 | Store builder | An earlier tab can publish against an unchanged live revision after another editor saves. Cleanup targets the newer draft. | Before launch |
| [EA-29](02-MASTER-ISSUE-REGISTER.md#ea-29) | P2 | Frontend sessions | The first write using an expired or replaced pair rejects and the next can refresh. | Later |
| [EA-34](02-MASTER-ISSUE-REGISTER.md#ea-34) | P3 | Frontend sessions | The outer provider reads and writes an undefined-suffix key. The inner provider protects normal tenant consumers. | Later |
| [EA-38](02-MASTER-ISSUE-REGISTER.md#ea-38) | P2 | Frontend sessions | An earlier delayed check can clear a newer login. Network errors are displayed as guest state. | Later |
| [FE-01](02-MASTER-ISSUE-REGISTER.md#fe-01) | P1 | Storefront cart | A color or size can be chosen implicitly, with no option label in checkout. The first active option may even have zero stock. | Before launch |
| [FE-02](02-MASTER-ISSUE-REGISTER.md#fe-02) | P1 | Storefront checkout | Deleting an applied code leaves the discount in place and still submits that code. Changed quantities retain the old amount. Unapplied text can also be submitted. | Before launch |
| [FE-03](02-MASTER-ISSUE-REGISTER.md#fe-03) | P1 | Storefront checkout | A stored variant ID can continue through the UI with old pricing after the product disappears, a refresh fails or quantity exceeds stock. | Before launch |
| [FE-04](02-MASTER-ISSUE-REGISTER.md#fe-04) | P2 | Storefront discovery | The modal can report No products found for existing items, while loading or after fetch failure. | Later |
| [FE-05](02-MASTER-ISSUE-REGISTER.md#fe-05) | P2 | Storefront routing | Even when currentSlug is returned, the redirect exception is caught and the missing category branch runs. | Later |
| [FE-06](02-MASTER-ISSUE-REGISTER.md#fe-06) | P2 | Storefront discovery | A temporary product-list failure can produce notFound or strand a shopper without the controls needed to clear a filter. | Later |
| [FE-07](02-MASTER-ISSUE-REGISTER.md#fe-07) | P2 | Storefront rendering | A returning visitor with an existing dismissal can receive popup markup that the client omits. Actual hydration recovery has not been observed. | Later |
| [FE-08](02-MASTER-ISSUE-REGISTER.md#fe-08) | P2 | Storefront accessibility | Other presets render quantity icons without explicit accessible names and lack the shared modal keyboard boundary. | Before launch |
| [FE-09](02-MASTER-ISSUE-REGISTER.md#fe-09) | P2 | Store Builder | An entry created in this session targets an invalid identifier. Reopening the builder refreshes the list from storage. | Before launch |
| [FE-10](02-MASTER-ISSUE-REGISTER.md#fe-10) | P2 | Store Builder | A same-revision snapshot different from the published state can immediately trigger another prompt, even after a successful discard. | Later |
| [FE-11](02-MASTER-ISSUE-REGISTER.md#fe-11) | P2 | Store Builder | The shared theme can match while the actual page includes extra vertical content and an overlay absent from the preview. | Later |
| [FE-12](02-MASTER-ISSUE-REGISTER.md#fe-12) | P1 | Merchant orders | A rejected status change followed by a failed refresh leaves the optimistic value visible, potentially as a disabled Delivered row. | Before launch |
| [FE-13](02-MASTER-ISSUE-REGISTER.md#fe-13) | P2 | Merchant returns | When another operator advances the return before deletion, the status predicate no longer matches and the toast still claims deletion. | Before launch |
| [FE-14](02-MASTER-ISSUE-REGISTER.md#fe-14) | P2 | Merchant shipping | A slow earlier response can replace newer options or a late rejection can erase them. | Later |
| [FE-15](02-MASTER-ISSUE-REGISTER.md#fe-15) | P2 | Homepage SEO | A timeout with an existing bootstrap produces a positive toast and clears the warning while preserving an old revision. A rejected discard offers no local recovery message. | Later |
| [FE-16](02-MASTER-ISSUE-REGISTER.md#fe-16) | P2 | Homepage SEO | Entering a space after the first word or a comma after the first topic removes that character. Pasting a finished list can still work. | Later |
| [FE-17](02-MASTER-ISSUE-REGISTER.md#fe-17) | P2 | Customer account | A shopper with a real order sees a prompt to start shopping when retrieval fails. | Later |
| [FE-18](02-MASTER-ISSUE-REGISTER.md#fe-18) | P2 | Customer account | For a subtotal of 100, discount of 20 and shipping of 10, the visible lines show 100 and 10 with a total of 90. A zero subtotal with shipping falls back to the total. | Later |
| [FE-19](02-MASTER-ISSUE-REGISTER.md#fe-19) | P2 | Order tracking | A shopper remains in Verify and track until an input edit or page reload resets the state. | Later |
| [FE-20](02-MASTER-ISSUE-REGISTER.md#fe-20) | P3 | Return media | Unrelated form edits allocate more references to the same files until document teardown. Memory growth was not measured. | Later |
| [FE-21](02-MASTER-ISSUE-REGISTER.md#fe-21) | P2 | Merchant request queue | For 21 outstanding requests of the same type, the oldest one is absent from every list query with those filters. | Before launch |
| [FE-22](02-MASTER-ISSUE-REGISTER.md#fe-22) | P2 | Store settings | Selecting the switches does not change the payment choices at checkout. Merchant subscription billing is a separate workflow. | Before launch |
| [FE-23](02-MASTER-ISSUE-REGISTER.md#fe-23) | P2 | Storefront checkout | Signed-in shoppers must type an address that does not determine receipt delivery. | Later |
| [FE-24](02-MASTER-ISSUE-REGISTER.md#fe-24) | P1 | Storefront checkout | If storage fails during cleanup the shopper can see a confirmation and an error with the cart still populated. Earlier storage exceptions can break loading. | Before launch |
| [FE-25](02-MASTER-ISSUE-REGISTER.md#fe-25) | P2 | Merchant forms | Typing a newer title or brand description while saving can leave only the older submitted value visible after the success notification. Product editing also navigates away after saving the earlier values. | Later |
| [FE-26](02-MASTER-ISSUE-REGISTER.md#fe-26) | P2 | Platform dashboard | An ordinary network or server failure can leave the operator with no visible explanation and a rejected event-handler promise. | Later |
| [FE-27](02-MASTER-ISSUE-REGISTER.md#fe-27) | P1 | Storefront synchronization | A basic policy update can go unnoticed by the revision poll. A subsequent full builder publish from an older snapshot can restore earlier text without meeting the revision conflict condition. A fresh page can see changed settings. | Before launch |
| [FE-28](02-MASTER-ISSUE-REGISTER.md#fe-28) | P1 | Store Builder | A previously customized homepage title and search metadata are replaced by defaults in the draft and can be published that way. The review may list a generic SEO change. | Before launch |
| [FE-29](02-MASTER-ISSUE-REGISTER.md#fe-29) | P1 | Store Builder | After later layout changes, previewing an older SEO revision replaces the draft layout. Restoring the same revision directly preserves the newer layout. Publishing the full preview can revert unrelated design changes. | Before launch |
| [FE-30](02-MASTER-ISSUE-REGISTER.md#fe-30) | P2 | Store Builder | Reopening the builder can offer a draft the merchant explicitly discarded. This occurs even after a full reload and is separate from a memoized prompt in an open tab. | Later |
| [FE-31](02-MASTER-ISSUE-REGISTER.md#fe-31) | P2 | Store Builder | A merchant can see a fully positive confirmation while cleanup or invalidation needs follow-up. This does not prove that the public page is stale. | Later |
| [FE-32](02-MASTER-ISSUE-REGISTER.md#fe-32) | P2 | Store Builder | The eleventh through twentieth most recent retained revisions cannot be selected from the history UI. | Later |
| [FE-33](02-MASTER-ISSUE-REGISTER.md#fe-33) | P3 | Merchant overview | A refresh replaces the entire dashboard with the initial loading skeleton. The intended inline feedback can never appear. | Later |
