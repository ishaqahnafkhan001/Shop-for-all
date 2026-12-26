# Regression and qualification record · 14 December 2026

**Production BLOCKED. Staging BLOCKED.** The [ledger](verification-results.json) identifies the exact passing titles, earlier titles without current results, selected files, original attempts, replacements and normalized log digests. All previous titles are represented in the current runs.

| Suite | Batch 9 | Batch 10 passed | New | Prior without current result |
| --- | ---: | ---: | ---: | ---: |
| backend | 925 | 937 | 12 | 0 |
| admin | 69 | 69 | 0 | 0 |
| mongo | 389 | 397 | 8 | 0 |
| browser | 30 | 31 | 1 | 0 |
| indexes | 80 | 80 | 0 | 0 |
| election | 2 | 2 | 0 | 0 |
| workload | 1 | 1 | 0 | 0 |
| **Total** | **1496** | **1517** | **21** | **0** |

All selected tests passed with no skips, cancellations or todos. All 139 earlier test references in the [hold review](01-HOLD-REVIEW.md) and all 13 original P0 MongoDB cases passed again. Those sets overlap. They are included once by exact title within each suite. This covered 74 of 74 MongoDB files and 26 of 26 browser files. The capacity diagnostics and operational drills are separate.

## Reproduction and boundaries

- Integration, browser, workload and index commands used the guarded isolated MongoDB runner and its private run marker. The election runner owned three local members. The 27 changed source, verification and test files matched the two candidate trees. The source revision is 1bdf954 and the [identity manifest](release-manifest.json) uses b992a34, a documentation checkpoint with identical application code.
- Baseline, candidate and synthetic staging trees used locked offline installs. Both frontends passed lint. Vite and Next Webpack builds passed, as did the separate synthetic Vite and deployment-mode Next builds. All outputs contain fixture settings. The [compiled staging exercise](03-STAGING-QUALIFICATION.md) used only local listeners. No image, hosted workflow, release or operator acceptance followed.
- The local file and lock check at b992a34 covered 1986 tracked files. It reported no findings under its local rules. External advisories and external scans were not run. The release remains at 010-checkout-fences, with 80 models and 448 secondary indexes. No migration, index, role or dependency changed.
- The isolated development smoke passed on 010-checkout-fences with API, worker, admin and storefront. The storefront root returned 200. Repeated Mongoose deprecation warnings about find-and-update options remain. They did not stop the tests.
- The role exercise covered four roles, 26 expected denials and two startups. Majority-committed checkout survived election and a lost reply. Loss of quorum preserved the hold until majority visibility returned. The separate worker crash exercise lost readiness after 29.876 seconds, resumed from cursor 32 to 33 after 94.396 seconds and completed after 124.580 seconds from termination. It recorded one audit, no stale completions, one held handoff with a single attempt and graceful drain. These timings establish no managed recovery objective.

## Exceptions and repeats

- An early reservation-race run reported ENOBUFS while connecting to local MongoDB. The full checkout file passed again, including the mixed-representation variant case and ordered notification rollback coverage in the related recovery file.
- One asset-lifecycle case timed out on a local MongoDB connection while the election drill overlapped. The complete file passed again with the unchanged connection deadline. The ledger retains the original failure.
- The workstation session interrupted one browser group and an initial asset-lifecycle retry. Neither produced a completed test plan. The restarted groups replace these partial runs. Earlier focused runs and earlier frontend builds are excluded from the total.
- The [checkout report](02-CHECKOUT-PERFORMANCE.md) records host pressure and any limits reached. A passing diagnostic exit is insufficient for performance acceptance. No shared or live systems were used.
