# Public product and storefront media

CO-26 and CO-29 have local corrections pending independent review. Production remains **BLOCKED**. Private evidence has separate rules in 08. A public asset URL conveys no access to a private evidence record.

## Who can use each source

| Source | Write requirement | Read and lifecycle rule |
|---|---|---|
| Newly uploaded product image or video | Current product author with tenant permission, existing upload validation and plan limits. Submission receipts capture the shop, actor and active attempt. Staged draft photos are bound to the actor and shop. | Only unsigned public media passes the product classifier. Draft photos need unexpired ready records. The product transaction claims staged photos and commits receipt retention. |
| Existing managed product media | Exact same-shop product reference on an undeleted product with that source available under the current restriction, a retained product reference or a server-confirmed new upload. A signed URL does not confer ownership. | Private, authenticated and signed delivery paths, credential-bearing URLs, unsupported schemes and unexpected query parameters are denied before ownership exceptions. Product image counts use normalized source identity. |
| External product links | Ordinary public HTTP or HTTPS source with a bounded URL. Only recognized public rendition parameters are allowed. No URL is fetched during CSV validation. | No provider ownership or permanence is implied for external sites. Delivery classification permits safe local static paths for historical display, while new product URLs use HTTP or HTTPS. |
| Category covers | A direct category upload or a selected image from an owned product in the category. | Public readers check a product-derived URL against a currently published, active, undeleted product in the matching shop and category and apply its image restrictions. |
| Private records | No public CSV, gallery, thumbnail or category exception. | Dedicated private media authorization and retention are described separately. Existing provider copies still require operator review. |

## Corrections and compatibility

CSV creation used to write a raw image cell. Both preview and commit now pass the same product media validator and image count check as the editor. A later change of ownership or removal can invalidate a preview. Invalid rows prevent every write in the file. Update CSV files with a nonempty image column now direct the merchant to the product editor. Product import replay continues to use the shop, operation ID and fingerprint.

The old storefront list returned the internal card projection directly. Another projection removed the visibility marker too soon. The card pipeline now filters restricted sources before taking its thumbnail. The public serializer applies current restrictions to gallery, cover, video and variant references and strips entitlement fields. Tracking reads include the restriction for thumbnail selection. The category picker reuses the same eligibility check. Public bootstrap keys carry a new media policy version to avoid serving old cached projections. Normal catalog invalidation and cache lifetimes still apply.

Cleanup retains the existing durable lease and owner checks. A provider ID already committed on another submission or tied to a current product, category or builder asset vetoes deletion. The check intentionally spans tenants since provider IDs live in a shared namespace. A lookup failure leaves the entry for later review. Submission URLs are recorded only after classification. Cleanup state stays bound to the original shop. The new optional receipt URL and schema ownership flags require no new indexes. No provider cleanup or historical data repair was executed outside synthetic fixtures.

## Verification

The isolated replica runs used generated data, fake transports and synthetic provider results.

- Public media, product editor, catalog workspace, order privacy and editor validation suites passed 29 tests in the initial run.
- Public media and publishing passed 12 tests after adding reference protection. Public media and scheduled sales passed 8 tests after category changes. The runs overlap.
- Category management, product media validation, preview data, effective theme and AI image unit suites passed 28 tests.
- `tests/integration/public-media.integration.test.js` covers foreign and restricted managed assets, signed, malformed and private URLs, atomic file failure, revalidation, safe retries, multiple public projections, category reuse and cleanup vetoes. The final 4-test rerun passed with database snapshots and provider-call assertions on denied imports and category selections. See 11 for broader regression evidence.

## Remaining limits

Legacy URLs need separate inventory and provider review. URL syntax alone cannot establish downstream redirect behavior or guarantee that a third-party host enforces the advertised classification. Real CDN behavior, external provider expiry, database privileges and deployment cache invalidation require operator verification. Public product URLs already issued can remain retrievable directly from a public CDN. A gallery restriction governs the application response. Emergency private media response requires provider-side containment. The cleanup reference checks use bounded batches but may scan product fields. Measure their cost on a representative operator-approved replica before extending cleanup throughput.
