# Batch 11 regression verification · 14 December 2026

**Production BLOCKED. Staging BLOCKED.** The [ledger](verification-results.json) records 1,534 distinct passing cases, no failures, skips, cancellations or outstanding tests in the selected results. It accounts for every one of the 1,517 prior titles and all 17 additions. No mandatory finding is independently verified.

| Suite | Prior | Added | Passed | Failed |
| --- | ---: | ---: | ---: | ---: |
| Backend | 937 | 10 | 947 | 0 |
| Administrator | 69 | 0 | 69 | 0 |
| MongoDB integration | 397 | 7 | 404 | 0 |
| Browser | 31 | 0 | 31 | 0 |
| Indexes | 80 | 0 | 80 | 0 |
| Election | 2 | 0 | 2 | 0 |
| Checkout workload | 1 | 0 | 1 | 0 |

All 13 original P0 MongoDB cases and all 160 [hold references](01-HOLD-REVIEW.md) passed. References use exact titles within a suite, with the previous array position retained. A repeated title counts once. Neither the repeated runs nor capacity experiments increase the selected total. A diagnostic can reconcile every order while [failing the performance gate](02-CHECKOUT-PERFORMANCE.md).

## Coverage and revisions

- Fresh local archives started at 72eca39. The full regression used the 22 implementation paths at ca44412. It covered all 74 integration files and 26 browser files. The local 280-order case and the supporting drills used separate owned fixtures. The browser suite used Chrome 158.0.8127.109 with Playwright 1.62.1.
- Review then identified a difference between model casting and raw aggregation for noncanonical plan fields. The only implementation and test files changed between ca44412 and 48f9716 were the sale decision and its plan integration file. All nine cases in that file passed on the corrected version. The final selection uses the repeated backend suite (947 cases), 20 checkout-related integration files (151 cases), six related browser files (11 cases), a new 280-order run and the repeated staging checks. Other previously passing cases were retained. The ledger identifies the source and replacement runs.
- New backend coverage includes four capacity diagnostic tests, two administrator delivery tests and four tests of scoped shop reads and admission. Seven new integration cases cover COD approval disagreements, guest and account retries after a closure hold, deadline expiry during quote cleanup, changed plan slug, legacy identifier lookup and matching malformed plan fields.
- Eight locked offline installs disabled lifecycle scripts. No new dependency, workflow, migration, index or permission was introduced. Both frontend lint tasks, local administrator and Webpack storefront builds, and synthetic administrator and Next deployment-profile builds passed. The [manifest](release-manifest.json) records the clean source and output identities. Both compiled administrator profiles contained the new read-only review notice. The local tracked-file check at 48f9716 covered 2,000 paths. No live advisory lookup or external scan ran.

## Operational checks

- The [staging exercise](03-STAGING-QUALIFICATION.md) passed with the fresh builds, again at ca44412 and after the plan correction at 48f9716. Output identities and results matched. All outputs remain ineligible for promotion.
- The restricted database fixture recorded 4 roles, 26 expected denials, 2 startup checks and 448 indexes at 010-checkout-fences. These are separate from the 80 index test titles.
- One majority-committed purchase survived an election and lost response. Another remained held during prolonged quorum loss until majority visibility returned.
- The worker drill detected lost readiness after 29.879 seconds, resumed at 92.024 seconds and completed at 122.094 seconds after termination. The committed cursor advanced from 32 to 33. There was one audit, no stale completion, one held handoff after one attempt and a graceful exit. The local development smoke also passed. These timings confer no hosted recovery objective.
- Parallel regression groups ran on the shared workstation. Performance measurements ran separately. The [operator checklist](05-OPERATOR-EVIDENCE.md) records missing hosted and independent evidence. No actual customer, financial, historical, paid AI or carrier operation was performed.
