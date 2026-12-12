# Batch 2C · Store Builder

Both Store Builder failures in [the original regression baseline](../05-REGRESSION-BASELINE.md) now pass in the isolated MongoDB suite. These were baseline cases 122 and 125. The broader publishing race in EA-17 remains open.

## What failed

The prebuilt fixture passed a hydrated Mongoose theme into the shared preset resolver. Spreading the theme retained each navigation item's internal parent array. The sanitizer encountered repeated `navigation.0.__parentArray` references, reaching depth 13. The same theme converted to plain data reached depth 4. The editor receives JSON from the authenticated Builder bootstrap, so the test now starts from that response. It checks the original merchant text, navigation, manual product source, section order and applied timestamp through draft, reload, publish and storage. Resolving this first failure exposed a stale expectation for version 2. The published preset must match the registered [Editorial Fashion definition](../../../packages/storefront-theme/prebuilt.cjs), currently version 3.

The Starter shop had an explicitly empty homepage. Replacing its snapshot with only typography caused normalization to install the default FeaturedProducts section. The [capability check](../../../packages/storefront-theme/capabilities.cjs) correctly classified this as a structural change. [Autosave](../../../ecommerce-admin/src/pages/dashboard/StoreBuilder/hooks/useAutosaveRecovery.js) and [publish](../../../ecommerce-admin/src/pages/dashboard/StoreBuilder/StoreBuilderPage.jsx) send the complete editor theme. The test now applies typography to the loaded theme and requires HTTP 200 on save and publish. It also exercises the original sparse replacement as a forbidden reset. Explicit layout, hero variant and section additions must return HTTP 403 on both routes and leave the saved draft intact.

## Changes and guardrails

- [Shared theme contract](../../../packages/storefront-theme/index.cjs) keeps the depth ceiling at 12. Validation reports an excessive depth before normalization. A supplied section list must be an array. Section types must be registered strings and supplied settings must be objects. Previously malformed settings could be replaced by defaults.
- [Contract tests](../../../ecommerce-backend/backend/tests/store-builder-contract.test.js) preserve nested content at depth 12, reject depth 13 and check invalid section types.
- [Integration tests](../../../ecommerce-backend/backend/tests/integration/store-builder-safety.integration.test.js) exercise both editor workflows and require malformed saves and publishes to return HTTP 400 without changing published theme state, drafts or revisions.

An independent source review confirmed the existing entitlement checks and depth limit remain in force. It identified a non-string section type that could fail during implicit conversion. The implementation now checks the type before registry access or formatting the error, with object, array and inherited-key regression cases.

## Local verification

The guarded Node 22 run passed all 13 Store Builder integration tests on a disposable MongoDB replica set. It used `node scripts/runIsolatedMongo.cjs store-builder-safety.integration.test.js` from the backend directory. The local-only unit run passed all 73 cases across `store-builder-contract`, `store-builder-prebuilt-themes`, `storefront-capabilities`, `storefront-theme-merge`, `storefront-atelier-contract` and `storefront-effective-theme`.

## Store editor browser journey

The eight original journeys included product editing. The additional [Store Builder journey](../../../ecommerce-admin/tests/store-editor.browser.cjs) opened a new Chromium context at the Starter shop. Its first cold run exposed a render failure after a successful bootstrap. The renderer imports the shared variant dimensions module through a relative CommonJS path. Vite served that path directly, so the lazy preview could not load the default export. Listing the package entry in the optimizer alone still missed the relative path. The [Admin Vite configuration](../../../ecommerce-admin/vite.config.js) now resolves that import to the same prebundled package entry used by the product editor.

The guarded rerun passed 1/1 with `node scripts/runIsolatedMongo.cjs --browser store-editor.browser.cjs` in the separate journeys checkout. It used the local harness with synthetic vendors and a disposable replica. The browser chose Arial, waited for draft autosave, closed the inspector, reviewed the changes and published. Assertions confirmed the live shop stayed unchanged until publish, the other shop stayed unchanged throughout, the empty section list survived, exactly one revision existed, no draft remained, and a reload showed Arial. The local-only Admin package watch and Vite dependency cache tests passed 7/7. This targeted run covers Vite development mode. Build and full browser suite results are reported separately.

No migration, historical rewrite or plan change is required. Older clients submitting malformed section settings must correct the payload before saving. This work leaves draft concurrency and revision architecture unchanged.
