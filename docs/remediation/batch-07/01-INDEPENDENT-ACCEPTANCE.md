# Independent acceptance checks

**Production remains BLOCKED.** On 13 December 2026 in Asia/Dhaka, a separate Codex agent acting as engineering reviewer reproduced 101 earlier cases, authored five independent checks and reran six new plan coordination cases written by the implementation owner. All 112 distinct cases in the selected runs passed after a reporting correction. The comparison includes all 13 original P0 regression titles. Engineering evidence covers the specific revisions and samples below. No finding is formally accepted or marked VERIFIED.

The [original register](../10-ISSUE-STATUS.json) defines the criteria. The [Batch 6 matrix](../batch-06/12-INDEPENDENT-ACCEPTANCE-MATRIX.md) assigns the outstanding reviewers and dependencies. This review uses the existing private replica harness and synthetic shops, without developer database settings, real payments, provider delivery or production evidence. The reviewer wrote the two batch7-acceptance test files and did not write the implementation under review.

## Defect identified and reproduced

**PL-32 failed on the baseline.** A matching total count of receipts and paid invoices can conceal a mismatch between two different invoices. The November fixture records an immutable 13,997-paisa receipt one millisecond before December in Dhaka. An independent 3,593-paisa refund occurs at the first instant of December. The valid reporting result is BDT 139.97 in November and BDT −35.93 in December.

The reviewer introduced a conflict in the disposable fixture. The first invoice retained its payment and date but had cancelled status. A second shop had a different paid invoice for 8,889 paisa without its receipt. The aggregate count was still one. Both months returned the original numeric results and reported complete coverage. The invoice lookup omitted status. The original monthly count check could neither identify the substitution nor flag the linked refund in a later month.

The implementation owner added the paid-status requirement to the invoice join in [subscriptionReceipts.js](../../../ecommerce-backend/backend/services/billing/subscriptionReceipts.js). The reviewer inspected the diff and reran the fixture. The valid pair still reconciled, and both conflicted periods now returned incomplete coverage with null net collected. No historical invoice or production fact was changed. Historical reconciliation remains mandatory.

## Decision by criterion

Pass means the stated synthetic check met its expectation. Blocked means a required external decision or evidence remains. Each row still needs the domain reviewer from the matrix.

| ID | Independent expectation | Observed evidence | Engineering decision and remaining acceptance |
| --- | --- | --- | --- |
| CO-01 | A merchant edit cannot move ownership or alter counters. | Protected fields returned 400. Foreign edits and deletes returned 404. Both shops retained the original rows. | Pass. Reconcile legacy code ownership and counters. |
| EA-02 | Replacing a password ends existing sessions across memberships. | Sessions for two shops stopped authenticating and previously issued reset proofs no longer worked. | Pass on session invalidation. Confirm the user-facing logout policy separately. |
| EA-03 | Only one completion commits and all password records agree. | Concurrent completions returned 200 and 400. Failures injected after each write preserved the prior credentials and unconsumed proof. | Pass. Rehearse actual recovery delivery and shared identity review. |
| CO-02 | A guest cannot gain account history by typing another account's address. | Local and foreign mailboxes left the original users unchanged. Guest records lacked membership links. Private receipt and status messages to unproven addresses were suppressed. | Pass. Review legacy identity links and delivery custody. |
| CO-04 | Recover only the original receipt with matching authority and operation. | Modified cart, policy, delivery or promotion conflicted. Different actors and shops received no order identifier. Crash tests preserved the operation or held it unresolved. | Pass. Repeat key rotation and failure drills on the managed topology. |
| CO-21 | Changed commercial terms require explicit review without consuming stock or proof. | Both buyer paths rejected an increase to 138,049 paisa, then offered 8,000 after a reduction to zero merchandise. Accepted replay after product removal returned one order. | Pass on these paths. Rehearse clock skew and client deployment. |
| CO-41 | A committed order retains one merchant notification intent. | Guest and signed-in recovery each preserved one shop intent, one order receipt intent, one debit and one coupon increment. | Pass on intent. Qualify delivery and duplicate handling independently. |
| CO-44 | A transient conflict can retry within the original purchase boundary. | Sufficient stock recovered from a conflict. An unknown acknowledgement retried commit twice on one session, returned 202 and left one pending operation. | Pass on transaction behavior. Require measured contention and tail-latency budgets. |
| PL-10 | Plan changes require the correct billing grant and recent authentication on either route. | Role and freshness denials preserved database state. Authorized changes advanced entitlement once and produced matching audit records. | Pass. Validate production grants and audit retention. |
| PL-01 | The sales cutoff must abort a new order even after a reservation starts committing. An earlier accepted purchase must remain recoverable. | At the exact paid-term cutoff for a guest and the cancellation cutoff for an account, the new submission returned 403, the attempt became failed and aborted, the OTP remained unspent, and the earlier receipt replayed with 200. | Pass on the local pre-commit check. Acknowledgement can occur later. Existing fulfillment policy and access to returns require separate review. |
| PL-04 | Rejection cannot extend grace or undo prior cancellation. | With one of three grace days elapsed, rejection and replay retained the exact original end, deadline, past-due status and entitlement version. A separate case preserved immediate cancellation. | Pass. Check older terms and actual billing queues. |
| PL-07 | Submitted invoice amount, payable cycle and receipt terms must stay consistent. | Changed amount, cycle and receipt data could not authorize approval. An invalid amount caused no payment insertion. | Pass. Hold legacy terms without receipts. |
| CO-05 | Unsupported payments cannot place an order. A refund cannot overrun verified collection. | Both adapters rejected unsupported methods. Earlier refund facts reduced the remaining cap. Dual approval and synthetic transport tests retained separate cash and remittance evidence. | Containment passed. Release acceptance blocked by unqualified external evidence. Keep COD only. |
| CO-18 | Delivered product net, completed refunds and booked order value must reconcile. | Two units at 1,049 paisa less 1 discount and 1,049 refunded left 1,048 sales. Deducting 642 cost gave 406 profit. Dashboard, inventory and CSV agreed. Booked value retained 8,000 shipping and 100 tax. | Pass. Reconcile missing historical facts, costs and volumes. |
| CO-49 | Only an approved inverse may correct a recorded fact. | Same actor and stale revision were rejected. No verifier returned 503 and created no correction. With a fixture verifier, concurrent approvals returned 200 and 409. One inverse preserved the original, booking and physical stock. | Pass on the synthetic workflow. Production verifier and private evidence approval remain blocked. |
| PL-32 | Use independently dated partial refunds with valid receipt links or withhold net. | The two-period contradiction above failed before and passed after the status check. A separate over-refund fixture withheld net. | Pass after correction on the selected fixtures. Require independent platform ledger reconciliation. |

The additional [acceptance tests](../../../ecommerce-backend/backend/tests/integration/batch7-acceptance.integration.test.js) control the application clock only at a real persisted checkout phase transition. The clock advances four seconds inside the request deadline. The tests compare order, movement, stock, nested balance, coupon and notification counts to the state after the earlier accepted order. They do not assert a database acknowledgement deadline. The financial report range test over 513 synthetic facts returned one document after examining one document and two keys. It does not establish throughput or the cost of every join.

## Reproduction and provenance

Use a new archive of `a308d3c564f1e7195f2e79d9a945329f94a7b028` with Node 22.23.5, npm 11.7.0 and the trusted local MongoDB 7.0.14 binary. Run `npm ci --offline --no-audit --no-fund` in `ecommerce-backend/backend`, set `SFA_TEST_MONGOD` to its absolute path, and leave `MONGO_URI_TEST` unset. For each row run `node scripts/runIsolatedMongo.cjs` followed by all the listed basenames with `.integration.test.js` appended to each. Each process starts a fresh loopback replica and verifies process ownership and the fixture marker.

| Run | Basenames in supplied order | Passed | Revision |
| --- | --- | ---: | --- |
| identity | promotion-management, tenant-isolation, credential-recovery, checkout-identity | 16/16 | Baseline |
| checkout | checkout-agreement, checkout-reconciliation, checkout-recovery | 28/28 | Baseline |
| plan | platform-plan, subscription-lifecycle, billing-hardening | 18/18 | Baseline |
| review3 | batch7-acceptance, cod-containment, cod-finance, finance-reporting | 30/30 | Baseline plus the two files below |

All selected runs had zero skipped, cancelled or pending cases. The first two versions of the new suite each passed the two cutoff cases and failed the invoice test. The second expanded the failure to cover both months. The final version added the existing-grace check. A preliminary finance run passed 26 cases while the reader was changing. It is excluded and replaced in full by review3. The four groups above cover 92 distinct titles. The later 32-case plan group adds 19 distinct titles and the six-case rerun adds one more. The reviewed groups overlap the integrated release suite. Do not add them to the integrated totals.

SHA-256 digests below use LF-normalized UTF-8. Exact raw run logs stay local and include nondeterministic request identifiers and timings.

| Item | Digest |
| --- | --- |
| services/billing/subscriptionReceipts.js | `bb166013d4e56e60e8c9ddafbe68d0ef0ac71d3c79837aff92a3241e032f14f1` |
| tests/integration/batch7-acceptance.integration.test.js | `5296afe70cdba25a60f8a5116d71259d9afcd144ed64d1ebcbdb7a83c8fec937` |
| identity | `921d0c1603f4d275382b3def3c4b367051eddc24345002934b539b612045e97e` |
| checkout | `7e257155836c7057ebd01aee3abff57ef3d17633c0c1cd78c19d780b3f0d3ea8` |
| plan | `f8dd0e96539f89b8fe5c3da5bd80295c275c6013246897a31b2fb61275d1e849` |
| review1, failed | `2e61ac8469795cc6fcbbc30bd3fc5212c3f9fa9d769326cd46bef4a049771284` |
| review2, failed | `04003e05cc20e821d705a73a023d53dcd5d66d1515f0365fe003ec717d2ca854` |
| finance, superseded | `e9d88fa1fef565c7d2b57f7b8092e95dffd34e64646ecf6f0571079116d01182` |
| review3 | `b3466d8d9ced4b7a5fc2f8af16ee986e68f6cd3e8604c4f0013f0cef37aeaa50` |

## Shared-plan review

The independent follow-up uses the [legacy admission test](../../../ecommerce-backend/backend/tests/integration/batch7-acceptance-fences.integration.test.js). The administrator reads an unversioned plan before the first checkout. The checkout creates exactly 64 rows at legacy revision zero in its transaction. An edit using that earlier read must still update every row to revision one. A second write with the stale version must change nothing. An old quote must receive HTTP 409 even though the replacement is still 128,000 paisa. Explicit synchronization must preserve the rollout operation and revision while changing every guard stamp. Replaying the original acceptance must return the same order with one debit.

These expectations passed. The checkout group also passed the exact application-clock boundary checks for both buyer types on the revised implementation. The reviewer traced the following paths in source.

* The first purchase compares the current plan and writes its enrollment marker before inserting all guard rows in the same transaction. An administrator racing that purchase must contend on the same parent. The administrative write uses the transactional updated document to decide whether a full set of guards exists. Its first read can predate enrollment.
* After enrollment, checkout still writes the tenant and subscription. It touches a single deterministic slot at the revision it read. The administrator and explicit synchronizer each write every slot in the same transaction as the plan update and require exactly 64 changed rows. A slot collision can still cause retries, including between otherwise unrelated shops.
* The other active parent writes observed were quota or billing selection counters, version checks in scheduled publishing, and rollout cursors. They do not change coupon or sale eligibility. Restrict synchronization to an authorized window. It preserves rollout revision, so a version change that replaces commercial defaults also requires checking in-flight plan work.
* A missing or inconsistent control requires operator review. The checkout response now distinguishes that case from a transient failure. The storefront uses a fixed message for a direct rejection and retains uncertain status lookups for recovery. The reviewer also checked the new prohibition on ordinary marker updates and the dedicated runtime restriction on deleting guards.

Before cutover, drain all earlier administrator and synchronization writers. Their code does not coordinate with these rows. Require migration 010, guard coverage inspection, the scoped runtime grants, recoverable backups and compatible workers. Recheck both first-use races and edits against busy plans under representative traffic. Block a partial rollout or downgrade until the operator establishes compatible writer behavior and resolves in-flight operations. Independent release qualification of topology, collision distribution and sustained load is outstanding.

## Additional evidence for plan coordination

Run the same isolated command with the following basenames and the same suffix. The guard3 run passed 32 of 32, including both forced plan edits, distinct slots, the stale writer and collision case, and the missing guard case. The two enrolled-definition edits produced a 409 for a revision with unchanged payable and a 403 for coupon revocation. Both preserved stock, coupon, proof and earlier receipt. Separate admissions acquired different slots before either committed, while a colliding slot and a stale edit raised write conflicts. An intentionally missing guard caused both the purchase and edit to return 409 without repairing the guard.

* batch7-acceptance-fences, batch7-acceptance, checkout-plan-fences, checkout-agreement, plan-work, domain-plan-constraints, platform-plan

Two earlier development overlays passed 22/22 and 27/27. Both overlap guard3 and are excluded from the count. The final guard4 run repeated checkout-plan-fences alone, with one additional coverage case. It passed 6/6. The new case accepted absent legacy revisions, rejected an explicit zero and incomplete restore, accepted 64 consistent guards and rejected one divergent revision. The table lists the overlay used in guard3 and the only file replacement in guard4. Match the digests when comparing a later candidate. The status mapping and grants also received source inspection. Browser behavior, authenticated database grants, full recovery and deployment readiness require their separate qualification evidence.

| Item | SHA-256 |
| --- | --- |
| config/planCheckoutFences.js | `17f0fd2e75a4cd42a2033e6916899a7ddb86f970d31e40ddb0c6db17583fc9a1` |
| migrations/catalog.js | `aa1d615f11e21bad9546bdbd8d8dc6712e63b97d7d4aa8409f67fa89bf08d440` |
| migrations/checkoutFenceCoverage.js | `5ec335bec1251acaa6aca91c26506992a4218dc4b601ce6e6a53c190d13ea22f` |
| tests/integration/checkout-plan-fences.integration.test.js | `60b137fbf375eb2bc1304f7a3b968ba93af7a265f55f9a5333bd6c67109e2f58` |
| scripts/runIsolatedMongo.cjs | `5bceb911937aa3ed207b61a115068166c29660af48303a8aad80f29074b44123` |
| controllers/superAdminController.js | `2da637c2de20b7ac0be0365a1c8cf442a17b740878a026cbd32cbad594800a16` |
| migrations/010-checkout-fences.json | `047cc5ac0da978182d718c3f22b952e6f0b7b576aef2d58dfa65bbf2ab3aed7c` |
| migrations/manifest.js | `19c1194d5a3692efdbddb6a7d4e8f2facf4667f72b7cf4bc7326fd06702626b1` |
| migrations/privileges.js | `7995fc1294a58c6d2b4b990bb3f847a427fd57a7ad57abc0ed6cb4c70d651f20` |
| models/VendorPlan.js | `6c1d36667ed4cd53670a22e91010d75e84864a97ab21c3ca18844c740243d80e` |
| models/PlanCheckoutFence.js | `e446d36868240d002ee39000f045fedf43cac36e9380b0c95ba75e156bf24d4e` |
| scripts/sync-subscription-plans.js | `dd9c1edd06f21ac4a65e08e1dd2fb8f6052f60855a01f40be28d57ce392b4b72` |
| services/billing/orderAccess.js | `683d7b14ea7b281cd5f1dcfb72076483d04ce4c04178cac833d93e8491f09fb6` |
| services/billing/subscriptionReceipts.js | `bb166013d4e56e60e8c9ddafbe68d0ef0ac71d3c79837aff92a3241e032f14f1` |
| services/checkout/checkoutExecution.js | `726640346289b4926fee90d18a6c2306e73e556a31dd36bbca1091ff4f43301d` |
| tests/integration/batch7-acceptance.integration.test.js | `5296afe70cdba25a60f8a5116d71259d9afcd144ed64d1ebcbdb7a83c8fec937` |
| tests/integration/batch7-acceptance-fences.integration.test.js | `34156016909a29f830f1930129a845b25b894d03f7c7ce597e267580023551b1` |
| guard4 replacement for tests/integration/checkout-plan-fences.integration.test.js | `fe4361d177732bae08656ddc9b12a0d0e7181f73c05bac3a56c4787e85935e5b` |
| guard1 | `e18ee20e77de9e03cc9b2705126493a586b60a2c90e5abfe996e0fbd838d6f33` |
| guard2 | `5d25f27852b0737706c48f9602177708e66c26a86c8267c48fac89c256d85a54` |
| guard3 | `08a2c61e4a6c06872bd5b215668e5a36ffc92fb7b5c239a1cf90e70a867d4e6c` |
| guard4 | `767336951070f100cdff46777804e506d902ecc330537637e0b6e461d005ab73` |
