# Regression verification

Decision on 13 December 2026 in Asia/Dhaka for implementation `060666f` relative to `a1ed0be`. **Release BLOCKED**. This is local engineering evidence. The [machine ledger](verification-results.json) preserves complete titles, file partitions, source and output digests, original P0 membership, normalized migration chain, intermediate results and workload distributions.

| Gate | Batch 5 | Batch 6 |
| --- | ---: | ---: |
| Backend | 886/886 | 897/897 |
| Admin | 68/68 | 68/68 |
| MongoDB integration | 330/330 | 358/358 |
| Browser journeys | 21/21 | 23/23 |
| Initialized models | 79/79 | 79/79 |
| Replica scenarios | 2/2 | 2/2 |
| P0 regressions, subset of integration | 13/13 | 13/13 |
| Secondary indexes | 440 | 447 |
| Restricted roles and expected denials | 4 and 22 | 4 and 22 |
| Frontend lint checks | 2/2 | 2/2 |
| Production builds | 3/3 | 3/3 |
| Disposable development bootstrap | 008 ready | 009 ready |

The old-to-new title comparison for every TAP suite found zero missing names. New cases are listed below. Reruns replace affected cases, with original failures retained separately. P0 is a subset, never an extra 13. A test name alone does not establish independent acceptance.

* backend — CO-25 fixed, combined and percentage bulk prices share the base cost floor and move inherited defaults once
* backend — CO-20 zero is an explicit price, inheritance retains paisa and fractional discounts fail closed
* backend — CO-46 rejects unsupported policy settings and every cart boundary independently
* backend — CO-08 repeated and differently priced units earn only complete groups with exact line awards
* backend — CO-09 percentages, minimums and fixed caps use exact eligible gross and one remainder order
* backend — CO-08 explicit zero never becomes 100 and only new offers can use the documented missing-percent default
* backend — CO-22 fixed and percentage winners are chosen separately for every actual option including zero
* backend — FE-02 final rejection removes a free delivery estimate without losing the typed code or cart
* backend — FE-01 Quick Add waits for a choice and adds exactly the selected eligible option
* backend — FE-02 edited email, code and cart invalidate estimates and late preview responses
* backend — FE-03 a missing batch response or missing option blocks checkout until verified
* mongo — CO-21 guest must approve both higher and lower exact prices and only the accepted agreement replays
* mongo — CO-21 account must approve both higher and lower exact prices and only the accepted agreement replays
* mongo — CO-06 district, delivery mode, address, tenant and guest proof bind the commercial terms
* mongo — CO-21 a concurrent price edit invalidates the purchase snapshot before stock commits
* mongo — CO-21 expiry, a removed sale and a revoked coupon preserve stock and unspent proof
* mongo — CO-21 a lost acknowledgement resolves the original receipt after expiry without another debit
* mongo — CO-21 concurrent plan revision aborts stale terms, even when the payable stays the same
* mongo — FE-01 checkout refuses missing, foreign and archived variant selections before acceptance
* mongo — two-person delivery correction posts one signed inverse without touching money or inventory
* mongo — partial refund, COD, inventory, dashboard, CSV and approved refund correction reconcile exactly
* mongo — subscription refund occurrence recognizes exact partial amounts independently of payment updates
* mongo — period index bounds events, repeated variants count once, missing costs stay unknown, duplicates fail
* mongo — rollup reruns ignore invented purchases and count shop, order and product independently
* mongo — read-only pages flag major units, undated events, duplicates, missing costs and refund conflicts
* mongo — inventory movement uses Dhaka day boundaries and honors zero threshold
* mongo — CO-07 prior acceptance counts with no coupon, another code and later cancellation in the same tenant only
* mongo — CO-07 competing first purchases cannot both redeem different first-order coupons
* mongo — CO-01 concurrent final redemption leaves a single acceptance and a single counter increment
* mongo — CO-08 preview cannot consume capacity and a repeated reward is exact on committed lines
* mongo — CO-01 aborted redemption is reversible and neither a stale revision nor an expired code can commit
* mongo — CO-28 category selection survives rename, preview trusts the server and a missing legacy binding requires review
* mongo — CO-23 malformed sale scopes, partial edits and unsupported exact amounts never expand to the entire store
* mongo — CO-22 the actual option wins consistently across projected cards, detail, quote and committed order
* mongo — CO-22 expiry at the final pre-commit check rolls back order, stock, coupon and consumed proof
* mongo — tracking and merchant submissions serialize overlapping reservations and release only rejected units
* mongo — keyed replay, partial receipts out of order and one-paisa remainder stay consistent with reserved quantities
* mongo — beginner privacy inbox is bounded, scoped and loses access when reviewer grant is revoked
* mongo — closure review blocks new sales reversibly, preserving existing orders and scoped recovery views
* browser — return and order UI waits for a matching outcome, survives lost replies and ignores stale detail reads
* browser — a changed checkout price needs fresh consent before one exact COD commitment

## Final source coverage

The complete browser pass at `b500277` covered 23 journeys in two parts, 10 and 13. The final revision changes the checkout page, coupon hook and a UI regression test. It does not change the service, migration, worker, admin or workload sources. The full backend suite grew from 896 to 897. Both storefront builds, storefront lint and the three browser files loading that frontend were repeated after the correction. Their case counts replace earlier results. Unaffected gate results carry forward. The ledger names both revisions and the exact files.

## Reproduction

Use a clean archive of the implementation and a separate a1ed0be baseline. No developer environment files, preexisting databases or provider credentials. Install the locked dependencies offline with npm ci in the backend, admin, storefront and scripts/verification/browser. Use Node v22.23.5, MongoDB 7.0.14, Chrome 158.0.8127.109, Playwright 1.62.1, and the existing private loopback, runtime identity, CSRF, local provider and owned-replica guards. Point SFA_TEST_MONGOD at the trusted executable. For browser runs also set SFA_TEST_CHROME and SFA_TEST_PLAYWRIGHT_MODULE to the trusted executable and isolated package directory. Never point these commands at staging or production.

| From | Verification |
| --- | --- |
| Repository root | Run `node scripts/verification/check.cjs TASK` separately for backend, admin, lint-admin, lint-storefront, build-admin, build-storefront and build-deployment. Use separate fresh build directories. Both Next builds must match both locked font fixtures. |
| Backend | Run `node scripts/runIsolatedMongo.cjs` with the integration basenames from each ledger part. The five parts cover every integration file. Repeat marked replacement files on their own private replicas. |
| Backend with built storefront | Run `node scripts/runIsolatedMongo.cjs --browser` with the browser basenames for each ledger part. Run parts sequentially. Use the same private launch fixture for both dashboard and shop routes. |
| Backend | Run `node scripts/runIsolatedMongo.cjs --indexes`, `node scripts/runRestrictedMongo.cjs` and `node scripts/runCheckoutElection.cjs`. Check denial of missing access and observe writable-primary recovery and exactly-once effects. |
| Backend | Run `npm run dev:smoke` on a separate disposable tree. The API, worker, admin and storefront must start, and worker readiness must transition from unavailable to ready. |
| Backend | Compare fresh pairs using `node scripts/runIsolatedMongo.cjs --workload` as described in [the workload report](11-CHECKOUT-PERFORMANCE.md). Do not aggregate timing samples from different phases. |

Every checked source digest is SHA-256 of LF-normalized text. The build and test trees are compared with the committed implementation. The 35 original audit files, prior register fields and all eight earlier migration checksums are checked independently. The new cumulative 009-commerce checksum is `d00213a9ad94b3df7b9fd4ef30592977e4a9bc02ea399418393dda5be123c66e`. Deployment and persistent migration were neither attempted nor authorized.

## Failures, adjustments and replacement results

* The initial checkout group included a Mongo network timeout and a fractional-paisa promotion error classification. Exact arithmetic failures retain the collection hold. The first workload run failed its idle assertion. The initial storefront build refused a used output directory. Retried with a clean isolated build and the bounded, still-asserted pool drain.
* The initial backend run had old controller mocks, a stale product URL assertion, scheduling assertions, a cart hook expecting only a map, and tests expecting OTP verification to place the purchase. The harness now exercises signed agreement and confirmation and retains price tampering, double-submit and zero checks. The nine OTP markup checks assert the new label and compare all other bytes to the frozen baseline. Original hashes remain intact.
* The first expanded quote tests searched notification jobs using a string instead of the stored object ID. One interrupted acknowledgement fixture did not see its expected disconnect. Corrected the query and reran the isolated crash cases. One test for competing sales created unstable synthetic attribute IDs. Both the fixture and the term representation now use stable attributes. The integrated promotion policy file passed all nine cases. Earlier finance and return fixture adjustments are retained in the individual reports.
* The first browser startup lost its loopback connection. The new second checkout test first asserted an absolute SMS count despite the shared mock. It now asserts an increment of exactly one with no additional SMS on reconfirmation. No real message was sent.
* Guarded backend reached 895/896. A raw product used only for stock display lacked a price. Preserve the matched stock and keep the unavailable-price state in normalized commerce. The unchanged test then passed. Guarded admin reached 67/68 after a failed local Vite fetch. Closed the already failed scratch test process. Its full fresh rerun passed unchanged.
* Group 0 initially passed 100/102. Two closure tests used direct OTP submission without a reviewed quote. Reused the same newly signed payload for replay and key retirement. All three closure cases passed in a replacement run after a loopback startup failure. Group 2 initially passed 72/73. One worker case timed out opening a socket. All eight shipment-worker cases subsequently passed. Group 4 initially failed to start its private replica. No connection timeout or correctness assertion was relaxed.
* The workstation was heavily loaded. Some owned test processes used temporary above-normal scheduling priority. Other applications and their settings were left alone. A failed connection or startup was never counted as a test pass.
* The initial three-member election scenario hit its 100-second test limit and the subsequent test refused the incomplete fixture. After both failure results, the stuck test process was stopped so the parent could clean up its replica. Started the unchanged test again with a fresh owned cluster and the same deadlines. Both scenarios passed, including a lost response after election and recovery from extended quorum loss.
* The separate reviewer identified a stale free-delivery estimate after final rejection. Clearing the estimate also invalidates late previews. The new guest test verifies the BDT 80 charge returns, the cart and typed code remain, and no duplicate submission occurs. It uses a mocked rejection. Authenticated rejection and browser display of that specific error remain independent review targets.


## Limits

Hosted CI, managed cluster topology, venue-specific browser or proxy policies, retention, provider delivery, real-money approval and independent operational sign-off remain outstanding. The [independent review](12A-ENGINEERING-REVIEW.md) was a separate source assessment with no certification or release approval. Of 13 sampled source digests, ten match this revision. A separate reviewer rechecked the three changed samples in the agreement, checkout execution and coupon hook at `b500277`, then inspected the coupon fix and regression at `060666f`. The ledger records the initial sample and final fingerprints.
