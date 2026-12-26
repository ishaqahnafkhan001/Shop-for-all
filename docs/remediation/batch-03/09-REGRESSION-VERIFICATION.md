# Local regression verification

Scope is the local codex/production-remediation branch at 4b7236a, followed by test-only checkpoint 88624e8. The starting checkpoint was 3654056. The [machine-readable results](verification-results.json) contain individual test names, before and after counts, catalog checksums, execution evidence and LF-normalized file hashes. The original 35 audit files are unchanged.

| Check | Batch 2 | Batch 3 |
|---|---:|---:|
| Backend and shared code | 852/852 | 866/866 |
| Admin | 63/63 | 67/67 |
| MongoDB integration | 172/172 | 228/228 |
| Original P0 integration subset | 13/13 | 13/13 |
| Model initialization | 74/74 | 76/76 |
| Required secondary indexes | 418 | 432 |
| Browser journeys | 10/10 | 13/13 |
| Three-member replica scenarios | 1/1 | 2/2 |
| Synthetic workload | No comparable result | 200/200 purchases in each of two runs |
| Admin and storefront lint | Pass | Pass |
| Vite admin production, storefront Webpack and storefront default deployment builds | Pass | Pass |
| Hosted CI | Unobserved | Unobserved |

## What was tested

- The clean entry rerun reproduced 852 backend, 63 admin and 172 MongoDB cases. Other before figures are from Batch 2. The final backend suite retains the original coverage with one renamed check for the owner-approved replacement of whole-taka rounding by exact stored prices. Static dispatch checks now require the shared transactional claim and the absence of an unconditional requeue action. Merchant refund success tests exercise finance approval and also check denial through the old endpoint.
- The first complete integration pass covered 224 cases. The 91-case follow-up included 87 repeats plus four added tests of pre-reservation recovery and repeated variants. Final verification partitions all integration files by sorted filename across three independent disposable runners. Two process-exit probes failed before startup when the parallel workload exceeded the local fixture socket deadline. The isolated child now has a five-second connection budget. The complete 13-case checkout and shipment worker repeat passed, including both affected probes. The initial failures are retained in the evidence. Counts reflect unique cases after reruns. The 13 original P0 titles cover COD, platform billing authorization and tenant promotion controls. They are included in the total.
- The first browser pass ran all 13 journeys. Five affected cases repeated after the review fixes. The remaining eight ran separately on the same final source. The new journeys exercise disabled Web Storage, COD approval and courier conflicts. Build fixtures pin the fonts and use a local-only API configuration. A passing build is not a deployment.
- Primary change and sustained loss of majority acknowledgement run on three verified local MongoDB members. The workload runner is a separate controlled experiment. Results and limitations are in 02 and 03. Child exit tests terminate isolated fixture processes. No real provider or financial transfer participates.

## Reproduction

Use clean, disposable checkouts without application environment files. Install the committed lockfiles in ecommerce-backend/backend, ecommerce-admin, ecommerce-storefront and scripts/verification/browser with Node 22. Local verification used cached dependencies, ignored install scripts and the repository's network guards. The browser suite requires the trusted local Chrome executable and Playwright installation. Use separate fresh build directories for the Webpack and default storefront runs.

From the root run each applicable check.

```sh
node scripts/verification/check.cjs backend
node scripts/verification/check.cjs admin
node scripts/verification/check.cjs lint-admin
node scripts/verification/check.cjs lint-storefront
node scripts/verification/check.cjs build-admin
node scripts/verification/check.cjs build-storefront
node scripts/verification/check.cjs build-deployment
```

From ecommerce-backend/backend set SFA_TEST_MONGOD to a trusted MongoDB 7 executable. For browsers supply SFA_TEST_CHROME and SFA_TEST_PLAYWRIGHT_MODULE. Do not pass a database URI. The browser gate requires the admin and storefront Webpack artifacts.

```sh
node scripts/runIsolatedMongo.cjs
node scripts/runIsolatedMongo.cjs --indexes
node scripts/runCheckoutElection.cjs
node scripts/runIsolatedMongo.cjs --workload
node scripts/runIsolatedMongo.cjs --browser
```

The default integration command discovers all files. To repeat the parallel run, take every third filename in the recorded list for each runner or use the explicit per-run lists in the evidence. Do not sum reruns. Release evidence contains no raw OTP, receipt, authentication cookie, contact list, provider response, operational log body or secret key.

## Failures investigated

Initial checks caught a server-clock expression error, an orphaned fixture session, overly broad snapshot protection, an incomplete package export in an intermediate copy, a Webpack subpath alias error and stale tests for retired retry controls. Fixes were followed by fresh checks. Broader testing identified missing repeated-variant handling and lost requests before the first reservation. Both received integration coverage. No formal finding was independently accepted. See the [remaining gates](10-REMAINING-RELEASE-BLOCKERS.md).
