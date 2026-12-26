# Remaining blockers · Batch 2

**Production release remains BLOCKED.** All 108 original pre-launch flags are preserved. There is no independent release sign-off. The machine-readable register retains every original ID and its intake evidence.

| Owner | Remaining decision or required proof |
|---|---|
| Database engineering | Rehearse on a separately approved sanitized production-shaped restore. Resolve ambiguous domains and plan aliases, duplicate scopes, incompatible definitions, legacy global keys and TTL cohorts. Demonstrate backup restoration and read-only runtime privileges. Never remove a live constraint to make a gate pass. |
| Commerce | Approve checkout limits and recovery retention. Define reconciliation for a durable pending attempt with no confirmed order. A lost response and a real post-commit primary election were tested. Kill-at-commit, prolonged quorum loss, multi-region behavior, cross-site cookie restrictions and high-volume checkout still need proof. |
| Customer trust | Decide how historical and guest orders can gain proven mailbox ownership. Do not infer ownership from an email match. Review stale marketing intent cleanup, historical coupon attribution, other legacy session paths and access-log retention outside the application. |
| Finance and fulfillment | COD only for new orders, as confirmed. CO-05 remains contained. Verified collection ingestion, reconciliation against immutable financial facts, historical holds, exclusive dispatch and recovery of uncertain submissions remain unresolved. No historical payment or shipment was advanced. |
| Product and billing | Decide cumulative provider spend, failed-attempt and concurrent cutoffs including Pro. Phase budgets limit authorized calls, output tokens and tools. They do not cap all input spend, reconcile a provider invoice or price an unknown outcome. Confirm the UI's checked-by-default research switch and the treatment of legacy requests. |
| Publishing and platform | Draft concurrency, media lifecycle, subscription transitions, worker supervision and tenant-wide authorization remain separate. A Starter edit and publish does not close EA-17. |
| Release engineering | Observe hosted CI with Linux network namespaces and browser sandbox enabled, verify required branch checks and deployed configuration, validate restore and monitoring procedures. No remote actions were taken. |

## Findings outside the 153 intake records

| Local reference | Discovery | Disposition |
|---|---|---|
| B2-N01 | Duplicate identical CustomerEmailRecipient provider index | Removed redundant declaration. Exact catalog check passes. |
| B2-N02 | Late DNS results could refer to an earlier domain assignment | Scoped writes and stale-result tests added under the domain correction. |
| B2-N03 | Badge worker and status lookups rely on stored pointers without a second shop comparison | Open for synthetic mismatch review. No reachable external mismatch demonstrated. |
| B2-N04 | Vendor enrollment accepted a customer challenge as fallback | Vendor proof now requires the vendor purpose. Historical customer compatibility remains scoped. |
| B2-N05 | Completed customer enrollment failed to record email proof | Fresh verification now persists transactionally. No inference for historical records. |
| B2-N06 | Section settings could normalize malformed data silently | Shared validation rejects invalid types and depth before normalization. |
| B2-N07 | Add Product selected a different cover from Edit Product after deletion | Aligned behavior and kept the reorder assertion. |
| B2-N08 | Cold Vite editor failed to load the shared CommonJS variant helper | Targeted alias and optimized subpath. Covered by the separate Store Builder journey. |
| B2-N09 | New unconfirmed guest opt-in addresses can outlive confirmation eligibility | Open retention policy. Pending links expire after seven days. |

None of these local references is a new original audit ID. Each local correction remains subject to review. For the next separately authorized batch, prioritize checkout recovery operations, migration and restore rehearsal, then COD evidence and exclusive dispatch with finance and fulfillment approval. Keep historical repair, provider calls and rollout behind separate approvals.
