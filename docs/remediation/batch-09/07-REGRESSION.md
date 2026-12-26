# Batch 9 regression and qualification evidence

**Production BLOCKED. Staging BLOCKED.** Source changes began at 96156c3 and ended at d1da70e. The [release manifest](release-manifest.json) records the clean documentation checkpoint e1ae89b, with identical application source, schema, lock identities, the local tracked-file check at d1da70e and four non-deployable output identities. The [run ledger](verification-results.json) records exact titles, original P0 cases, replacements, file lists, digests and supplemental checks.

| Suite | Previous | Selected passes | New | Missing |
| --- | ---: | ---: | ---: | ---: |
| Backend | 909 | 925 | 16 | 0 |
| Admin | 69 | 69 | 0 | 0 |
| MongoDB integration | 375 | 389 | 14 | 0 |
| Browser | 29 | 30 | 1 | 0 |
| Indexes | 80 | 80 | 0 | 0 |
| Election | 2 | 2 | 0 | 0 |
| Mandatory checkout workload | 1 | 1 | 0 | 0 |
| **Total** | **1,465** | **1,496** | **31** | **0** |

Every selected case passed. Zero selected failures, skips, cancellations or todos. All 13 original P0 integration cases remain included. Counts use exact titles within each suite. All 73 integration files and 25 browser files are represented. Focused repeats, capacity diagnostics and operational checks are outside the total. The results combine multiple runs on the development host and include complete file reruns.

## Execution

- Three disposable archives from 96156c3 covered the original backend, changed application and separate public build outputs. Dependencies came from seven offline locked installs across the archives. Changed files were overlaid in the candidate archives. All 36 final changed application, test and verification files matched the candidate archive by LF-normalized content. Two quota fixture files had trailing blank lines removed after full-suite verification. Their six cases passed again afterward. No dependency, lock, deployment descriptor, permission grant, schema or migration changed.
- Used Node 22.23.5, npm 11.7.0, MongoDB 7.0.14, Playwright 1.62.1 and Chrome 158.0.8127.109 on Windows. MongoDB used the guarded owned loopback runners. Unit and build tasks used the repository's isolated verification environment. The synthetic TLS peer requires the OpenSSL CLI. Browser tests used the sandboxed installed Chrome with loopback filtering. The private CI Linux network namespace was not exercised.
- From the root, run `node scripts/verification/check.cjs TASK` for backend, admin, lint-admin, lint-storefront, build-admin and build-storefront. Both lints and both standard builds passed. The [staging checks](04-STAGING-QUALIFICATION.md) cover two additional fresh build outputs. Both Next builds matched the bundled font fixtures. The [source check](../../../scripts/verification/supply-chain.cjs) reported zero findings for its tracked-file and lock integrity rules. Live advisories, external scans and hosted CI were not run.
- From ecommerce-backend/backend the guarded runner was `node scripts/runIsolatedMongo.cjs` with explicit file groups, --browser, --indexes, --workload and --capacity. The ledgers preserve group membership and attempts. Standalone runRestrictedMongo, runCheckoutElection and runWorkerRecovery scripts and the dev:smoke npm task also passed. The restricted fixture used four roles, 26 denials, two startup checks and 448 indexes. All ten schema checksums matched the prior manifest. The release remains 010-checkout-fences.
- Worker loss retained cursor 32. Restart continued to 33. Loss detection took 29,969 ms, resumption 91,896 ms and completion 122,034 ms by the runner's metrics. The drill observed one audit record, zero stale completions, one held handoff, one handoff attempt and graceful exit. These local times do not establish an approved recovery objective. Development startup reached readiness with a disposable API, admin and storefront.

## Exceptions and repeat policy

| Observation | Disposition |
| --- | --- |
| Maximum-cart conflict injector missed the new write | Corrected the injected operation and retained all prior rollback assertions. [Checkout report](02-CHECKOUT-PERFORMANCE.md) includes the incomplete run. |
| Campaign context and late retry cases failed on original logic | Corrected request preconditions and conditional retries. Review found a consent race during product routing. The new suppression case reproduced the race. The five-case final file replaced four overlapping cases from mongo1 and added one. |
| First browser invocation for the new campaign case | File selection stopped before a test ran. Passing the explicit basename ran the complete file and confirmed real local recovery. |
| Product publishing, mongo3 | The local MongoDB connection returned ENOBUFS for the expired processing receipt case. No application assertion was reached for that connection. Repeated the complete eight-case file on a fresh owned replica with lower concurrent load. All eight passed with unchanged code and timeouts. The ledger retains the failed part and each replaced title. |
| Synthetic admin build | Vite used backtick-quoted literals. The verifier originally missed them. Added literal coverage and rebuilt in a clean output directory. Both synthetic builds passed. |
| Client routing and consent follow-up | Rebuilt both Next outputs after the shared tenant helper change and repeated both unit suites and lints. All seven storefront browser cases ran against the new Webpack build. Pre-existing Mongoose option warnings remained visible. |
| High-width load | The capacity test reconciled purchases and stopped at its existing limit. This operational hold is separate from the test runner exit. No threshold was increased. |

Only sanitized local measurements, titles, file names and normalized digests are retained in the reports. No real customer data, provider message, financial action, transfer, public deployment or staging entry was used to establish a pass.
