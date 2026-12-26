# Batch 8 verification and evidence boundaries

**Production BLOCKED.** The [machine ledger](verification-results.json) records exact titles, run digests, counts, replacements and the original P0 subset. [Release identity](release-manifest.json) and [security scan](security-results.json) refer to implementation checkpoint 247936c. No merge, push, deployment, hosted run or provider qualification was performed.

## Selected regression

| Suite | Batch 7 | Batch 8 | Added | Missing |
| --- | ---: | ---: | ---: | ---: |
| backend | 897 | 909/909 | 12 | 0 |
| admin | 68 | 69/69 | 1 | 0 |
| mongo | 370 | 375/375 | 5 | 0 |
| browser | 25 | 29/29 | 4 | 0 |
| indexes | 80 | 80/80 | 0 | 0 |
| election | 2 | 2/2 | 0 | 0 |
| workload | 1 | 1/1 | 0 | 0 |
| **Selected** | **1443** | **1465/1465** | **22** | **0** |
| Original P0 subset | 13 | 13/13 | 0 | 0 |

The total is the union by exact title within each suite after replacing complete replayed files. Part numbers restart in each process. Original whitespace in titles is significant. The 13 original P0 cases are a subset. No previous title was dropped or substituted. Roles, development startup, worker checks, lint and builds are separate gates. Two opt-in capacity samples of one diagnostic title, independent checks and focused repeats do not increase this count. The result is assembled from multiple disposable runs. It is not a clean single-pass hosted execution.

### Inputs and setup

- Started from a clean 447ba59 on codex/production-remediation. The ledger records the 144 input file digests including all 35 audit files. The issue register retains 153 IDs, the same 108 flags and all original severities and effort estimates. The cumulative checksums of 001–010 match the Batch 7 ledger. No migration definition changed.
- Two disposable Git archives, named clean and candidate, used Node 22.23.5, npm 11.7.0 and separate offline npm ci installs of the locked backend, admin, storefront and browser graphs. MongoDB 7.0.14 was started by the repository's guarded launchers. Browsers used Chrome 158.0.8127.109 and Playwright 1.62.1. No project environment files or persistent data were copied. Runtime child environments were restricted. The browser and Node guards use loopback fixtures. Linux network namespace isolation was only syntax checked here.
- Changes were copied by path while preparing the candidate. End-of-implementation comparison covered 1,091 application and helper files. Candidate matched. Clean differed only in the two backend unit fixture files batch8-boundaries.test.js and reporting-metrics.test.js, both run from candidate. The admin recovery inset was synchronized before the builder group and final admin checks. The courier transport changes were made during the integration run. The affected five integration files were replayed on final source alongside a complete backend rerun. These comparisons do not retroactively attribute earlier timings to the final revision.
- Clean ran the Webpack storefront, browser and integration groups 0, 1 and 4. Candidate ran the default Next build, admin build, both lints, both unit suites, integration groups 2 and 3, replacement integration files and operational checks. The browser portion used independent storefront and admin harnesses. Browser files 1–3 comprise the 20 previous files. The keyboard and three builder journeys are new. The Beginner test and its documentation are the only changes from 247936c to 471e353. Mongo files 0–3 preserve the 70 earlier files. Group 4 adds two files. See the exact filenames per group in the ledger.
- The Vite, Next Webpack and default Next builds passed. Both Next builds compared both bundled fonts with the pinned inputs. Verification outputs contain test URLs and are unsuitable for deployment. ESLint passed for admin and storefront. Existing deprecation warnings do not count as skipped tests.

### Failures and replacements

| Initial observation | Correction or handling | Replacement |
| --- | --- | --- |
| Original two public-boundary tests failed | Staff review submission returned 201. The public marketing budget was charged twice. Corrected author, badge and limiter controls. | Both passed, including in group 4. |
| Original builder and editor failures | Stale publication, history, missing revision, stale SEO and inspector obstruction were reproduced. A first 22/24 group exposed transaction and normalization failures. | [Frontend report](03-FRONTEND-ACCEPTANCE.md) records corrections, fixture iterations and the separate 24/24 replay. |
| Keyboard test preparation | Early fixture selected the wrong browser context and a page without the search opener. Original checkout then failed the named-dialog check. After the change an unsettled result list and an overlapping route interceptor affected the test. A mobile notification intercepted the verification tap. | Use an empty settled result, exact route and non-intercepting feedback. Rebuild Webpack. A scalar PowerShell file group was refused before testing. Supplying the literal basename passed 1/1. |
| Backend 907/908 | The old theme test lacked a base revision. The stricter save guard correctly raised DRAFT_CONFLICT before theme availability. Assert that rejection separately, provide the current revision and retain every original unavailable-theme and zero-write assertion. | The Atelier case passed. OTP handler tests enter the shared dialog render callback before inspecting the same original controls. |
| Backend 908/909 | New courier origin validation renamed REDX normalization locals that an existing source check required. Restore those names while retaining HTTPS validation and the version removal step. The test was unchanged. | Full backend 909/909 including the new negative transport case. |
| Mongo groups 0–3 | Five initial failures. Two loopback timeouts in account transition and guest checkout, one ENOBUFS on local account creation, one finance connection timeout and a checkout crash child unable to connect within 5 seconds. That child returned an exit code before publishing the loopback URL. | Group 5 repeated all five affected files. It passed 36/37. The same checkout child again timed out connecting before its first request (6,423 ms against 5,000 ms). The complete file passed 5/5 in group 7. Group 6 also passed 36/36 after the transport changes. Each later title replaces its earlier occurrence once. |
| Product editing and browser group 3 | Product editing exceeded the existing 120-second limit under overlapping load. The runner recorded a cancellation. The first single-file replacement also reached the time limit. Ten other cases in that group passed. | The complete file passed 1/1 on the next fresh replica. The case took 119,453 ms against the unchanged 120,000 ms deadline. With 547 ms of margin this remains a repeatability risk. The runner including setup took 120,676 ms. |
| Replica election | The first scenario exceeded the 100-second limit. The next rejected unverified fixture state. After both outcomes were recorded, the release lead verified the process tree and stopped only the hung test child. Its launcher retained cleanup responsibility. | Two of two passed on a fresh owned replica with the original timing and ownership requirements. |

No assertion, isolation guard, application guarantee or test timeout was relaxed for recovery. The workstation showed heavy competing CPU, memory and I/O use. The source of every delay cannot be established here. Repeat on dedicated resources before making any service claim.

## Independent review reconciliation

The separate reviewer recorded 95 distinct titles across 100 executions in [8B](review-results.json), then passed 20 different tests of the carrier and theme contracts. The reviewer later checked the final REDX rename for equivalent behavior and inspected both changed EA-31 sources at 247936c. The hosted gate remains open. All 115 titles were matched against the selected suites. The prior 112-case Batch 7 set is historical and overlaps. No independent reviewer supplied formal domain approval. The 108 decisions and limitations remain in the [matrix](04-INDEPENDENT-ACCEPTANCE-MATRIX.md).

## Operational gates

- All 80 model initialization checks passed. The 448 secondary indexes match the cumulative 010-checkout-fences manifest. Four restricted roles, 26 denials and two startup checks passed. The previous interruption, lock and migration recovery titles remain in the MongoDB set.
- Both election and quorum recovery cases passed on the replacement three-member replica. The disposable development bootstrap reached API liveness and readiness, observed the worker status change from 503 to 200, and loaded both frontends.
- The replacement worker lost readiness at 29.759 s, resumed at 96.707 s and completed at 126.937 s after loss. It advanced the committed cursor from 32 to 33. Exactly one audit record, zero stale completions, one handoff attempt held, graceful exit. These are local observations. Managed recovery, readiness alarms and hosted restart remain open.
- The local tracked scan found zero matches in 1,825 text files among 1,947 tracked files. Six locks with 919 registry entries passed the configured metadata checks. Two paths at 471e353 passed the same text rules separately. Both lints passed, including admin after that fixture. Actual hosted execution, current advisories and Daybreak remain unobserved. The independent EA-31 follow-up at 247936c confirmed changed workflow and shell coverage and kept the gate held.

## Original HTTP checkout workload

The six phases below comprise one selected test and 280 purchases. P95 below is HTTP submission time in milliseconds. Quote and purchase durations are separate. The [ledger](verification-results.json) includes distributions and the previous observed ranges. Same-stock and two-shop conflicts arose on products. Distinct-stock traffic on one enrolled plan registered zero write conflicts. No HTTP retries occurred in this run.

| Phase | Orders | Width | Prior submission p95 | Current quote p95 | Current submission p95 | Submission p99 | Transaction retries |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| one | 100 | 1 | 70.08–74.93 | 356.265 | 850.637 | 1048.933 | 0 |
| max | 30 | 1 | 162.04–387.16 | 570.325 | 1797.861 | 2158.247 | 0 |
| saleCoupon | 30 | 1 | 184.18–458.24 | 322.739 | 1052.894 | 1115.622 | 0 |
| sameStock | 40 | 2 | 413.8–1079.87 | 480.83 | 4727.905 | 7007.125 | 42 |
| twoShops | 40 | 4 | 201.08–275.78 | 275.241 | 2511.098 | 2593.038 | 27 |
| distinctStock | 40 | 2 | 71.29–123.03 | 64.521 | 236.792 | 266.196 | 0 |

Every current submission p95 exceeded its Batch 7 candidate range. Maximum-cart same-stock p95 reached 4,727.905 ms against 413.8–1,079.87 ms. Distinct stock reached 236.792 ms against 71.29–123.03 ms. These are measured regressions on a saturated shared workstation. The request mix, no-load baseline, deployment resources and concurrency limits need controlled repetition to isolate causes. No coordination or consistency guarantee was relaxed. See [representative scenarios](07-CAPACITY-RESULTS.md) for the separate bounded comparisons, including deliberate collisions and denial probes.
