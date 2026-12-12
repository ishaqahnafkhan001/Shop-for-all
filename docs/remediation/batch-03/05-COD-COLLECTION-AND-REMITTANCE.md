# Batch 3B · Manual COD evidence

## Access contract

POST /api/super-admin/finance/orders/:orderId/proposals and POST /api/super-admin/finance/proposals/:operationId/approve are separate privileged writes. GET /api/super-admin/finance/orders/:orderId returns a restricted financial summary. A URL, cookie, order ID, platform title or merchant membership alone does not grant access.

- The platform account and user must both be active and linked, agree on a BillingAdmin or SuperAdmin role, lack a tenant-bound legacy user and match the explicit session version. Require verified account email and recent password authentication on each action. The approver must differ by account and user. Approval rechecks the original actor's current grant and revocation state. Transactional version increments on both identities conflict with concurrent revocation.
- COD_FINANCE_GRANTS contains comma-separated accountId:userId:platformRole tuples. Each tuple grants this finance capability across shops. It is separate from merchant and subscription grants. Require independent operator review of each assignment, removal on role change and consistent configuration across replicas. No grants ship by default. The order supplies tenant, liability and version. The client cannot set a shop, actor, verification time or payment status.
- The private manual record consists of a receipt transcription, a reason per actor and an external reference. Each person must independently supply the same evidence. No external links, public media grants or direct attachments are used. Reviewers require independent access to the original document. Matching transcriptions alone cannot verify that a human reviewed a genuine receipt. Require the operating procedure, training and custody audit before rollout.
- A dedicated random 32-byte key represented as 64 lowercase hex digits in COD_EVIDENCE_KEY protects the encrypted envelope. AES-256-GCM uses fresh nonces and binds entry identity, tenant, order, operation, actor, time, amounts, action and relationships. Domain-separated keyed digests identify exact evidence bytes and case-normalized platform-wide manual references. Duplicates conflict. Changing or losing this key makes old records unreadable and disrupts deduplication. Keep it separate from session keys, back it up privately and rehearse a versioned rotation before enabling this feature. No key, receipt or raw reason is supplied here.
- EA-24 and EA-25 remain open outside this path. Unlinked, legacy, revoked and stale sessions have no finance grant. EA-10, EA-11 and PL-33 concern document delivery and proof custody. This flow exposes no evidence URL, file download or public read API. The previous identity, support and invoice systems still require independent remediation.

## Accounting rules

| Meaning | Source and limits |
|---|---|
| Order value | Recomputed versioned accepted BDT snapshot. No historical inference or tax change. |
| Delivered merchandise | Existing delivery FinancialFact and original merchandise lines. Delivery is not payment evidence. |
| COD liability | Immutable expected payable amount, independent of money received. |
| Verified collection | Full positive amount, valid delivered or returned order, linked delivery fact, two approvals of the same private record. |
| Courier charges | Separate fulfillment costs. No deduction from recorded gross receipts without verified fee terms. |
| Outstanding remittance | Verified receipts less independently verified gross remittance. Refunds remain a distinct obligation. |
| Verified merchant payout | Separate two-person remittance evidence for the full outstanding amount. No payout API. |
| Refund liability | Eligible received quantities, original component caps and existing reservations. |
| Completed refund | Separate manual evidence and an immutable refund FinancialFact within one transaction. Historical facts still consume capacity. |
| Corrections | A new dual-controlled full reversal references an active operation. Reverse dependent remittance first. Hold collection corrections involving a return, a refund or disputed evidence. No automatic reversal of completed refunds. |

A unique operation and event, monotonic order revision and majority transaction serialize approvals. A second simultaneous proposal, stale version, duplicate document or reused reference cannot post a second fact. After a transport error reload the summary and verify the original operation. Preserve the same identity. Missing snapshots, contradictory legacy payment signals and broken authentication tags require review. Partial, excess, zero, unsupported reversals or mismatched approvals hold the ledger. The review state is visible in the privileged order view. No destructive correction, automatic clearing of holds or self-approval is provided. A pending proposal from a revoked person requires controlled intervention.

## Deployment and evidence

Apply 004-finance through the guarded migration after 003-recovery. Require the unique revision, operation, evidence and reference indexes. Runtime roles may find and insert finance entries and financial facts but may not update or remove them. Rehearse the application role and retention policy in isolation. Review per-tenant custody requirements before enabling cross-tenant grants.

No courier payment webhook or online settlement path is trusted. Pathao and REDX financial authentication, lookup and remittance contracts are unverified. No network call to either provider, SMS delivery, payout, actual refund or money transfer was performed. No historical settlement was rewritten.

Reproduce with the guarded cod-finance, finance-refund, financial-ledger, cod-containment and reporting suites, then the isolated COD and reporting browser journeys. These cover revoked credentials, simultaneous proposals and approvals, replay, altered data, dependency-ordered corrections, missing keys, evidence confidentiality, interrupted approval and verified returns. See 04 and 06 for calculation and discovery details. Formal acceptance remains outstanding. CO-05 remains CONTAINED.

## Local 3B checkpoint

All eight finance integration cases passed, including rollback after inserting an approval. Nine refund cases, three accepted-price scenarios and both finance and reporting browser journeys passed in targeted runs. The isolated index gate initialized 75 models with 426 required secondary indexes. The admin run passed 65 cases. These overlap the final candidate suite in 09. One intermediate update guard blocked legitimate fulfillment pipelines. It now permits only set and addFields stages that leave accepted pricing intact. The joined regression suite and rebuild are release gates.

## 3C review follow-up

The normal collection rule above requires delivery. One compatibility path applies to a prior private COD payment record already marked Paid, with an intact versioned accepted snapshot and full matching amount. The existing payment must have a valid private reference and verification timestamp within the order lifetime, no competing transaction ID and a consistent paid date if present. Before first dispatch, both finance actors must independently attest the same evidence against that exact original reference. Neither the old field by itself nor a courier reference can establish collection. Only a full verified balance can reduce a positive shipment to zero. No endpoint marks a historical order Paid or manufactures missing data. The offline screen still flags these cases for human review.

A repeated product and variant can occur on several accepted lines with different net shares. Return selection and physical receipt now combine original quantities for that variant and consume deterministic unit shares in accepted order. A partial receipt does not imply the entire order has returned. Historic ambiguous requests remain under review. These changes and the corrected stale-reservation fixture were checked in the closing candidate.
