# Batch 9 release decision · 13 December 2026

**Production BLOCKED. Staging BLOCKED.** The local branch codex/production-remediation started clean at 96156c3. Application and verification changes end at d1da70e. No push, remote workflow, staging entry or deployment occurred. All 15 mandatory implementation holds remain. No formal acceptance was granted.

## What changed

- [Checkout](02-CHECKOUT-PERFORMANCE.md) reduced maximum-cart database commands from 89 to 40. Ordered multi-line writes retain the original transaction, deadline, reservation and rollback checks. Repeated-line receipts and partial match rollback passed. Real stock and plan slot contention persist.
- [Courier and campaign controls](06-DISPATCH-AND-CAMPAIGNS.md) keep unavailable dispatch from blocking cancellation, require matching composer identity, preserve consent timing, stop ineligible retries and hold changed product destinations. Chrome recovered a lost response without queueing a second campaign.
- [Billing receipts](05-PAYMENT-PROOF.md) now require matching original content and recorded invoice terms both when granting and delivering evidence. All 14 synthetic discrepancies were refused.
- [Quota readiness](03-QUOTA-QUALIFICATION.md) requires confirmed authentication and script access. Two Express processes exercised the locked client against a simulated TLS peer. Real distributed quota behavior remains unqualified.
- [Staging checks](04-STAGING-QUALIFICATION.md) now compare synthetic service settings, compiled public URLs and browser hints with the API. The storefront uses its configured platform domain. Only local synthetic builds were inspected.

## Final checkout comparison

The [three-run comparison](checkout-results.json) and a separate [final control and candidate pair](verification-results.json) both show the largest gain on full carts. The final pair ran consecutively after the regression groups ended, with mean host CPU busy of 20.98% and 19.21%. Each side reconciled 280 purchases with no HTTP retries. The table reports submit p95 in milliseconds.

| Scenario | 96156c3 | Final candidate | Difference |
| --- | ---: | ---: | ---: |
| One line | 61.75 | 61.08 | −0.67 |
| Maximum cart | 156.86 | 116.02 | −40.84 |
| Maximum cart with scheduled sale and coupon | 188.56 | 130.02 | −58.54 |
| Two buyers sharing stock | 418.68 | 404.53 | −14.15 |
| Four buyers across two shops | 201.35 | 205.10 | +3.75 |
| Distinct stock across two shops | 67.10 | 69.91 | +2.81 |

The last two cases were slightly slower in the final pair. Earlier runs varied in both directions on those unchanged single-line paths. Keep them under measurement. Stock contention still forced 20 transaction retries in the paired same-stock scenario on both versions. The original Batch 8 shared-stock p95 of 4,728 ms also fell to about 419 ms on the unchanged baseline. Host conditions materially affect interpretation.

The 2,000-shop diagnostic reconciled 560 orders, five planned refusals and no unknown outcomes. At 100 concurrent single-line submissions, p95 reached 2,301 ms, event-loop p99 reached 279 ms and peak connection use reached 95. All three crossed existing stop limits. No staging capacity or safe production load is established.

## Release accounting

[Regression results](07-REGRESSION.md) cover **1,496 selected passes** including all 1,465 prior titles, 31 new cases and the original 13-case P0 subset. One local socket failure required a complete product-publishing file rerun. The ledger retains its failed attempt. Lints, fresh admin and storefront builds, election, worker, restricted role, smoke and index checks passed. The [verification artifacts](release-manifest.json) contain synthetic settings and must never ship.

| Scope | Open | In progress | Blocked | Contained | Pending review | Verified |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| All 153 | 25 | 10 | 11 | 1 | 106 | 0 |
| Mandatory 108 | 0 | 9 | 5 | 1 | 93 | 0 |

The [register](../10-ISSUE-STATUS.json) adds batch09 evidence only to the 15 outstanding implementation holds. [Independent intake](01-BLOCKER-REVIEW.md) records their original state and prior test evidence. Reviewers also checked the revised stock path, performance meters, composer, consent timing and staging checks. No production owner, historical or managed service sign-off is inferred.

## What still blocks release

| Controls | Required decision or evidence |
| --- | --- |
| CO-05, CO-13, CO-14 | Finance and carrier reconciliation, independent evidence verification, provider acceptance boundaries, custody, duplicates and recovery. |
| CO-39 | Dedicated topology, measured skew, representative sustained load, approved performance and recovery limits, and investigation of the observed ceiling. |
| CO-42 | Consent and suppression history, delivery reconciliation, provider limits and safe recovery outside the same browser. |
| EA-10, EA-11, EA-24, EA-30, PL-33 | Authorized legacy identity and proof review, key custody and recovery, retention, scanning, cache and public URL retirement, access and audit evidence. |
| EA-28, EA-31, EA-33 | Real quota service, replica and ingress behavior, private protected CI, effective environment, DNS, certificates, signed artifacts, tested restoration and explicit staging approval. |
| PL-24, PL-27 | Approved closure, export, retention and obligations policy. Confirm AI pricing, budget ceilings and historical exposure before any paid use. |

COD only, integer paisa, exact allocation, independent financial evidence and the prior promotion rules remain unchanged. Keep real courier dispatch, financial verification and paid AI disabled. Preserve the 010-compatible writer requirement and [cutover and recovery guidance](../batch-08/10-MIGRATION-AND-CUTOVER-RUNBOOK.md). A rollback must retain all earlier safeguards and prevent older clients or workers from reintroducing the corrected behaviors. No historical change, financial action, real message, external scan or external service call was made for this qualification.
