# Frontend acceptance

**Production remains BLOCKED.** Local engineering evidence uses synthetic shops and owner accounts. Domain reviewers still need to confirm the [release gates](../08-RELEASE-GATES.md). The shared renderer and registry remain in place. No new payment method, feature entitlement or migration is required for these Store Builder fixes.

## Store Builder findings

| ID | Reproduced at 447ba59 | Corrected behavior and local evidence |
| --- | --- | --- |
| EA-17 | An editor loaded a draft, a second editor replaced it, and publishing the older version returned 200. Full cleanup selected only the shop. | The [write queue](../../../ecommerce-admin/src/pages/dashboard/StoreBuilder/hooks/draftWriteQueue.js) returns the last completed stamp after draining. Publish and restore include it with the tenant and live revision. The [service](../../../ecommerce-backend/backend/services/storeBuilder/storeBuilderService.js) coordinates publication, history, audit, asset promotion and conditional draft cleanup in the transaction. A stale token and an explicit no-draft claim both returned 409 without advancing the shop or creating history. A valid publish cleared only the selected version. |
| FE-09 | The publication callback emitted `revision-3` even when given a persistent revision ID. History endpoints require a real database identity. | The server returns an actual revision descriptor. The [editor](../../../ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx) displays that ID immediately, with a history refresh fallback. A browser previewed and restored revision 3 using its exact stored identity without a reload. Restoration produced revision 4. |
| FE-27 | Basic settings saved a complete theme without changing the public version. The ordinary fixture also failed normalization with a depth error when the document's internal links were inspected. Branding changed only its separate version. | [Settings](../../../ecommerce-backend/backend/controllers/basicStoreSettingsController.js) read plain data and compare the shop and live revision before writing. [Branding](../../../ecommerce-backend/backend/controllers/storeBrandingController.js) updates its version and the public version together. A later policy survived stale settings, builder and SEO operations. An editor without unsaved changes changed from revision 5 to 6 on focus. |
| FE-28 | Executing the original reset function on merchant input yielded an empty SEO title, lost verification and changed 12% discount to zero. | A style allowlist keeps merchant content, search fields and commercial values. A browser reset Arial to Inter and retained the merchant hero, verification value and 12% discount in the persisted draft. The published title, alias and 12% discount were also checked. |
| FE-29 | A real SEO entry lacked scope in bootstrap. The preview path loaded its old theme while restore replaced only SEO and aliases. | Preview and restore resolve the same scoped snapshot. A later hero and discount survived the older SEO restoration. The complete normalized theme, aliases and discount compared equal. An older draft cannot be silently rebased over a newer policy. A downgraded shop lost access to both preview and restoration. |

Publish, save and discard continue to require the authenticated tenant. Older clients without a publication token may clear only an exact matching legacy snapshot. A differing draft was retained and reported as `DRAFT_PRESERVED`. A stale draft cannot authorize an automatic rebase. Operators must coordinate client upgrades and inspect unresolved draft and revision conflicts before retrying. The history reader preserves the current custom-domain binding, because old verification metadata cannot prove current domain ownership. Store settings can advance the public version without creating a historical design record. Gaps in the displayed revision sequence are therefore valid.

## Browser evidence and recovery

* [Beginner access](../../../ecommerce-admin/tests/builder-beginner.browser.cjs) passed in a separate mobile journey at 390 × 844. An authenticated merchant opened the editor URL directly and reloaded. Both views displayed the unavailable-feature message. Settings remained reachable and the editor made no bootstrap or write request. A separate authenticated API request received 403 FEATURE_NOT_INCLUDED for the Beginner plan. No draft, history row or theme change resulted. This supplemental fixture was added after the application checkpoint.
* [Builder history](../../../ecommerce-admin/tests/builder-history.browser.cjs) used Pro on desktop at 1440 × 1000, tablet at 800 × 1024 and mobile at 390 × 844. It exercised the visible reset confirmation, immediate preview and restoration, SEO labels, simultaneous tabs and a real API commit with its HTTP acknowledgement dropped inside the browser harness. The first tab's stale save and publication both returned 409. The second tab reloaded the committed revision exactly once. The separately authenticated settings write then invalidated the clean editor. The control shop stayed unchanged.
* [Starter editor](../../../ecommerce-admin/tests/store-editor.browser.cjs) retained the limited-plan typography workflow and private autosave without introducing merchant sections. [Server checks](../../../ecommerce-backend/backend/tests/integration/builder-coordination.integration.test.js) independently asserted both shops, token conflicts, current privileges and complete persisted values. Existing [Store Builder](../../../ecommerce-backend/backend/tests/integration/store-builder-safety.integration.test.js) and [Atelier](../../../ecommerce-backend/backend/tests/integration/atelier-release-hardening.integration.test.js) cases cover asset ownership, provider-free cleanup, lower-tier restrictions, foreign history denial, rollout controls, publication collisions, catalog selection and customer restrictions.
* [Builder access](../../../ecommerce-admin/tests/builder-access.browser.cjs) used Growth at 1440 × 960. A tab loaded by the owner received 409 after changing shops, 403 with an unauthorized staff session and 401 after session loss. A failed logo upload was simulated at the browser boundary with a 503 response. No provider received data. A fresh owner tab saved a private draft, reloaded while the acknowledgement was withheld and recovered Arial from the single saved draft. Neither shop changed its published theme and no new history was created. In earlier attempts two local connections timed out before the test reached the API and the desktop inspector intercepted Restore draft. Reserving the inspector width in both recovery notices allowed restoration on a fresh run.

The [full verification](16-REGRESSION-VERIFICATION.md) is authoritative for the integrated selection. Focused runs overlap those totals. No hosted browser or device fleet, persistent tenant data, actual CDN expiry, delivery network or production authentication service was used.

## Reproduction and early failures

Start from an archive of `447ba59` with the reviewed Store Builder paths from `fd45528`. For the final Growth test add the responsive inset for the two recovery notices in StoreBuilderPage.jsx. Its LF-normalized SHA-256 is `5ac5a817586f99bd078a6139d7353ac6129587a592e9163292d41e18ab2b9e59`. Install locked dependencies offline as in [Batch 7](../batch-07/06-REGRESSION-AND-OPERATIONS.md). Use the private replica launcher in `ecommerce-backend/backend` with trusted local MongoDB, Chrome and Playwright. The Vite and API servers listen only on loopback. The browser context denies other destinations.

```sh
node scripts/runIsolatedMongo.cjs builder-coordination.integration.test.js store-builder-safety.integration.test.js atelier-release-hardening.integration.test.js
node scripts/runIsolatedMongo.cjs --browser builder-history.browser.cjs store-editor.browser.cjs
node scripts/runIsolatedMongo.cjs --browser builder-access.browser.cjs
node --test --test-concurrency=1 tests/store-builder-navigation-seo.test.js tests/storefront-state-delivery.test.js tests/storefront-control-wiring.test.js tests/storefront-capabilities.test.js tests/essential-store-branding.test.js
```

Initial fixtures included an unrelated alias refused by the existing identity validator. A genuine spelling variant exposed the missing SEO scope. Multiple Vite origins in one loaded harness produced an origin denial, so independent browser contexts now use the same owned server during an individual journey. Early menu interaction timed out. Keyboard confirmation succeeded and showed that the 1440 px editor panel intercepted the publication button. A wider test attempted to close a panel whose close button was hidden at that breakpoint. Raising the header alone reversed the obstruction and hid the close control. The measured header offset and stacking order now leave both the menu and panel controls usable. A duplicate test binding and a React memoization dependency were corrected before the final test and lint runs.

The first patched Mongo selection passed 22 of 24. A direct connection reported a single server even though it accessed a replica, which had skipped the transaction. Connected clients now require a transaction. The second failure identified a difference between raw and normalized theme fields. SEO preview now normalizes current content before comparison. All 24 cases then passed. Existing warnings about deprecated Mongoose options remain. ESLint passed on the changed admin files and both final browser fixtures.

## Focused run digests

SHA-256 uses UTF-8 output normalized to LF. Logs remain local. Only the successful replacement groups contribute to the focused result.

| Focused evidence | Outcome | SHA-256 |
| --- | --- | --- |
| Initial EA-17, FE-27 and FE-29 assertions | 0/3 | `5eed6b7e4f03aa8e0886ad2e866fa7132f8735d6cb6677e117b544fbad07d35b` |
| Original reset and history callbacks | Defects observed | `b101ef61119f973a0d3f849dbca786128d9386c026b9b81baa2d8cc00d60b3c2` |
| First publication blocked by inspector | 0/1 | `60bc4f5939860f5412abb8a27d4eb3879e970a52ee377c4df948e7b524974bee` |
| First transaction and preview attempt | 22/24 | `3f3b24d37076ad60daf9106bd69ff03c412ae13527e187428853862f5c45ac94` |
| First header fix blocked the panel close button | 0/1 | `b3c0ea9a212df4fca5a099af07a44179296fc5cfd0290f1026a559397d2e2219` |
| Initial loopback connection timeout | 0/1 | `368c19c62642dc89d75951a715d4f62b9c5538e34289fbe6e92de198a5d9f07a` |
| MongoDB replacement group | 24/24 | `c3753ecf31d21adfb0160e8d5b8e5575298cc15234d236462777279ffd2aaec1` |
| Focused backend unit group | 68/68 | `47b95b9bb487224ab82882358a6302b1001bbe5b97d504d7b944767a95c881c7` |
| History and Starter journeys | 2/2 | `b3d415b04359559ce6fdea88a33419d17ff9816f935effed818879b29ecfdfd6` |
| Growth interrupted navigation, recovery control obscured | 0/1 | `858711403dab4a8d8d81c90a17e2e52dca5419a0218dd4a6d57189f9f143899f` |
| Repeated isolated connection timeout | 0/1 | `3b25de08c97de59173a5282c0c825952a29956f35d1eb4b6cc17e1fcc86c5fb3` |
| Growth replacement browser journey | 1/1 | `d3bc2f2ff82a76b8929bf3d0f96eb0e0a36eefc82dadf4c1c838b40f2d8d9441` |

## Storefront keyboard and phone verification

The [FE-08 journey](../../../ecommerce-admin/tests/keyboard-checkout.browser.cjs) exercises Chromium on the Webpack build. Guest search at 1440, 820 and 390 pixels verifies a named dialog, initial focus, a settled empty search, keyboard wrapping in both directions, Escape and focus restoration. The last width continues into the COD order flow. The test checks return focus, a delayed send, Escape during a busy state, focus on the code field, an invalid code and an associated accessible error. Messages are intercepted by the in-process fixture. No SMS is delivered.

The original checkout failed the named-dialog check. After adding focus handling, a mobile notification intercepted a real tap. The correction makes the transient feedback ignore pointer input. The final replacement passed 1/1 on the rebuilt storefront. The fixture also needed a browser context, the checkout navigation target, a settled empty query and an exact interceptor route. The [suite ledger](verification-results.json) records the attempts.

This is a real guest browser journey on the fixture theme. Shared renderer and per-theme component assertions complement it. It does not establish full theme by device by login coverage, screen-reader behavior, actual touch hardware or all merchant catalog combinations. Keep those checks open for acceptance.
