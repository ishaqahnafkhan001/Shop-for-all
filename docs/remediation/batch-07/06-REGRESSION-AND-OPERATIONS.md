# Regression and operational qualification

**Production remains BLOCKED.** The application, infrastructure scripts and workflow under test are at `5ee4df1`. The only subsequent source change is a regression fixture at `7927161`. The [ledger](verification-results.json) links both revisions to `a308d3c`, records all 33 changed paths outside the remediation reports, and compares every test title with the previous ledger. Hashes use SHA-256 of UTF-8 with LF line endings except where the BSON snapshot or a binary is specified.

## Local execution

Use archives without local environment files, persistent database addresses, service secrets or existing build output. The test trees started from `a308d3c` with the candidate files overlaid. The [benchmark](05-WORKLOAD-COMPARISON.md) and [independent review](01-INDEPENDENT-ACCEPTANCE.md) identify their separate overlays. Reproduction can use a clean archive of `7927161` for all final groups. Keep the two Next builds separate.

* Windows, Node 22.23.5, npm 11.7.0, MongoDB 7.0.14, Chrome 158.0.8127.109, Playwright 1.62.1, Next 16.2.10. Install the locked dependencies with `npm ci --offline --no-audit --no-fund` in the backend, admin, storefront and scripts/verification/browser directories. Use the approved local cache and trusted binaries.
* From the repository root run `node scripts/verification/check.cjs TASK` once for each of `backend`, `admin`, `lint-admin`, `lint-storefront`, `build-admin`, `build-storefront` and `build-deployment`. The last command builds the deployment configuration locally. Both storefront builds compare the emitted fonts with their locked fixtures.
* In `ecommerce-backend/backend`, set `SFA_TEST_MONGOD` to the absolute local MongoDB executable path. Keep test URIs and inherited owner variables unset. Run `node scripts/runIsolatedMongo.cjs` with the listed basenames for each Mongo part. For browser parts use the Webpack tree with `--browser` before the basenames and set `SFA_TEST_CHROME` and `SFA_TEST_PLAYWRIGHT_MODULE` to the local executable and locked Playwright module. Each invocation owns a fresh replica and verifies loopback, process identity and a run marker. The test name lists in the ledger cover all 70 active integration files and all 20 browser files once.
* Run the same launcher separately with `--indexes` and `--workload`. Also run `node scripts/runRestrictedMongo.cjs`, `node scripts/runWorkerRecovery.cjs`, `node scripts/runCheckoutElection.cjs` and `npm run dev:smoke` separately. These start disposable local processes. Keep the actual checkout, live hosts and external providers out of the test environment.

## Final results

| Gate | Prior | Current | Evidence |
| --- | ---: | ---: | --- |
| Backend and shared components | 897 | 897/897 | Includes scheduling isolation, checkout and model protections |
| Admin | 68 | 68/68 | All prior titles |
| Private replica | 358 | 370/370 | 87 + 106 + 88 + 89. Five independent checks, six coordination tests, one migration and restore test added |
| Browser | 23 | 25/25 | Guest and account coupon retirement plus all earlier journeys |
| Index initialization | 79 | 80/80 | Added PlanCheckoutFence |
| Three-member replica | 2 | 2/2 | Lost response across a real election and prolonged loss of majority |
| HTTP workload | 1 | 1/1 | Final candidate run. The other five comparison runs are reported separately |
| Lint and builds | 5 | 5/5 | Both linters, Vite, Webpack and default Next build |
| Restricted roles | 4 | 4 | 26 denied operations, two runtime startup checks, 448 secondary indexes |
| Supervised replacement and disposable startup | — | Both passed | [Worker details](03-WORKER-RECOVERY.md), readiness changed from unavailable to ready |

The final selections have zero failures, cancellations, skips or outstanding TODOs. Every previous title is present, including all 13 P0 Mongo cases. The 112 distinct independent checks overlap this suite. They are counted once in the Mongo total. The [restore exercise](02-MIGRATION-AND-RESTORE.md) is also included. The 448 indexes describe the cumulative catalog, separate from the 80 model tests.

For [FE-02](../../../ecommerce-admin/tests/checkout-coupon.browser.cjs), the merchant retired the coupon after the buyer confirmed the quote for review. Both real browser sessions submitted the quoted token once and received a definitive rejection. The form restored the BDT 80 charge, changing the displayed BDT 1,200 to BDT 1,280. The code and item stayed available for correction. The checks found no new order, inventory debit, coupon use or delivery intent.

## Failures and replacements

* The reviewer reproduced the PL-32 mismatch twice before the implementation changed. The corrected run and the integrated group both passed. Two early restore assertions used the wrong cumulative index order and then the wrong historical error. Both were corrected to require the exact observed migration contract. The first worker role lacked three polling permissions. Only the synthetic fixture role changed.
* On `5ee4df1` the fourth Mongo group passed 88 of 89. The [subscription fixture](../../../ecommerce-backend/backend/tests/integration/subscription-architecture.integration.test.js) attempted to save an existing plan directly and received `PLAN_REVIEW_REQUIRED`. At `7927161` it asserts that refusal and unchanged storage, then exercises the guarded transactional edit and checks the revision before running the same tenant assertions. The focused repeat and complete replacement group used separate fresh replicas. The final count excludes the failed group and the focused repeat. The application code did not change.
* Existing Mongoose option deprecation warnings remain. Local logs contain volatile request metadata. The ledger retains test titles, counts, run digests and selected diagnostics. No credentials or fixture addresses are needed.

## CI and operator limits

[CI](../../../.github/workflows/ci.yml) now includes the role, replacement and workload checks through the [offline runner](../../../scripts/verification/build-offline.sh). Bash syntax and YAML step checks passed locally. Hosted Linux execution, actual network namespace enforcement there, external branch protection and the 45-minute job budget remain unobserved. EA-31 remains in progress.

An operator must approve the artifact, access separation, complete backup, application versions and recovery procedure. Drain incompatible writers and verify the entire schema and plan coverage before any future cutover. Observe worker restart, traffic routing, lease and heartbeat timing, alerts and shutdown on the intended host. Check a representative service budget including same-stock carts, busy plans, concurrent edits and late acknowledgements. The [outstanding gates](../batch-06/14-REMAINING-RELEASE-BLOCKERS.md) carry forward with the [010 requirements](04-SHARED-PLAN-CHECKOUT.md).
